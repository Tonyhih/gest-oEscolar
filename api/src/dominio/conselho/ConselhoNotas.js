import { conflito, proibido, regra } from '../partilhado/erros.js';
import { ehPedagogica } from '../partilhado/perfis.js';

/**
 * Conselho de notas de uma turma no fim do ano (F1.3): abre-se depois de publicado o 3.º trimestre, recebe os
 * votos (valores que se somam à nota final calculada), fecha-se com a acta e só a direcção pedagógica o reabre.
 * Sem SQL nem HTTP: os métodos verificam e devolvem o que se grava; o serviço grava.
 */
export class ConselhoNotas {
  static ESTADOS = Object.freeze(['aberto', 'fechado']);

  /** A Iniciação (descritiva) e a 13.ª classe (só estágio) não têm conselho de notas com votos. */
  static exigirTurmaComVotos(turma) {
    if (turma.avaliacao_qualitativa) throw regra('A Iniciação tem avaliação descritiva: não há conselho de notas com votos.');
    if (turma.apenas_estagio) throw regra('A 13.ª classe é só de estágio e TFC: não há conselho de notas com votos.');
  }

  /** Quem gere o conselho: a direcção pedagógica ou o director da turma. */
  static podeGerir(utilizador, turma) { return ehPedagogica(utilizador) || Boolean(turma.ehDirectorTurma); }

  static exigirGestao(podeGerir) {
    if (!podeGerir) throw proibido('Só o director de turma ou o director gerem o conselho de notas.');
  }

  /** Só a direcção pedagógica reabre a acta. */
  static exigirReabertura(utilizador) {
    if (!ehPedagogica(utilizador)) throw proibido('Só a direcção pedagógica reabre a acta do conselho de notas.');
  }

  /**
   * Abrir: só depois de publicadas as notas do 3.º trimestre, e uma vez por turma.
   * @param {{ terceiroTrimestrePublicado: boolean, jaExiste?: boolean }} situacao
   */
  static exigirAbertura({ terceiroTrimestrePublicado, jaExiste = false }) {
    if (!terceiroTrimestrePublicado) throw regra('O conselho de notas só se realiza depois de publicadas as notas do 3.º trimestre.');
    if (jaExiste) throw conflito('O conselho de notas desta turma já foi aberto.');
  }

  /** Só os professores da turma podem constar como presentes. */
  static exigirPresentes(presentes, professoresDaTurma) {
    if (!presentes?.length) return;
    const validos = new Set(professoresDaTurma);
    if (presentes.some((p) => !validos.has(p))) throw regra('Só os professores da turma podem constar como presentes.');
  }

  /** O conselho que recebe alterações (dados, votos, fecho) tem de existir e estar aberto. */
  static abertoDe(linha) {
    if (!linha) throw regra('O conselho de notas desta turma ainda não foi aberto.');
    const cn = ConselhoNotas.daLinha(linha);
    cn.exigirAberto();
    return cn;
  }

  /**
   * Um voto de `valores` (≠ 0) numa disciplina: o aluno tem de ter nota final calculada, e a nota com o voto
   * não pode passar a escala. `n` é o número do voto no lote, para a mensagem.
   */
  static exigirVoto(n, { sigla, notaCalculada, valores, escalaMaxima }) {
    if (notaCalculada === null || notaCalculada === undefined) throw regra(`Voto ${n}: o aluno ainda não tem nota final em ${sigla}.`);
    if (notaCalculada + valores > escalaMaxima) {
      throw regra(`Voto ${n}: a nota de ${sigla} passaria de ${escalaMaxima} (nota ${notaCalculada} + ${valores}).`);
    }
  }

  #id;
  #estado;

  /** @param {{ id: string, estado: string }} dados */
  constructor({ id, estado }) {
    if (!ConselhoNotas.ESTADOS.includes(estado)) throw new TypeError(`Estado do conselho de notas desconhecido: ${estado}`);
    this.#id = id;
    this.#estado = estado;
  }

  static daLinha(linha) { return new ConselhoNotas({ id: linha.id, estado: linha.estado }); }

  get id() { return this.#id; }
  get estado() { return this.#estado; }

  exigirAberto() {
    if (this.#estado !== 'aberto') throw regra('A acta do conselho de notas está fechada. Só o director a pode reabrir.');
  }

  /** Fecha a acta. @returns {{ estado: 'fechado' }} */
  fechar() {
    this.exigirAberto();
    this.#estado = 'fechado';
    return { estado: this.#estado };
  }

  /** Reabre a acta fechada (quem pode reabrir verifica-se com exigirReabertura). @returns {{ estado: 'aberto' }} */
  reabrir() {
    if (this.#estado !== 'fechado') throw regra('A acta do conselho de notas já está aberta.');
    this.#estado = 'aberto';
    return { estado: this.#estado };
  }

  paraLinha() { return { id: this.#id, estado: this.#estado }; }
}
