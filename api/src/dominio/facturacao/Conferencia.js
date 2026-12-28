/** As que a AGT tem de ter: já respondeu que são válidas. */
const NA_AGT = ['valido', 'anulado'];
/** Destas não se espera que a AGT as liste: ainda não lhe chegaram, ou recusou-as. */
const PODE_NAO_ESTAR = ['por_assinar', 'por_enviar', 'parado', 'enviado', 'rejeitado'];

/**
 * @typedef {{ numero: string, tipo: string, data: string, total: string, comprador: 'recusou'|'aceitou'|'nada' }} FacturaDaAgt total: com duas casas
 * @typedef {{ id: string, numero: string, estado: string, total: string }} FacturaNossa
 * @typedef {{ tipo: 'falta_na_agt'|'so_na_agt'|'valor'|'comprador', numero: string, documentoId: string|null, totalAgt: string|null }} Diferenca
 */

/** Compara, factura a factura, o que a AGT tem de um dia com o que nós temos. */
export class Conferencia {
  /** Quantos dias depois de emitidas se voltam a ver: o comprador tem dois meses para recusar, e a última é depois disso. */
  static get VOLTAS() { return [1, 7, 30, 61]; }

  /** @param {{ aqui: FacturaNossa[], naAgt: FacturaDaAgt[] }} listas do mesmo dia @returns {Diferenca[]} */
  static comparar({ aqui, naAgt }) {
    const nossas = new Map(aqui.map((d) => [d.numero, d]));
    const delas = new Set(naAgt.map((d) => d.numero));
    /** @type {Diferenca[]} */
    const diferencas = [];
    for (const f of naAgt) {
      const nossa = nossas.get(f.numero);
      const dizer = (/** @type {Diferenca['tipo']} */ tipo) => diferencas.push({ tipo, numero: f.numero, documentoId: nossa?.id ?? null, totalAgt: f.total });
      if (!nossa) dizer('so_na_agt');
      else if (nossa.total !== f.total) dizer('valor');
      if (f.comprador === 'recusou') dizer('comprador');
    }
    for (const d of aqui) {
      if (delas.has(d.numero) || PODE_NAO_ESTAR.includes(d.estado)) continue;
      if (!NA_AGT.includes(d.estado)) throw new TypeError(`Estado desconhecido: ${d.estado}`);
      diferencas.push({ tipo: 'falta_na_agt', numero: d.numero, documentoId: d.id, totalAgt: null });
    }
    return diferencas;
  }
}
