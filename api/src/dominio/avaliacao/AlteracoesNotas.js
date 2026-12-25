import { regimeDaTurma } from './regimes.js';

/**
 * Um registo da auditoria visto pelo professor da disciplina: o que mudou na sua mini-pauta, nota a nota. Só sai o
 * que é dessa disciplina: um lote de votos do conselho pode ter votos de outras, que não se mostram.
 */
export class AlteracoesNotas {
  /**
   * @param {{ accao: string, antes: any, depois: any, disciplina_id: string, matricula_id?: string|null, ramo?: string, classe_de_exame?: boolean }} registo
   * @returns {{ trimestre: number|null, alteracoes: { matricula: string, nota: string, de: number|null, para: number|null, notaCalculada?: number|null, acrescimo?: number }[], total: number|null }}
   *   total: quantos alunos tinha a gravação, quando é antiga e não diz o que mudou
   */
  static doRegisto(registo) {
    const { accao, antes, depois } = registo;
    const nome = AlteracoesNotas.#nomes(registo);
    if (accao === 'votar') {
      return {
        trimestre: null, total: null,
        alteracoes: (depois?.votos ?? []).filter((v) => v.disciplinaId === registo.disciplina_id)
          .map((v) => ({ matricula: v.matricula, nota: 'Voto', de: v.antes, para: v.depois, notaCalculada: v.notaCalculada ?? null, ...(v.acrescimo ? { acrescimo: v.acrescimo } : {}) })),
      };
    }
    if (accao === 'corrigir_nota') {
      const campo = Object.keys(antes ?? {}).find((k) => k !== 'trimestre' && (k !== 'mac' || Object.keys(antes).length === 2));
      return {
        trimestre: antes?.trimestre ?? null, total: null,
        alteracoes: campo ? [{ matricula: registo.matricula_id, nota: nome(campo), de: antes[campo], para: depois?.[campo] ?? null }] : [],
      };
    }
    const mudancas = depois?.alteracoes;
    return {
      trimestre: depois?.trimestre ?? null, total: mudancas ? null : (depois?.itens ?? []).length,
      alteracoes: (mudancas ?? []).map((a) => ({ matricula: a.matricula, nota: nome(a.campo), de: a.de, para: a.para })),
    };
  }

  /** @param {{ ramo?: string, classe_de_exame?: boolean }} registo */
  static #nomes({ ramo, classe_de_exame }) {
    const [p1, p2] = regimeDaTurma({ ramo, classe_de_exame }).nomesProvas;
    const fixos = { npp: p1, npt: p2, exame: 'PF', mac: 'MAC' };
    return (campo) => fixos[campo] ?? campo.replace(/^ac/, 'AV');
  }
}
