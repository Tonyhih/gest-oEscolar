import { conflito, proibido, regra } from '../partilhado/erros.js';
import { ehPedagogica } from '../partilhado/perfis.js';
import { EstadoConselho } from './EstadoConselho.js';

/**
 * Conselho de notas de uma turma no fim do ano (F1.3): abre-se depois de publicado o 3.º trimestre, recebe os
 * votos (que levam uma nota final negativa à positiva, ver AjusteVoto), fecha-se com a acta e só a direcção
 * pedagógica o reabre. O director de turma edita as notas e vota só no dia que a direcção pedagógica libertou
 * (acesso mestre do conselho); antes disso consulta.
 * Sem SQL nem HTTP: os métodos verificam e devolvem o que se grava; o serviço grava. O estado da acta (aberta ou
 * fechada) é um EstadoConselho (padrão State, F4.6), que diz o que se pode fazer em cada um.
 */
export class ConselhoNotas {
  static ESTADOS = Object.freeze(EstadoConselho.valores);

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

  /** Só a direcção pedagógica liberta (ou retira) o acesso mestre do director de turma. */
  static exigirLibertacao(utilizador) {
    if (!ehPedagogica(utilizador)) throw proibido('Só o director ou o subdirector pedagógico libertam o acesso mestre do conselho de notas.');
  }

  /** O dia do conselho a libertar: hoje ou depois (AAAA-MM-DD). */
  static exigirDiaPorVir(dia, hoje) {
    if (dia < hoje) throw regra('O dia do conselho de notas não pode ser antes de hoje.');
  }

  /**
   * O director de turma tem agora o acesso mestre do conselho? Só no dia libertado e com a acta aberta.
   * @param {{ estado: string, mestre_dia?: string|null } | null | undefined} linha  o conselho da turma
   * @param {string} hoje  o dia de hoje em Angola (AAAA-MM-DD)
   */
  static acessoMestreActivo(linha, hoje) {
    return Boolean(linha?.mestre_dia) && linha.mestre_dia === hoje && EstadoConselho.de(linha.estado).aberto;
  }

  /** Vota (com a acta aberta) a direcção pedagógica, ou o director de turma com o acesso mestre do dia. */
  static podeVotar(utilizador, turma, acessoMestre) {
    return ehPedagogica(utilizador) || (Boolean(turma.ehDirectorTurma) && Boolean(acessoMestre));
  }

  static exigirVotacao(podeVotar) {
    if (!podeVotar) throw proibido('O acesso mestre ainda não foi libertado para hoje: só pode consultar as notas. Peça-o ao director ou ao subdirector pedagógico.');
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

  /** Os valores do voto que levam a nota à positiva (nota 8, mínima 10: 2), ou null se não há voto a dar. */
  static valoresDoVoto(notaCalculada, notaMinima) {
    if (notaCalculada === null || notaCalculada === undefined || notaCalculada >= notaMinima) return null;
    return notaMinima - notaCalculada;
  }

  /**
   * Um voto de `valores` (≠ 0) numa disciplina: o aluno tem de ter nota final calculada e negativa, e o voto é
   * exactamente o que falta para a nota mínima. `n` é o número do voto no lote, para a mensagem.
   */
  static exigirVoto(n, { sigla, notaCalculada, valores, notaMinima }) {
    if (notaCalculada === null || notaCalculada === undefined) throw regra(`Voto ${n}: o aluno ainda não tem nota final em ${sigla}.`);
    const certo = ConselhoNotas.valoresDoVoto(notaCalculada, notaMinima);
    if (certo === null) throw regra(`Voto ${n}: a nota de ${sigla} já é positiva (${notaCalculada}).`);
    if (valores !== certo) throw regra(`Voto ${n}: em ${sigla} o voto é de ${certo} (leva a nota ${notaCalculada} a ${notaMinima}).`);
  }

  #id;
  /** @type {EstadoConselho} */
  #estado;

  /** @param {{ id: string, estado: string }} dados */
  constructor({ id, estado }) {
    this.#id = id;
    this.#estado = EstadoConselho.de(estado);
  }

  static daLinha(linha) { return new ConselhoNotas({ id: linha.id, estado: linha.estado }); }

  get id() { return this.#id; }
  get estado() { return this.#estado.valor; }

  exigirAberto() { this.#estado.exigirAberto(); }

  /** Fecha a acta. @returns {{ estado: 'fechado' }} */
  fechar() {
    this.#estado = this.#estado.fechar();
    return { estado: 'fechado' };
  }

  /** Reabre a acta fechada (quem pode reabrir verifica-se com exigirReabertura). @returns {{ estado: 'aberto' }} */
  reabrir() {
    this.#estado = this.#estado.reabrir();
    return { estado: 'aberto' };
  }

  paraLinha() { return { id: this.#id, estado: this.#estado.valor }; }
}
