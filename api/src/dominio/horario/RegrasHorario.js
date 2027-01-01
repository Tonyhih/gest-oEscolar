import { regra } from '../partilhado/erros.js';
import { EspacosHorario } from './EspacosHorario.js';

export const TEMPOS_POR_DIA = 6;
export const MAX_POR_DIA = 2;
export const SABADO = 6;
/** O que uma escola pode escolher para o último tempo do dia, por disciplina (RF131). */
export const FIM_DO_DIA = Object.freeze(['nunca', 'evitar', 'livre']);
const LUGARES = 36;
const DIAS = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const semAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * As regras do horário (RF119). Sem SQL nem HTTP.
 *
 * Um «lugar» é a posição de uma aula na semana, de 0 a 35: seis dias (segunda a sábado) de seis tempos. De 36 a 65 são os
 * tempos de segunda a sexta no período oposto ao da turma: lá ficam a Educação Física do I e do II Ciclo (RF126) e as
 * aulas que a direcção lá puser à mão (RF127). O gerador corre
 * no browser; aqui confirma-se o resultado antes de o gravar, porque o que o browser envia não é de confiança.
 */
export class RegrasHorario {
  /**
   * O que a disciplina pede ao horário, pelo nome: a Matemática nunca acaba o dia da turma, a Física e a Química só se
   * não houver alternativa; a Educação Física fica melhor no princípio ou no fim. No I e no II Ciclo, a Educação Física
   * dá-se no período oposto ao da turma; no ensino primário, no mesmo período (RF126). No fim do dia, o que a escola
   * escolheu vale mais do que o nome (RF131).
   * @param {string} [ciclo]  o da classe: 'primario', 'i_ciclo' ou 'ii_ciclo'
   * @param {'nunca'|'evitar'|'livre'|null} [escolhido]  o que a escola escolheu para o fim do dia; vazio: a regra de origem
   * @returns {{ fimDoDia: 'nunca'|'evitar'|'livre', fimDeOrigem: 'nunca'|'evitar'|'livre', extremos: boolean, oposto: boolean }}
   */
  static daDisciplina(nome, ciclo = 'primario', escolhido = null) {
    const n = semAcentos(nome);
    const fisica = /^educacao fisica\b/.test(n);
    const fimDeOrigem = /^matematica\b/.test(n) ? 'nunca' : /^(fisica|quimica|fisico-quimica)\b/.test(n) ? 'evitar' : 'livre';
    return {
      fimDoDia: escolhido ?? fimDeOrigem,
      fimDeOrigem,
      extremos: fisica,
      oposto: fisica && ciclo !== 'primario',
    };
  }

  /** O período oposto ao do turno: manhã → tarde, tarde → manhã, noite → manhã. */
  static turnoOposto(turno) { return turno === 'manha' ? 'tarde' : 'manha'; }

  /** A parte do dia em que a aula acontece mesmo (como aulas.periodo): ao sábado, todos os turnos vêm de manhã. */
  static periodo(turno, dia, oposto) {
    if (dia === SABADO) return 'manha';
    return oposto ? RegrasHorario.turnoOposto(turno) : turno;
  }

  /**
   * A pessoa por trás de um nome: sem acentos, maiúsculas nem espaços a mais. Duas fichas de professor com o mesmo nome
   * contam como uma pessoa só, para nunca darem aulas à mesma hora. A página faz o mesmo (web: horario/problema.js).
   */
  static pessoa(nome) { return semAcentos(nome).replace(/\s+/g, ' '); }

  static noOposto(lugar) { return lugar >= LUGARES; }
  static diaDoLugar(lugar) { return Math.floor((lugar % LUGARES) / TEMPOS_POR_DIA) + 1; }
  static tempoDoLugar(lugar) { return (lugar % TEMPOS_POR_DIA) + 1; }
  static lugar(dia, tempo, oposto = false) { return (oposto ? LUGARES : 0) + (dia - 1) * TEMPOS_POR_DIA + tempo - 1; }

  static temSabado(turno, aulasAoSabado) { return aulasAoSabado || turno === 'noite'; }

  /** Uma disciplina entra no horário quando já tem professor e carga horária. */
  static entraNoHorario(disciplina) { return Boolean(disciplina.professor && disciplina.carga); }

