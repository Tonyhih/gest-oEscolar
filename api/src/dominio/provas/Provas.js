import { regra } from '../partilhado/erros.js';

/**
 * Datas das provas (Fase 3, domínio): o professor marca a prova do professor (NPP; CP1 no técnico) e a prova
 * trimestral (NPT; CP2 no técnico) de cada trimestre. Responsabilidade única: nomes e regras das datas.
 */
export const PROVAS = ['npp', 'npt'];

/** Nome de cada prova, conforme o ramo da turma. */
export const nomeProva = (prova, tecnico) => (tecnico
  ? { npp: '1.ª prova do professor (CP1)', npt: '2.ª prova do professor (CP2)' }
  : { npp: 'Prova do professor', npt: 'Prova trimestral' })[prova];

export const Provas = {
  /** As linhas gravadas como { npp, npt } (null quando a prova não está marcada). */
  datas(linhas) {
    const de = (p) => linhas.find((r) => r.prova === p)?.data ?? null;
    return { npp: de('npp'), npt: de('npt') };
  },

  /** Cada data marcada (as datas vêm em AAAA-MM-DD) tem de estar dentro do trimestre, se ele tiver datas. */
  exigirDentroDoTrimestre({ npp, npt }, trimestre, periodo) {
    for (const data of [npp, npt]) {
      if (data && periodo && (data < periodo.inicio || data > periodo.fim)) {
        throw regra(`A data da prova tem de estar dentro do ${trimestre}.º trimestre (${periodo.inicio} a ${periodo.fim}).`);
      }
    }
  },

  /** O que gravar: undefined deixa a prova como está; null apaga a marcação; uma data marca-a. */
  alteracoes({ npp, npt }) {
    return [['npp', npp], ['npt', npt]].filter(([, data]) => data !== undefined);
  },
};
