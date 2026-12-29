import { RegraViolada } from '../partilhado/erros.js';
import { Nif } from './Nif.js';
import { RegrasFiscais } from './RegrasFiscais.js';

/**
 * Quem factura: a escola, tal como está na AGT (NIF, nome e morada fiscais, regime de IVA, código de actividade) e o
 * modo de facturar. Uma por escola. O ambiente (simulado, testes ou produção) não é escolha da escola e não entra aqui.
 */
export class DadosFiscais {
  static REGIMES = Object.freeze(['geral', 'simplificado', 'exclusao']);
  static MODOS = Object.freeze(['factura_recibo', 'factura_e_recibo']);

  #nif;
  #nomeFiscal;
  #moradaFiscal;
  #regimeIva;
  #codigoActividade;
  #adesaoAgtEm;
  #modo;
  #regras;

  /**
   * @param {{ nif: string, nomeFiscal: string, moradaFiscal: string, regimeIva: string, codigoActividade?: string|null,
   *   adesaoAgtEm?: string|null, modo?: string, regras?: RegrasFiscais }} dados datas em aaaa-mm-dd
   */
  constructor({ nif, nomeFiscal, moradaFiscal, regimeIva, codigoActividade = null, adesaoAgtEm = null, modo = 'factura_recibo',
    regras = RegrasFiscais.PADRAO }) {
    if (!DadosFiscais.REGIMES.includes(regimeIva)) throw new TypeError(`Regime de IVA desconhecido: ${regimeIva}`);
    if (!DadosFiscais.MODOS.includes(modo)) throw new TypeError(`Modo de facturação desconhecido: ${modo}`);
    this.#nif = Nif.de(nif);
    this.#nomeFiscal = nomeFiscal;
    this.#moradaFiscal = moradaFiscal;
    this.#regimeIva = regimeIva;
    this.#codigoActividade = codigoActividade || null;
    this.#adesaoAgtEm = adesaoAgtEm || null;
    this.#modo = modo;
    this.#regras = regras;
  }

  /**
   * Os dados que o director grava. A adesão à AGT já aconteceu: não pode ser depois do limite dado por quem chama
   * (amanhã no servidor: em Angola o navegador já pode estar no dia seguinte).
   */
  static gravar(dados, { limite }) {
    if (dados.adesaoAgtEm && dados.adesaoAgtEm > limite) throw new RegraViolada('A data de adesão à AGT não pode ser depois de hoje.');
    return new DadosFiscais(dados);
  }

  static daLinha(l) {
    return new DadosFiscais({ nif: l.nif, nomeFiscal: l.nome_fiscal, moradaFiscal: l.morada_fiscal, regimeIva: l.regime_iva,
      codigoActividade: l.codigo_actividade, adesaoAgtEm: l.adesao_agt_em, modo: l.modo, regras: RegrasFiscais.daLinha(l) });
  }

  paraLinha() {
    return { nif: this.#nif.valor, nome_fiscal: this.#nomeFiscal, morada_fiscal: this.#moradaFiscal, regime_iva: this.#regimeIva,
      codigo_actividade: this.#codigoActividade, adesao_agt_em: this.#adesaoAgtEm, modo: this.#modo, ...this.#regras.paraLinha() };
  }

  get regimeIva() { return this.#regimeIva; }
  /** Como a escola factura o que a lei deixa em dúvida. */
  get regras() { return this.#regras; }
  /** 'factura_recibo' (uma FR quando se paga) ou 'factura_e_recibo' (uma FT por mês e um RG quando se paga). */
  get modo() { return this.#modo; }
  /** Quem emite, para copiar para o documento: se a escola mudar de morada, a factura antiga mantém a que tinha. */
  get emissor() { return Object.freeze({ nif: this.#nif.valor, nome: this.#nomeFiscal, morada: this.#moradaFiscal }); }

  /** Recusa a emissão enquanto a escola não disser que aderiu à AGT e que actividade tem. @param {string|null} [data] a do documento, se não for a de hoje */
  exigirProntos(data = null) {
    if (!this.#adesaoAgtEm) throw new RegraViolada('A escola ainda não pode facturar: falta a data de adesão à AGT. O director indica-a em Configuração › Dados fiscais.');
    if (data && data < this.#adesaoAgtEm) throw new RegraViolada('O papel tem uma data anterior à adesão da escola à AGT, e ela não o aceita com essa data.');
    if (!this.#codigoActividade) throw new RegraViolada('A escola ainda não pode facturar: falta o código de actividade. O director indica-o em Configuração › Dados fiscais.');
  }

  /**
   * O que ainda falta para a escola poder facturar, pela ordem em que se trata. Lista vazia: nada, do lado dos dados.
   * @param {DadosFiscais|null} dados null se a escola ainda não os gravou
   * @param {import('./Estabelecimento.js').Estabelecimento[]} estabelecimentos
   * @param {number} [rubricasPorConfirmar] rubricas em uso sem o tipo de operação e o IVA
   * @param {boolean} [semChave] falta a chave da AGT com que a escola assina (em ensaio não é precisa)
   * @returns {string[]} códigos estáveis para o front-end
   */
  static emFalta(dados, estabelecimentos, rubricasPorConfirmar = 0, semChave = false) {
    const falta = [];
    if (!dados) falta.push('dados_fiscais');
    else {
      if (!dados.#codigoActividade) falta.push('codigo_actividade');
      if (!dados.#adesaoAgtEm) falta.push('adesao_agt');
      if (semChave) falta.push('chave');
    }
    const activos = estabelecimentos.filter((e) => e.activo);
    if (!activos.length) falta.push('estabelecimento');
    else if (!activos.some((e) => e.prontoParaFacturar)) falta.push('codigo_estabelecimento');
    if (rubricasPorConfirmar) falta.push('rubricas');
    return falta;
  }
}
