import { conflito, regra } from '../partilhado/erros.js';
import { EstadoSerie } from './EstadoSerie.js';
import { TipoDocumentoFiscal } from './TipoDocumentoFiscal.js';

const CODIGO = /^[A-Za-z0-9]{3,60}$/;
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
  #codigo;
  #primeiro;
  #ultimo;
  #proximo;
  #estado;

  /**
   * @param {{ tipo: string|TipoDocumentoFiscal, ano: number, estabelecimentoId: string, contingencia?: boolean, codigo: string,
   *   primeiro?: number, ultimo: number, proximo?: number, estado?: string }} dados
   */
  constructor({ tipo, ano, estabelecimentoId, contingencia = false, codigo, primeiro = 1, ultimo, proximo = primeiro, estado = 'A' }) {
    if (!Number.isInteger(ano) || ano < 2025) throw new TypeError(`Ano da série inválido: ${ano}`);
    if (!CODIGO.test(codigo ?? '')) throw new TypeError(`Código de série inválido: ${codigo}`);
    if (![primeiro, ultimo, proximo].every(inteiroPositivo) || primeiro > ultimo || proximo < primeiro || proximo > ultimo + 1) {
      throw new TypeError(`Números da série inválidos: ${primeiro} a ${ultimo}, próximo ${proximo}`);
    }
    this.#tipo = TipoDocumentoFiscal.de(tipo);
    this.#ano = ano;
    this.#estabelecimentoId = estabelecimentoId;
    this.#contingencia = contingencia;
    this.#codigo = codigo;
    this.#primeiro = primeiro;
    this.#ultimo = ultimo;
    this.#proximo = proximo;
    this.#estado = EstadoSerie.de(estado);
  }

  get tipo() { return this.#tipo; }
  get ano() { return this.#ano; }
  get estabelecimentoId() { return this.#estabelecimentoId; }
  get contingencia() { return this.#contingencia; }
  get codigo() { return this.#codigo; }
  get primeiro() { return this.#primeiro; }
  get ultimo() { return this.#ultimo; }
  get proximo() { return this.#proximo; }
  get estado() { return this.#estado; }
  get esgotada() { return this.#proximo > this.#ultimo; }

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
