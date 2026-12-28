const SERVICOS = ['registarFactura', 'obterEstado', 'solicitarSerie', 'listarSeries', 'listarFacturas'];
const json = (estado, dados) => ({ estado, corpo: JSON.stringify(dados) });
const AINDA_NAO = {
  em_curso: (p) => json(200, { statusResult: { requestID: p.requestID, resultCode: 8, taxRegistrationNumber: p.taxRegistrationNumber, documentStatusList: [], requestErrorList: [] } }),
  prematura: (p) => json(200, { statusResult: { requestID: p.requestID, resultCode: 7, taxRegistrationNumber: p.taxRegistrationNumber, documentStatusList: [], requestErrorList: [] } }),
  E96: () => json(422, { errorEntry: { errorCode: 'E96', errorDescription: 'Erro na chamada, solicitação ainda em processamento' } }),
  E97: () => json(422, { errorEntry: { errorCode: 'E97', errorDescription: 'Erro na chamada, solicitação prematura' } }),
};

/**
 * O que se manda o simulador fazer, em vez do normal: rejeitar com um código, demorar, cair antes ou depois de receber,
 * receber duas vezes, pedir para esperar. Cada ordem gasta-se quando se cumpre; sem ordens, ele confere e responde como a AGT.
 *
 *   agt.ordens.rejeitar('E11').demorar(3).cairDepois('registarFactura');
 */
export class OrdensDeEnsaio {
  /** @type {Record<string, Function[]>} */
  #seguintes = Object.fromEntries(SERVICOS.map((s) => [s, []]));
  /** @type {{ documento: string|null, estado: 'I'|'P', erro: { codigo: string, descricao: string } }[]} */
  #decisoes = [];
  /** @type {{ consultas: number, como: string }[]} */
  #demoras = [];
  #cancelar = 0;
  #emBaixo = false;

  // ------------------------------------------------------------------ O que se manda

  /** O próximo documento, ou o que tiver este número, é rejeitado. @param {string} codigo @param {{ documento?: string|null, descricao?: string }} [opcoes] */
  rejeitar(codigo, { documento = null, descricao = 'Rejeitada por ordem do ensaio.' } = {}) { return this.#decidir('I', codigo, documento, descricao); }

  /** O mesmo, mas fica válido com uma penalização. @param {string} codigo @param {{ documento?: string|null, descricao?: string }} [opcoes] */
  penalizar(codigo, { documento = null, descricao = 'Penalizada por ordem do ensaio.' } = {}) { return this.#decidir('P', codigo, documento, descricao); }

  /** O próximo pedido é recusado inteiro, na hora. @param {string} codigo @param {{ documento?: string|null, descricao?: string }} [opcoes] documento: o que se aponta */
  recusar(codigo, { documento = null, descricao = 'Recusado por ordem do ensaio.' } = {}) {
    return this.seguinte('registarFactura', () => json(400, { requestID: '', errorList: [{ idError: codigo, descriptionError: descricao, ...(documento ? { documentNo: documento } : {}) }] }));
  }

  /** O próximo pedido aceite só tem resultado depois de se perguntar tantas vezes. @param {number} consultas @param {{ como?: keyof typeof AINDA_NAO }} [opcoes] */
  demorar(consultas, { como = 'em_curso' } = {}) {
    if (!AINDA_NAO[como]) throw new TypeError(`O simulador não sabe demorar assim: ${como}`);
    this.#demoras.push({ consultas, como });
    return this;
  }

  /** O próximo pedido aceite é cancelado: a AGT não fica com nenhum dos documentos. */
  cancelar() { this.#cancelar += 1; return this; }

  /** A AGT está em baixo: nenhum pedido chega, seja de que serviço for, até ao fn devolvido se chamar. @returns {() => void} */
  cairTudo() {
    this.#emBaixo = true;
    return () => { this.#emBaixo = false; };
  }

  /** O próximo pedido de uma série, ou de uma lista, é recusado. @param {string} servico @param {string} codigo */
  negar(servico, codigo, { descricao = 'Recusado por ordem do ensaio.' } = {}) {
    return this.seguinte(servico, () => json(400, { errorList: [{ idError: codigo, descriptionError: descricao }] }));
  }

  /** A rede cai à ida: a AGT não chega a receber. */
  cairAntes(servico, vezes = 1) { return this.#repetir(servico, vezes, () => { throw new Error('A rede caiu à ida.'); }); }
  /** A rede cai à volta: a AGT recebeu e respondeu, e a resposta perdeu-se. */
  cairDepois(servico, vezes = 1) { return this.#repetir(servico, vezes, (tratar) => { tratar(); throw new Error('A rede caiu à volta.'); }); }
  /** A AGT recebe e nunca responde. */
  calar(servico, vezes = 1) { return this.#repetir(servico, vezes, (tratar) => { tratar(); return new Promise(() => {}); }); }
  /** Algo pelo caminho repete o pedido: a AGT recebe-o duas vezes, e só chega a segunda resposta. */
  repetir(servico, vezes = 1) { return this.#repetir(servico, vezes, (tratar) => { tratar(); return tratar(); }); }
  /** A AGT pede para esperar: pedidos a mais. */
  esperar(servico, vezes = 1) {
    return this.#repetir(servico, vezes, () => json(429, { errorEntry: { errorCode: 'E98', errorDescription: 'Erro na chamada, demasiadas solicitações repetidas' } }));
  }

  /**
   * O que acontece no próximo pedido a um serviço, para o que as outras ordens não dizem.
   * @param {string} servico
   * @param {(tratar: () => { estado: number, corpo: string }, pedido: any) => any} fn tratar faz o normal
   */
  seguinte(servico, fn) {
    if (!SERVICOS.includes(servico)) throw new TypeError(`Serviço desconhecido: ${servico}`);
    this.#seguintes[servico].push(fn);
    return this;
  }

  // ------------------------------------------------------------------ O que o simulador cumpre

  /** @returns {Function|undefined} */
  proximo(servico) { return this.#emBaixo ? () => { throw new Error('A AGT está em baixo.'); } : this.#seguintes[servico].shift(); }

  /** O que se mandou decidir sobre um documento, ou null. A ordem com o número dele passa à frente. */
  decisao(numero) {
    let i = this.#decisoes.findIndex((o) => o.documento === numero);
    if (i < 0) i = this.#decisoes.findIndex((o) => o.documento === null);
    return i < 0 ? null : this.#decisoes.splice(i, 1)[0];
  }

  /** Quanto demora o pedido que se acabou de aceitar. */
  demora() { return this.#demoras.shift() ?? { consultas: 0, como: 'em_curso' }; }

  /** Se o pedido que se acabou de aceitar é para cancelar. */
  cancela() {
    if (!this.#cancelar) return false;
    this.#cancelar -= 1;
    return true;
  }

  /** A resposta de quem ainda não tem resultado. */
  static aindaNao(como, pedido) { return AINDA_NAO[como](pedido); }

  #decidir(estado, codigo, documento, descricao) {
    this.#decisoes.push({ documento, estado, erro: { codigo, descricao } });
    return this;
  }

  #repetir(servico, vezes, fn) {
    for (let i = 0; i < vezes; i++) this.seguinte(servico, fn);
    return this;
  }
}
