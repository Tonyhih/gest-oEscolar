/** Os tipos de documento que a escola emite, com o código que abre o número. */
export class TipoDocumentoFiscal {
  static #tipos = new Map();

  /** @param {string|TipoDocumentoFiscal} codigo */
  static de(codigo) {
    const t = TipoDocumentoFiscal.#tipos.get(String(codigo));
    if (!t) throw new TypeError(`Tipo de documento fiscal desconhecido: ${codigo}`);
    return t;
  }
  static registar(t) { TipoDocumentoFiscal.#tipos.set(t.codigo, t); return t; }

  #codigo;
  #nome;
  #papel;

  /** @param {{ codigo: string, nome: string, papel: 'factura'|'recibo'|'credito' }} dados */
  constructor({ codigo, nome, papel }) {
    this.#codigo = codigo;
    this.#nome = nome;
    this.#papel = papel;
    Object.freeze(this);
  }

  get codigo() { return this.#codigo; }
  get nome() { return this.#nome; }
  /** Factura o que a escola prestou ou vendeu: tem linhas e pode levar notas de crédito. */
  get factura() { return this.#papel === 'factura'; }
  /** Diz que facturas já emitidas foram pagas: não tem linhas, tem documentos. */
  get recibo() { return this.#papel === 'recibo'; }
  /** Anula ou rectifica uma factura: as linhas vêm dela. */
  get credito() { return this.#papel === 'credito'; }
  toString() { return this.#codigo; }

  static FR = TipoDocumentoFiscal.registar(new TipoDocumentoFiscal({ codigo: 'FR', nome: 'Factura-recibo', papel: 'factura' }));
  /** O que se recebeu por conta de meses que ainda não começaram. Abate-se com notas de crédito, mês a mês. */
  static FA = TipoDocumentoFiscal.registar(new TipoDocumentoFiscal({ codigo: 'FA', nome: 'Factura de adiantamento', papel: 'factura' }));
  static FT = TipoDocumentoFiscal.registar(new TipoDocumentoFiscal({ codigo: 'FT', nome: 'Factura', papel: 'factura' }));
  static RG = TipoDocumentoFiscal.registar(new TipoDocumentoFiscal({ codigo: 'RG', nome: 'Recibo', papel: 'recibo' }));
  static NC = TipoDocumentoFiscal.registar(new TipoDocumentoFiscal({ codigo: 'NC', nome: 'Nota de crédito', papel: 'credito' }));
}
