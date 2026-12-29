const TIPOS = ['FR', 'NC', 'FA'];
/** Depois deste dia a AGT já dá séries do ano seguinte. */
const ULTIMO_DIA_SO_DO_ANO = '-12-15';

/** @typedef {{ estabelecimentoId: string, tipo: string, ano: number, contingencia: boolean, recuperacao: boolean }} UsoDeSerie */

/**
 * Que séries uma escola que factura tem de ter. Por estabelecimento e por ano: a normal e a de contingência, de
 * facturas-recibo, de notas de crédito e de facturas de adiantamento, e uma de facturas-recibo só para as que entram do papel ou de um duplicado. A partir de
 * 16 de Dezembro, também as do ano seguinte.
 */
export class SeriesNecessarias {
  /** Os anos de que se pedem séries neste dia (aaaa-mm-dd). @returns {number[]} */
  static anos(hoje) {
    const ano = Number(hoje.slice(0, 4));
    return hoje > `${ano}${ULTIMO_DIA_SO_DO_ANO}` ? [ano, ano + 1] : [ano];
  }

  /** @param {{ hoje: string, estabelecimentos: string[] }} dados os que estão em uso e têm código da AGT @returns {UsoDeSerie[]} */
  static usos({ hoje, estabelecimentos }) {
    return SeriesNecessarias.anos(hoje).flatMap((ano) => estabelecimentos.flatMap((estabelecimentoId) => [
      ...TIPOS.flatMap((tipo) => [false, true].map((contingencia) => ({ estabelecimentoId, tipo, ano, contingencia, recuperacao: false }))),
      { estabelecimentoId, tipo: 'FR', ano, contingencia: false, recuperacao: true },
    ]));
  }

  /**
   * As que faltam: de um uso sem série nenhuma, ou em que a única está a chegar ao fim.
   * @param {{ hoje: string, estabelecimentos: string[], series: import('./Serie.js').Serie[] }} dados series: as que não estão fechadas nem são de formação
   */
  static emFalta({ hoje, estabelecimentos, series }) {
    const servem = new Set(series.filter((s) => !s.quaseNoFim).map((s) => SeriesNecessarias.chave(s)));
    return SeriesNecessarias.usos({ hoje, estabelecimentos }).filter((u) => !servem.has(SeriesNecessarias.chave(u)));
  }

  /** Identifica um uso, venha de uma série, de um pedido ou da lista das necessárias. */
  static chave({ estabelecimentoId, tipo, ano, contingencia, recuperacao }) { return [estabelecimentoId, tipo, ano, contingencia, recuperacao].join(' '); }
}
