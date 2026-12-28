const POR_PAGINA = 10;

/** @typedef {{ codigo: string, tipo: string, ano: number, contingencia: boolean, estabelecimento: string, ultimo: number }} SerieGuardada */
/** @typedef {{ numero: string, tipo: string, data: string, total: number }} FacturaGuardada */

/**
 * O que a AGT de brincar guarda de cada contribuinte: as séries que deu e as facturas que aceitou. Serve para as listas.
 *
 * Esquece tudo quando o processo reinicia. Para não dizer então que não tem nada, pode ir buscar o que lhe falta a uma memória
 * de fora (a base de dados do PJschool, em ensaio).
 */
export class ArquivoAgt {
  #memoria;
  /** @type {Map<string, SerieGuardada & { nif: string }>} */
  #series = new Map();
  /** @type {Map<string, FacturaGuardada & { nif: string }>} */
  #facturas = new Map();
  #comprador = new Map();
  #conta = 0;
  #inicio = Date.now().toString(36).toUpperCase();

  /** @param {{ series: (nif: string) => Promise<SerieGuardada[]>, facturas: (nif: string, periodo: { de: string, ate: string }) => Promise<FacturaGuardada[]> }|null} memoria */
  constructor(memoria = null) { this.#memoria = memoria; }

  /** Dá uma série com um código que não repete, nem depois de reiniciar. O código leva o ano, como a AGT manda. */
  darSerie(nif, { tipo, ano, contingencia, estabelecimento }) {
    const codigo = `${tipo}${String(ano).slice(-2)}S${this.#inicio}${(this.#conta += 1)}${contingencia ? 'C' : 'N'}`;
    this.#series.set(`${nif} ${codigo}`, { nif, codigo, tipo, ano, contingencia, estabelecimento, ultimo: 0 });
    return codigo;
  }

  /** @returns {SerieGuardada|undefined} só as que se lembra de ter dado */
  serie(nif, codigo) { return this.#series.get(`${nif} ${codigo}`); }

  /** Guarda uma factura que chegou. Só as aceites é que aparecem nas listas, mas o número de uma rejeitada também está gasto. */
  receber(nif, d, aceite) {
    const [codigo, sequencia] = d.documentNo.split(' ')[1].split('/');
    const serie = this.serie(nif, codigo);
    if (serie) serie.ultimo = Math.max(serie.ultimo, Number(sequencia));
    if (aceite) this.#facturas.set(`${nif} ${d.documentNo}`, { nif, numero: d.documentNo, tipo: d.documentType, data: d.documentDate, total: d.documentTotals.grossTotal });
  }

  /** O comprador disse à AGT que recusa, ou que aceita, uma factura. @param {'V'|'R'} resposta */
  responderComprador(numero, resposta) { this.#comprador.set(numero, resposta); }

  async series(nif, { estabelecimento, ano }) {
    const daMemoria = this.#memoria ? await this.#memoria.series(nif) : [];
    const todas = new Map(daMemoria.map((s) => [s.codigo, s]));
    for (const s of this.#series.values()) if (s.nif === nif) todas.set(s.codigo, { ...s, ultimo: Math.max(s.ultimo, todas.get(s.codigo)?.ultimo ?? 0) });
    return [...todas.values()].filter((s) => s.estabelecimento === estabelecimento && (!ano || s.ano === ano)).map((s) => ({
      seriesCode: s.codigo, seriesYear: String(s.ano), documentType: s.tipo, seriesStatus: s.ultimo ? 'U' : 'A', seriesContingencyIndicator: s.contingencia ? 'C' : 'N',
      invoicingMethod: 'FESF', firstDocumentApproved: '1', lastDocumentApproved: '999999999999', ...(s.ultimo ? { firstDocumentCreated: '1', lastDocumentCreated: String(s.ultimo) } : {}),
    }));
  }

  /** Uma página das facturas de um período, dez de cada vez. */
  async pagina(nif, { de, ate, pagina }) {
    const todas = new Map((this.#memoria ? await this.#memoria.facturas(nif, { de, ate }) : []).map((f) => [f.numero, f]));
    for (const f of this.#facturas.values()) if (f.nif === nif && f.data >= de && f.data <= ate) todas.set(f.numero, f);
    const lista = [...todas.values()];
    return { documentResultCount: lista.length, documentResultList: lista.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((f) => ({
      documentInfo: { supplierTaxRegistrationNumber: nif, documentNo: f.numero, documentStatus: 'N', documentDate: f.data, documentType: f.tipo, documentTotals: { grossTotal: f.total } },
      customerAcceptance: this.#comprador.get(f.numero) ?? 'N' })) };
  }

  /** @param {string} numero */
  esquecer(nif, numero) { this.#facturas.delete(`${nif} ${numero}`); }
}
