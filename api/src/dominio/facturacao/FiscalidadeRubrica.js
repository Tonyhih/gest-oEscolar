import { RegraViolada } from '../partilhado/erros.js';

/** A taxa geral do IVA, em percentagem (CIVA, artigo 19.º, n.º 1, alínea a)). */
const TAXA_NORMAL = 14;

const TIPOS_OPERACAO = Object.freeze(['SE', 'TB', 'STP', 'SHS', 'SG']);

const isencao = (codigoIsencao, alinea) => Object.freeze({
  taxa: 0, codigoIsencao, mencao: `Isento nos termos da alínea ${alinea}) do n.º 1 do artigo 12.º do CIVA` });

// O que cada tratamento dá no Regime Geral e a que operações serve
const TRATAMENTOS = Object.freeze({
  isento_ensino: { operacoes: ['SE'], imposto: isencao('M21', 'l') },
  isento_livros: { operacoes: ['TB'], imposto: isencao('M13', 'd') },
  isento_transporte: { operacoes: ['STP'], imposto: isencao('M17', 'h') },
  taxa_normal: { operacoes: TIPOS_OPERACAO, imposto: Object.freeze({ taxa: TAXA_NORMAL, codigoIsencao: null, mencao: null }) },
});

// Fora do Regime Geral não se liquida IVA na factura: todas as linhas levam a menção do regime
const MENCAO_DO_REGIME = Object.freeze({
  simplificado: Object.freeze({ taxa: 0, codigoIsencao: 'M00', mencao: 'IVA - Regime Simplificado' }),
  exclusao: Object.freeze({ taxa: 0, codigoIsencao: 'M04', mencao: 'IVA - Regime de Exclusão' }),
});

/**
 * O que uma rubrica é para a AGT: o tipo de operação (SE ensino, TB bens, STP transporte de passageiros, SHS hotelaria
 * e similares, SG outros serviços) e o tratamento de IVA. Value Object imutável; sem os dois dados não existe, e sem
 * ele a rubrica não se factura.
 */
export class FiscalidadeRubrica {
  static TIPOS_OPERACAO = TIPOS_OPERACAO;
  static TRATAMENTOS = Object.freeze(Object.keys(TRATAMENTOS));

  #tipoOperacao;
  #tratamentoIva;

  /** @param {{ tipoOperacao: string, tratamentoIva: string }} dados */
  constructor({ tipoOperacao, tratamentoIva }) {
    if (!TIPOS_OPERACAO.includes(tipoOperacao)) throw new TypeError(`Tipo de operação desconhecido: ${tipoOperacao}`);
    if (!Object.hasOwn(TRATAMENTOS, tratamentoIva)) throw new TypeError(`Tratamento de IVA desconhecido: ${tratamentoIva}`);
    if (!TRATAMENTOS[tratamentoIva].operacoes.includes(tipoOperacao)) {
      throw new RegraViolada('Esta isenção de IVA não serve para este tipo de operação.');
    }
    this.#tipoOperacao = tipoOperacao;
    this.#tratamentoIva = tratamentoIva;
    Object.freeze(this);
  }

  /** A da linha da base de dados, ou null se ninguém a confirmou ainda. */
  static daLinha(l) {
    return l.tipo_operacao && l.tratamento_iva
      ? new FiscalidadeRubrica({ tipoOperacao: l.tipo_operacao, tratamentoIva: l.tratamento_iva }) : null;
  }

  /**
   * O que propor ao director para uma rubrica por confirmar. Propinas e emolumentos são, em regra, ensino; em «outro»
   * cabe tudo (uniformes, transporte, refeições), por isso não se propõe nada.
   */
  static sugerida(tipoRubrica) {
    return ['propina', 'emolumento'].includes(tipoRubrica)
      ? new FiscalidadeRubrica({ tipoOperacao: 'SE', tratamentoIva: 'isento_ensino' }) : null;
  }

  /** A da rubrica que vai para uma factura: recusa a que não tem os dados. É por aqui que a emissão a lê. */
  static paraFacturar(linha) {
    const fiscalidade = FiscalidadeRubrica.daLinha(linha);
    if (!fiscalidade) {
      throw new RegraViolada(`A rubrica «${linha.nome}» ainda não tem o tipo de operação e o IVA. O director indica-os em Configuração › Dados fiscais.`);
    }
    return fiscalidade;
  }

  /** Uma rubrica que já saiu numa factura mantém o nome. */
  static exigirNomeLivre(linha, nome) {
    if (nome !== undefined && nome !== linha.nome && linha.facturada_em) {
      throw new RegraViolada(`A rubrica «${linha.nome}» já saiu em facturas e o nome não pode mudar. Desactive-a e crie outra.`);
    }
  }

  get tipoOperacao() { return this.#tipoOperacao; }
  get tratamentoIva() { return this.#tratamentoIva; }

  igual(outra) { return outra?.tipoOperacao === this.#tipoOperacao && outra?.tratamentoIva === this.#tratamentoIva; }

  /**
   * O imposto da linha da factura no regime de IVA da escola.
   * @param {'geral'|'simplificado'|'exclusao'} regimeIva
   * @returns {{ taxa: number, codigoIsencao: string|null, mencao: string|null }}
   */
  impostoNo(regimeIva) { return MENCAO_DO_REGIME[regimeIva] ?? TRATAMENTOS[this.#tratamentoIva].imposto; }

  paraLinha() { return { tipo_operacao: this.#tipoOperacao, tratamento_iva: this.#tratamentoIva }; }
}
