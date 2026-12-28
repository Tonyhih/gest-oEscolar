import { RegraViolada } from '../partilhado/erros.js';
import { RegrasFiscais } from './RegrasFiscais.js';

/** A taxa geral do IVA e a da hotelaria e restauração, em percentagem (CIVA, artigo 19.º, n.º 1, alíneas a) e c)). */
const TAXA_NORMAL = 14;
const TAXA_RESTAURACAO = 7;

const TIPOS_OPERACAO = Object.freeze(['SE', 'TB', 'STP', 'SHS', 'SG']);

const comTaxa = (taxa) => Object.freeze({ taxa, codigoIsencao: null, mencao: null });
const isencao = (codigoIsencao, alinea) => Object.freeze({
  taxa: 0, codigoIsencao, mencao: `Isento nos termos da alínea ${alinea}) do n.º 1 do artigo 12.º do CIVA` });

// O que cada tratamento dá no Regime Geral e a que operações serve
const TRATAMENTOS = Object.freeze({
  isento_ensino: { operacoes: ['SE'], imposto: isencao('M21', 'l') },
  isento_livros: { operacoes: ['TB'], imposto: isencao('M13', 'd') },
  isento_transporte: { operacoes: ['STP'], imposto: isencao('M17', 'h') },
  taxa_normal: { operacoes: TIPOS_OPERACAO, imposto: comTaxa(TAXA_NORMAL) },
  // Só com as quatro condições da lei confirmadas; sem elas, leva a taxa normal (RegrasFiscais)
  taxa_restauracao: { operacoes: ['SHS'], imposto: comTaxa(TAXA_RESTAURACAO) },
});

/** Uma multa que se decidiu pôr fora do IVA. */
const NAO_SUJEITA = Object.freeze({ taxa: 0, codigoIsencao: 'M02', mencao: 'Transmissão de bens e serviços não sujeita' });

/** O que o nome de uma rubrica «outro» costuma querer dizer. */
/** @type {readonly (readonly [RegExp, { tipoOperacao: string, tratamentoIva: string }])[]} */
const PELO_NOME = Object.freeze([
  [/transport|carrinha|autocarro/, { tipoOperacao: 'STP', tratamentoIva: 'taxa_normal' }],
  [/refei|almoco|lanche|cantina|alimenta/, { tipoOperacao: 'SHS', tratamentoIva: 'taxa_normal' }],
]);
const semAcentos = (texto) => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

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
      throw new RegraViolada('Este tratamento de IVA não serve para este tipo de operação.');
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
   * O que propor ao director para uma rubrica por confirmar. Propinas e emolumentos são, em regra, ensino. Em «outro» cabe
   * tudo: só se propõe quando o nome fala de transporte ou de refeições, que levam a taxa normal. A isenção do transporte é
   * das carreiras públicas, e os 7% das refeições pedem condições que só a escola pode confirmar.
   */
  static sugerida(tipoRubrica, nome = '') {
    if (['propina', 'emolumento'].includes(tipoRubrica)) return new FiscalidadeRubrica({ tipoOperacao: 'SE', tratamentoIva: 'isento_ensino' });
    const proposta = PELO_NOME.find(([padrao]) => padrao.test(semAcentos(nome)));
    return proposta ? new FiscalidadeRubrica(proposta[1]) : null;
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
   * O imposto da linha da factura no regime de IVA da escola. Só o Regime Geral separa o IVA (CIVA, artigo 34.º, n.º 4).
   * @param {'geral'|'simplificado'|'exclusao'} regimeIva
   * @param {{ regras?: RegrasFiscais, cabinda?: boolean }} [escola] as regras da escola, e se fica em Cabinda
   * @returns {{ taxa: number, codigoIsencao: string|null, mencao: string|null }}
   */
  impostoNo(regimeIva, { regras = RegrasFiscais.PADRAO, cabinda = false } = {}) {
    if (MENCAO_DO_REGIME[regimeIva]) return MENCAO_DO_REGIME[regimeIva];
    const { imposto } = TRATAMENTOS[this.#tratamentoIva];
    if (!imposto.taxa) return imposto;
    return this.#comTaxa(this.#tratamentoIva === 'taxa_restauracao' && !regras.restauracaoReduzida ? TAXA_NORMAL : imposto.taxa, { regras, cabinda });
  }

  /**
   * O da multa por atraso de uma cobrança desta rubrica, pela regra da escola.
   * @param {'geral'|'simplificado'|'exclusao'} regimeIva @param {{ regras?: RegrasFiscais, cabinda?: boolean }} [escola]
   */
  impostoDaMulta(regimeIva, { regras = RegrasFiscais.PADRAO, cabinda = false } = {}) {
    if (MENCAO_DO_REGIME[regimeIva] || regras.multaIva === 'segue_servico') return this.impostoNo(regimeIva, { regras, cabinda });
    return regras.multaIva === 'nao_sujeita' ? NAO_SUJEITA : this.#comTaxa(TAXA_NORMAL, { regras, cabinda });
  }

  /** Em Cabinda os bens têm uma taxa própria (CIVA, artigo 19.º, n.º 1, alínea e)); os serviços, só se a escola o disser. */
  #comTaxa(taxa, { regras, cabinda }) {
    return comTaxa(cabinda && (this.#tipoOperacao === 'TB' || regras.cabindaReduzNosServicos) ? regras.cabindaTaxaBens : taxa);
  }

  paraLinha() { return { tipo_operacao: this.#tipoOperacao, tratamento_iva: this.#tratamentoIva }; }
}
