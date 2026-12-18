import { regra } from '../../middleware/erros.js';

const AC = new Set(['ac1', 'ac2', 'ac3', 'ac4', 'ac5']);
const DIRECTOS = new Set(['mac', 'npp', 'npt']);

/**
 * Correcção de uma nota (normalmente já publicada, RF31), com justificação obrigatória. Decide que tipo
 * de correcção é e recusa as que contrariam as regras da nota.
 */
export class CorrecaoNota {
  #campo;
  #valor;
  #justificacao;

  constructor({ campo, valor, justificacao }) {
    if (campo !== 'exame' && !AC.has(campo) && !DIRECTOS.has(campo)) throw new TypeError(`Campo de nota desconhecido: ${campo}`);
    this.#campo = campo;
    this.#valor = valor;
    this.#justificacao = justificacao;
    Object.freeze(this);
  }

  get campo() { return this.#campo; }
  get valor() { return this.#valor; }
  get justificacao() { return this.#justificacao; }

  /** 'exame', 'ac' (recalcula o MAC com os pesos da classe) ou 'directa' (mac, npp, npt). */
  get tipo() { return this.#campo === 'exame' ? 'exame' : AC.has(this.#campo) ? 'ac' : 'directa'; }

  /**
   * @param {{ ac1: any, ac2: any, ac3: any, ac4: any, ac5: any, so_mac: boolean }} nota  a nota guardada
   * @param {import('./regimes.js').RegimeAvaliacao} regime
   * @param {import('./EscalaNotas.js').EscalaNotas} escala
   */
  validar(nota, regime, escala) {
    escala.validar([{ valor: this.#valor }], ['valor']);
    if (this.tipo === 'exame' && !regime.classeDeExame) throw regra('Esta classe não tem exame.');
    if (this.#campo === 'mac' && [nota.ac1, nota.ac2, nota.ac3, nota.ac4, nota.ac5].some((x) => x !== null)) {
      throw regra('O MAC desta nota é calculado das avaliações contínuas: corrija a avaliação contínua (AV1 a AV5).');
    }
    if ((this.#campo === 'npp' || this.#campo === 'npt') && nota.so_mac) {
      throw regra('No 3.º trimestre das classes de exame só há MAC: a MT é o próprio MAC.');
    }
  }
}