  /**
   * Confirma o horário de todas as turmas e devolve as aulas a gravar.
   * @param {{ turmas: { id, designacao, turno, disciplinas: { id, nome, carga, professor, oposto?, fimDoDia? }[] }[],
   *   horarios: { turma: string, disciplinas: { disciplina: string, lugares: number[] }[] }[],
   *   indisponiveis: Map<string, Set<number>>, aulasAoSabado: boolean,
   *   professores?: { id: string, nome: string }[],
   *   espacos?: { nome: string, capacidade: number, disciplinas: { id: string, tempos?: number|null }[] }[] }} dados
   *   professores: para juntar as fichas com o mesmo nome; espacos: os da escola (RF132)
   * @returns {{ turma, turno, dia, tempo, oposto, disciplina, professor }[]}
   */
  static exigirValido({ turmas, horarios, indisponiveis, aulasAoSabado, professores = [], espacos = [] }) {
    const porTurma = new Map(horarios.map((h) => [h.turma, h.disciplinas]));
    if (porTurma.size !== horarios.length) throw regra('Há turmas repetidas no horário.');
    const conhecidas = new Set(turmas.map((t) => t.id));
    if (horarios.some((h) => !conhecidas.has(h.turma))) throw regra('Há turmas que não são deste ano lectivo. Actualize a página.');

    const nomes = new Map(professores.map((p) => [p.id, p.nome]));
    const pessoaDe = (id) => (nomes.has(id) ? RegrasHorario.pessoa(nomes.get(id)) : id);
    const naoPode = new Set([...indisponiveis].flatMap(([id, dias]) => [...dias].map((dia) => `${pessoaDe(id)},${dia}`)));
    const ocupados = new Map(); // a hora de uma pessoa → a ficha que lá está
    const todas = turmas.flatMap((t) => {
      const aulas = RegrasHorario.#aulasDaTurma(t, porTurma.get(t.id) ?? [], aulasAoSabado);
      RegrasHorario.#exigirDiasValidos(t, aulas);
      for (const a of aulas) {
        if (naoPode.has(`${pessoaDe(a.professor)},${a.dia}`)) {
          throw regra(`${t.designacao}: há uma aula de ${a.nome} num dia (${DIAS[a.dia]}) em que o professor não pode vir.`);
        }
        const hora = [pessoaDe(a.professor), RegrasHorario.periodo(t.turno, a.dia, a.oposto), a.dia, a.tempo].join();
        if (ocupados.has(hora)) {
          const duasFichas = ocupados.get(hora) !== a.professor;
          throw regra(`O professor de ${a.nome} da ${t.designacao} está em duas turmas ao mesmo tempo (${DIAS[a.dia]}, ${a.tempo}.º tempo).${
            duasFichas ? ` Há duas fichas com o nome ${nomes.get(a.professor)}: gere o horário de novo ou, se forem pessoas diferentes, escreva o nome completo de cada uma.` : ''}`);
        }
        ocupados.set(hora, a.professor);
      }
      return aulas.map(({ dia, tempo, oposto, disciplina, professor }) => ({ turma: t.id, turno: t.turno, dia, tempo, oposto, disciplina, professor }));
    });
    const designacoes = new Map(turmas.map((t) => [t.id, t.designacao]));
    new EspacosHorario(espacos).exigirQueCaibam(todas.map((a) => ({ ...a, designacao: designacoes.get(a.turma),
      periodo: RegrasHorario.periodo(a.turno, a.dia, a.oposto), lugar: RegrasHorario.lugar(a.dia, a.tempo, a.oposto) })));
    return todas;
  }

  /** As aulas da turma, com a carga de cada disciplina cumprida e só nos dias em que a turma tem aulas. */
  static #aulasDaTurma(t, recebidas, aulasAoSabado) {
    const lugares = new Map(recebidas.map((r) => [r.disciplina, r.lugares]));
    const esperadas = t.disciplinas.filter(RegrasHorario.entraNoHorario);
    const ids = new Set(esperadas.map((d) => d.id));
    if (lugares.size !== recebidas.length || recebidas.some((r) => !ids.has(r.disciplina))) {
      throw regra(`${t.designacao}: a distribuição mudou entretanto. Actualize a página e gere de novo.`);
    }
    return esperadas.flatMap((d) => {
      const l = lugares.get(d.id) ?? [];
      if (l.length !== d.carga) throw regra(`${t.designacao}: ${d.nome} tem ${l.length} tempos no horário e a carga horária é de ${d.carga}. Actualize a página e gere de novo.`);
      return l.map((lugar) => {
        const dia = RegrasHorario.diaDoLugar(lugar);
        const oposto = RegrasHorario.noOposto(lugar);
        if (d.oposto && !oposto) {
          throw regra(`${t.designacao}: ${d.nome} dá-se no período oposto (${RegrasHorario.turnoOposto(t.turno) === 'tarde' ? 'tarde' : 'manhã'}). Gere o horário de novo.`);
        }
        if (oposto && dia === SABADO) throw regra(`${t.designacao}: ao sábado não há aulas no período oposto.`);
        if (dia === SABADO && !RegrasHorario.temSabado(t.turno, aulasAoSabado)) throw regra(`${t.designacao}: esta turma não tem aulas ao sábado.`);
        return { dia, oposto, tempo: RegrasHorario.tempoDoLugar(lugar), disciplina: d.id, professor: d.professor, nome: d.nome, fimDoDia: d.fimDoDia ?? RegrasHorario.daDisciplina(d.nome).fimDoDia };
      });
    });
  }

  /** Em cada dia: uma aula por tempo, sem furos, no máximo dois tempos por disciplina, e no fim nenhuma das que a escola lá não
   *  quer (de origem, a Matemática). No período oposto, as aulas podem estar em qualquer tempo: a turma vem só para elas. */
  static #exigirDiasValidos(t, aulas) {
    for (let dia = 1; dia <= SABADO; dia += 1) {
      const doDia = aulas.filter((a) => a.dia === dia && !a.oposto).sort((a, b) => a.tempo - b.tempo);
      const fora = aulas.filter((a) => a.dia === dia && a.oposto);
      const onde = `${t.designacao}, ${DIAS[dia]}`;
      if (new Set(fora.map((a) => a.tempo)).size < fora.length) throw regra(`${onde}: há duas aulas no mesmo tempo do período oposto.`);
      doDia.forEach((a, i) => {
        if (i && doDia[i - 1].tempo === a.tempo) throw regra(`${onde}: há duas aulas no ${a.tempo}.º tempo.`);
        if (a.tempo !== i + 1) throw regra(`${onde}: a turma tem um furo antes do ${a.tempo}.º tempo.`);
      });
      const porDisciplina = new Map(); // os dois períodos juntos
      [...doDia, ...fora].forEach((a) => {
        const n = (porDisciplina.get(a.disciplina) ?? 0) + 1;
        if (n > MAX_POR_DIA) throw regra(`${onde}: ${a.nome} tem mais de ${MAX_POR_DIA} tempos no mesmo dia.`);
        porDisciplina.set(a.disciplina, n);
      });
      const ultima = doDia.at(-1);
      if (ultima?.fimDoDia === 'nunca') throw regra(`${onde}: ${ultima.nome} não pode ficar no último tempo.`);
    }
  }
}
