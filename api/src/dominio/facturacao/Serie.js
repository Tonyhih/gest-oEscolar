import { conflito, regra } from '../partilhado/erros.js';
import { EstadoSerie } from './EstadoSerie.js';
import { TipoDocumentoFiscal } from './TipoDocumentoFiscal.js';

const CODIGO = /^[A-Za-z0-9]{3,60}$/;
/** Quando faltam tão poucos números, pede-se já a série seguinte: um quinto dos que tem, até 500. */
const RESERVA_MAXIMA = 500;
const inteiroPositivo = (n) => Number.isSafeInteger(n) && n >= 1;

/**
 * Uma série de numeração dada pela AGT: serve um tipo de documento, um ano civil e um estabelecimento, e é normal ou
 * de contingência. O código e os números autorizados são os da AGT; o PJschool só os gasta por ordem, sem saltos.
 * Quem grava tem de ter a série bloqueada na base de dados: aqui não há defesa contra duas emissões ao mesmo tempo.
 */
export class Serie {
  #tipo;
  #ano;
  #estabelecimentoId;
  #contingencia;
  #formacao;
  #recuperacao;
  #codigo;
  #primeiro;
  #ultimo;
  #proximo;
  #estado;
  #ultimaEmissaoEm;

  /**
   * @param {{ tipo: string|TipoDocumentoFiscal, ano: number, estabelecimentoId: string, contingencia?: boolean, formacao?: boolean,
   *   recuperacao?: boolean, codigo: string, primeiro?: number, ultimo: number, proximo?: number, estado?: string, ultimaEmissaoEm?: Date|null }} dados
   *   formacao: só para aprender a usar o módulo, os documentos dela não são facturas; recuperacao: só para as
   *   facturas que já existiam em papel ou num duplicado
   */
  constructor({ tipo, ano, estabelecimentoId, contingencia = false, formacao = false, recuperacao = false, codigo, primeiro = 1, ultimo,
    proximo = primeiro, estado = 'A', ultimaEmissaoEm = null }) {
    if (!Number.isInteger(ano) || ano < 2025) throw new TypeError(`Ano da série inválido: ${ano}`);
    if (!CODIGO.test(codigo ?? '')) throw new TypeError(`Código de série inválido: ${codigo}`);
    if (![primeiro, ultimo, proximo].every(inteiroPositivo) || primeiro > ultimo || proximo < primeiro || proximo > ultimo + 1) {
      throw new TypeError(`Números da série inválidos: ${primeiro} a ${ultimo}, próximo ${proximo}`);
    }
    if ([contingencia, formacao, recuperacao].filter(Boolean).length > 1) throw new TypeError('Uma série é de contingência, de formação ou de recuperação, e só de uma delas.');
    this.#tipo = TipoDocumentoFiscal.de(tipo);
    this.#ano = ano;
    this.#estabelecimentoId = estabelecimentoId;
    this.#contingencia = contingencia;
    this.#formacao = formacao;
    this.#recuperacao = recuperacao;
    this.#codigo = codigo;
    this.#primeiro = primeiro;
    this.#ultimo = ultimo;
    this.#proximo = proximo;
    this.#estado = EstadoSerie.de(estado);
    this.#ultimaEmissaoEm = ultimaEmissaoEm;
  }

  static daLinha(l) {
    return new Serie({ tipo: l.tipo, ano: l.ano, estabelecimentoId: l.estabelecimento_id, contingencia: l.contingencia, formacao: l.formacao,
      recuperacao: l.recuperacao, codigo: l.codigo, primeiro: l.primeiro, ultimo: l.ultimo, proximo: l.proximo, estado: l.estado, ultimaEmissaoEm: l.ultima_emissao_em });
  }

  paraLinha() {
    return { tipo: this.#tipo.codigo, ano: this.#ano, estabelecimento_id: this.#estabelecimentoId, contingencia: this.#contingencia,
      formacao: this.#formacao, recuperacao: this.#recuperacao, codigo: this.#codigo, primeiro: this.#primeiro, ultimo: this.#ultimo, ...this.usoParaLinha() };
  }

  /** Só o que muda ao dar um número ou ao fechar. */
  usoParaLinha() { return { proximo: this.#proximo, estado: this.#estado.valor, ultima_emissao_em: this.#ultimaEmissaoEm }; }

  get tipo() { return this.#tipo; }
  get ano() { return this.#ano; }
  get estabelecimentoId() { return this.#estabelecimentoId; }
  get contingencia() { return this.#contingencia; }
  get formacao() { return this.#formacao; }
  get recuperacao() { return this.#recuperacao; }
  get codigo() { return this.#codigo; }
  get primeiro() { return this.#primeiro; }
  get ultimo() { return this.#ultimo; }
  get proximo() { return this.#proximo; }
  get estado() { return this.#estado; }
  /** O momento do último número dado; null se ainda não deu nenhum. */
  get ultimaEmissaoEm() { return this.#ultimaEmissaoEm; }
  get esgotada() { return this.#proximo > this.#ultimo; }
  /** Está na hora de ter outra pronta. */
  get quaseNoFim() {
    const reserva = Math.min(RESERVA_MAXIMA, Math.ceil((this.#ultimo - this.#primeiro + 1) / 5));
    return this.#ultimo - this.#proximo + 1 < reserva;
  }

  /** O número completo que o próximo documento vai ter, sem o gastar: «FR FR6327S1N/42», sem zeros à esquerda. */
  get proximoNumero() { return `${this.#tipo} ${this.#codigo}/${this.#proximo}`; }

  /** Recusa a emissão se a série não serve para um documento deste tipo com esta data (aaaa-mm-dd). */
  exigirQueSirva(tipo, data) {
    const pedido = TipoDocumentoFiscal.de(tipo);
    if (pedido !== this.#tipo) throw regra(`A série ${this.#codigo} é de ${this.#tipo} e não serve para ${pedido}.`);
    if (Number(data.slice(0, 4)) !== this.#ano) throw regra(`A série ${this.#codigo} é de ${this.#ano} e não serve para um documento de ${data}.`);
    if (this.#estado.fechada) throw conflito(`A série ${this.#codigo} está fechada.`);
    if (this.esgotada) throw conflito(`A série ${this.#codigo} chegou ao último número autorizado pela AGT.`);
  }

  /**
   * O momento, no relógio do servidor, do número que vai sair. Pára se for anterior ao do último número da série: os
   * documentos seguintes ficariam com datas fora da ordem.
   * @param {Date} momento
   */
  acertarRelogio(momento) {
    if (this.#ultimaEmissaoEm && momento < this.#ultimaEmissaoEm) {
      throw conflito(`A hora do servidor está atrasada em relação ao último documento da série ${this.#codigo}. A emissão pára até ser acertada.`);
    }
    this.#ultimaEmissaoEm = momento;
  }

  /** Gasta e devolve o próximo número completo. */
  atribuirNumero(tipo, data) {
    this.exigirQueSirva(tipo, data);
    const numero = this.proximoNumero;
    this.#estado = this.#estado.usar();
    this.#proximo += 1;
    return numero;
  }

  fechar() { this.#estado = this.#estado.fechar(); return this.#estado; }
}
