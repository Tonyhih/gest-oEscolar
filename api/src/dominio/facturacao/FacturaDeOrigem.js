import { regra } from '../partilhado/erros.js';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DO_DUPLICADO = /^(?:FR\s+)?([A-Za-z0-9]{3,60})\/(\d{1,20})$/;

/**
 * Uma factura que já existia antes de entrar no PJschool, e que o documento emitido refere:
 *
 * - M: passada à mão, num bloco autorizado, durante uma avaria. Tem a série e o número do papel;
 * - D: emitida pelo PJschool e perdida ao repor uma cópia da base. Só existe no duplicado que ficou com o cliente.
 *
 * Value Object imutável.
 */
export class FacturaDeOrigem {
  #origem;
  #serie;
  #numero;
  #data;

  /** @param {{ origem: string, serie: string, numero: string, data: string }} dados data em aaaa-mm-dd */
  constructor({ origem, serie, numero, data }) {
    if (!['M', 'D'].includes(origem)) throw new TypeError(`Origem desconhecida: ${origem}`);
    if (!serie || serie.length > 60 || !/^\d{1,20}$/.test(numero ?? '')) throw regra('Indique a série e o número tal como estão no papel.');
    if (!DATA.test(data ?? '')) throw regra('Indique a data que está no papel.');
    this.#origem = origem;
    this.#serie = serie;
    this.#numero = numero;
    this.#data = data;
    Object.freeze(this);
  }

  /** Um papel: os zeros à esquerda do número não contam, para o mesmo papel não entrar duas vezes. */
  static doPapel({ serie, numero, data }) {
    return new FacturaDeOrigem({ origem: 'M', serie: serie.trim().replace(/\s+/g, ' '), numero: numero.trim().replace(/^0+(?=\d)/, ''), data });
  }

  /** Um duplicado, pelo número completo que tem impresso: «FR FRA1/43». */
  static doDuplicado({ numero, data }) {
    const partes = DO_DUPLICADO.exec(numero.trim());
    if (!partes) throw regra('Escreva o número da factura como está no duplicado, por exemplo «FR FRA1/43».');
    return new FacturaDeOrigem({ origem: 'D', serie: partes[1], numero: partes[2].replace(/^0+(?=\d)/, ''), data });
  }

  static daLinha(l) { return l.origem ? new FacturaDeOrigem({ origem: l.origem, serie: l.origem_serie, numero: l.origem_numero, data: l.origem_data }) : null; }

  paraLinha() { return { origem: this.#origem, origem_serie: this.#serie, origem_numero: this.#numero, origem_data: this.#data }; }

  get origem() { return this.#origem; }
  get serie() { return this.#serie; }
  get numero() { return this.#numero; }
  get data() { return this.#data; }
  get papel() { return this.#origem === 'M'; }
  /** O número completo de uma factura do PJschool; num papel não há. */
  get numeroCompleto() { return this.papel ? null : `FR ${this.#serie}/${this.#numero}`; }

  /** Como se diz numa mensagem e no papel. */
  toString() { return this.papel ? `factura em papel, série ${this.#serie} n.º ${this.#numero}` : `factura ${this.numeroCompleto}`; }
}
