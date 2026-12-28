/** Cada regra: a coluna, o nome na API, o que pode ser e o que é enquanto ninguém a mudar. */
const REGRAS = Object.freeze(/** @type {Record<string, { coluna: string, valores: (string|number)[] }>} */ ({
  multaIva: { coluna: 'multa_iva', valores: ['segue_servico', 'taxa_normal', 'nao_sujeita'] },
  adiantados: { coluna: 'adiantados', valores: ['factura_adiantamento', 'factura_recibo'] },
  cabindaTaxaBens: { coluna: 'cabinda_taxa_bens', valores: [1, 2] },
  cabindaServicos: { coluna: 'cabinda_servicos', valores: ['nacional', 'reduzida'] },
  papelData: { coluna: 'papel_data', valores: ['registo', 'papel'] },
  recusaComprador: { coluna: 'recusa_comprador', valores: ['mantem', 'exige_nota'] },
}));

/** As quatro condições da taxa de 7% na restauração (CIVA, artigo 19.º, n.º 2), todas ao mesmo tempo. */
const CONDICOES = Object.freeze(['imoveis', 'veiculos', 'facturas_electronicas', 'declaracoes']);

/**
 * Como a escola factura o que a lei deixa em dúvida. O contabilista ou a AGT ainda não confirmaram estas respostas, por isso
 * são dados da escola e não código: o director muda-as em Configuração › Dados fiscais. A primeira de cada lista é a que vale
 * por omissão. O que já se emitiu fica como estava. Value Object imutável.
 */
export class RegrasFiscais {
  static get CONDICOES() { return CONDICOES; }
  /** O que cada regra pode ser, pelo nome da API. @returns {Record<string, readonly (string|number)[]>} */
  static get VALORES() { return Object.fromEntries(Object.entries(REGRAS).map(([nome, r]) => [nome, r.valores])); }

  #regras = {};
  #condicoes;

  /**
   * @param {{ multaIva?: string, adiantados?: string, cabindaTaxaBens?: number, cabindaServicos?: string, papelData?: string,
   *   recusaComprador?: string, restauracaoCondicoes?: readonly string[] }} [dados] o que faltar fica por omissão
   */
  constructor({ restauracaoCondicoes = [], ...dados } = {}) {
    for (const [nome, { valores }] of Object.entries(REGRAS)) {
      const valor = dados[nome] ?? valores[0];
      if (!valores.includes(valor)) throw new TypeError(`Regra desconhecida, ${nome}: ${valor}`);
      this.#regras[nome] = valor;
    }
    const estranha = restauracaoCondicoes.find((c) => !CONDICOES.includes(c));
    if (estranha) throw new TypeError(`Condição desconhecida: ${estranha}`);
    this.#condicoes = Object.freeze(CONDICOES.filter((c) => restauracaoCondicoes.includes(c)));
    Object.freeze(this);
  }

  static PADRAO = new RegrasFiscais();

  static daLinha(l) {
    return new RegrasFiscais({ ...Object.fromEntries(Object.entries(REGRAS).map(([nome, { coluna }]) => [nome, l[coluna]])),
      restauracaoCondicoes: l.restauracao_condicoes ?? [] });
  }

  paraLinha() {
    return { ...Object.fromEntries(Object.entries(REGRAS).map(([nome, { coluna }]) => [coluna, this.#regras[nome]])), restauracao_condicoes: [...this.#condicoes] };
  }

  /** Estas, com o que se quiser mudar; o que vier por indicar fica como está. */
  com(mudancas) {
    const indicadas = Object.fromEntries(Object.entries(mudancas).filter(([, v]) => v !== undefined));
    return new RegrasFiscais({ ...this.#regras, restauracaoCondicoes: this.#condicoes, ...indicadas });
  }

  /** O IVA da multa por atraso: 'segue_servico', 'taxa_normal' ou 'nao_sujeita'. */
  get multaIva() { return this.#regras.multaIva; }
  /** Se os meses pagos antes de começarem saem numa factura de adiantamento; senão, vão na factura-recibo com o resto. */
  get facturaDeAdiantamento() { return this.#regras.adiantados === 'factura_adiantamento'; }
  /** Em percentagem. */
  get cabindaTaxaBens() { return this.#regras.cabindaTaxaBens; }
  get cabindaReduzNosServicos() { return this.#regras.cabindaServicos === 'reduzida'; }
  /** Se uma factura que já existia em papel vai para a AGT com a data do papel; senão, com a do dia em que se regista. */
  get dataDoPapel() { return this.#regras.papelData === 'papel'; }
  /** Se uma factura certa se pode manter depois de o encarregado a recusar. */
  get recusadaPodeManter() { return this.#regras.recusaComprador === 'mantem'; }
  get restauracaoCondicoes() { return this.#condicoes; }
  /** A escola confirmou as quatro condições: as refeições podem levar 7%. */
  get restauracaoReduzida() { return this.#condicoes.length === CONDICOES.length; }
}
