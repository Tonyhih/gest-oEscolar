const MOTIVOS = {
  chave: { nome: 'a chave da escola não serve', resolve: 'escola' },
  adesao: { nome: 'a AGT não reconhece a escola', resolve: 'escola' },
  programa: { nome: 'a AGT não reconhece o PJschool', resolve: 'equipa', todasAsEscolas: true },
  serie: { nome: 'a série não serve', resolve: 'equipa', soASerie: true },
  tecnico: { nome: 'a AGT recusou o pedido', resolve: 'equipa' },
};

/**
 * Porque é que os envios de uma escola param até alguém agir. Repetir não adiantava, e cada tentativa podia gastar o número
 * de uma factura. Value Object imutável; obtém-se por MotivoDeParagem.de(valor).
 */
export class MotivoDeParagem {
  /** @type {Map<string, MotivoDeParagem>} */
  static #todos = new Map();
  static {
    for (const valor of Object.keys(MOTIVOS)) MotivoDeParagem.#todos.set(valor, new MotivoDeParagem(valor));
  }

  /** @param {string} valor */
  static de(valor) {
    const m = MotivoDeParagem.#todos.get(valor);
    if (!m) throw new TypeError(`Motivo de paragem desconhecido: ${valor}`);
    return m;
  }
  static get valores() { return [...MotivoDeParagem.#todos.keys()]; }

  #valor;
  /** @param {string} valor */
  constructor(valor) {
    this.#valor = valor;
    Object.freeze(this);
  }

  get valor() { return this.#valor; }
  /** @returns {string} como se diz num registo */
  get nome() { return MOTIVOS[this.#valor].nome; }
  /** @returns {'escola'|'equipa'} quem o pode resolver */
  get resolve() { return MOTIVOS[this.#valor].resolve; }
  /** Pára só os documentos de uma série; os das outras seguem. */
  get soASerie() { return MOTIVOS[this.#valor].soASerie === true; }
  /** O problema é do programa: nenhuma escola consegue enviar. */
  get todasAsEscolas() { return MOTIVOS[this.#valor].todasAsEscolas === true; }
}
