// Um registo feito sem internet (pagamento, faltas, notas…), à espera de ser enviado ao servidor (F1.6).
// Guarda-se no IndexedDB com o mesmo formato de sempre (paraRegisto / doRegisto), por isso os registos que já
// estavam na fila antes desta versão continuam a ser lidos e enviados.
//
// Padrão Command (Fase 4, F4.4): cada tipo de registo é uma subclasse (offline/comandos.js) que sabe descrever-se e
// reagir a uma recusa do servidor. Importe ComandoOffline de '@/offline/comandos.js', que regista os tipos.

/** Cópia simples: os dados dos formulários são objectos reactivos do Vue, que o IndexedDB não guarda. */
const copia = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));

/** As falhas que não são uma recusa do registo: sem rede, já em envio, sessão expirada, limite, servidor em baixo. */
const voltarATentar = (erro) => erro.codigo === 'SEM_LIGACAO' || erro.codigo === 'EM_CURSO'
  || erro.estado === 401 || erro.estado === 429 || erro.estado >= 500;

export class ComandoOffline {
  /** Nome claro do registo (cada tipo tem o seu); sem tipo, depende do método. @type {string|null} */
  static DESCRICAO = null;

  /** Os tipos de registo, pela ordem em que se reconhecem pelo caminho: [expressão, classe]. */
  static #tipos = [];

  /** Regista um tipo de registo (offline/comandos.js). A ordem conta: o primeiro que reconhece o caminho ganha. */
  static registar(caminho, Classe) {
    if (!(Classe.prototype instanceof ComandoOffline)) throw new TypeError('Um tipo de registo da fila estende ComandoOffline.');
    ComandoOffline.#tipos.push([caminho, Classe]);
    return Classe;
  }

  /** A classe do registo, pelo caminho do pedido. */
  static tipoDe(caminho) {
    return ComandoOffline.#tipos.find(([re]) => re.test(caminho))?.[1] ?? ComandoOffline;
  }

  /** Nome claro do registo, para a lista «por enviar». */
  static descrever(metodo, caminho) {
    return ComandoOffline.tipoDe(caminho).DESCRICAO ?? (metodo === 'POST' ? 'Novo registo' : 'Alteração');
  }

  #id;
  #uid;
  #metodo;
  #caminho;
  #query;
  #corpo;
  #criadoEm;
  #estado;
  #erro;
  #codigo;

  constructor({ id, uid, metodo, caminho, query = null, corpo = null, criadoEm, estado = 'pendente', erro = null, codigo = null }) {
    if (!id) throw new TypeError('Um registo da fila precisa de uma chave de envio.');
    if (!uid) throw new TypeError('Um registo da fila pertence a uma conta.');
    if (!metodo || metodo === 'GET') throw new TypeError(`Só os registos (não as consultas) vão para a fila: ${metodo}`);
    if (typeof caminho !== 'string' || !caminho.startsWith('/')) throw new TypeError(`Caminho inválido: ${caminho}`);
    if (!['pendente', 'erro'].includes(estado)) throw new TypeError(`Estado desconhecido: ${estado}`);
    this.#id = id;
    this.#uid = uid;
    this.#metodo = metodo;
    this.#caminho = caminho;
    this.#query = copia(query);
    this.#corpo = copia(corpo);
    this.#criadoEm = criadoEm;
    this.#estado = estado;
    this.#erro = erro;
    this.#codigo = codigo;
    Object.freeze(this);
  }

  /** Um registo novo, por enviar, do tipo que o caminho indica. */
  static novo({ id, uid, metodo, caminho, query, corpo, criadoEm }) {
    const Tipo = ComandoOffline.tipoDe(caminho);
    return new Tipo({ id, uid, metodo, caminho, query, corpo, criadoEm });
  }

  /** Lê um registo do IndexedDB (também os gravados antes desta versão, sem `codigo`). */
  static doRegisto(r) {
    const Tipo = ComandoOffline.tipoDe(r.caminho);
    return new Tipo({
      id: r.id, uid: r.uid, metodo: r.metodo, caminho: r.caminho, query: r.query, corpo: r.corpo, criadoEm: r.criadoEm,
      estado: r.estado ?? 'pendente', erro: r.erro ?? null, codigo: r.codigo ?? null,
    });
  }

  /** O formato guardado no IndexedDB (o mesmo de antes, com o código do erro). */
  paraRegisto() {
    return {
      id: this.#id, uid: this.#uid, metodo: this.#metodo, caminho: this.#caminho, query: this.#query, corpo: this.#corpo,
      assinatura: this.assinatura, descricao: this.descricao, criadoEm: this.#criadoEm, estado: this.#estado,
      erro: this.#erro, codigo: this.#codigo,
    };
  }

  /** A chave de envio (Idempotency-Key): o servidor nunca grava o mesmo registo duas vezes. */
  get chave() { return this.#id; }
  get caminho() { return this.#caminho; }
  get descricao() { return /** @type {typeof ComandoOffline} */ (this.constructor).DESCRICAO ?? (this.#metodo === 'POST' ? 'Novo registo' : 'Alteração'); }
  /** Dois registos com a mesma assinatura são o mesmo pedido: não se repetem na fila. */
  get assinatura() { return JSON.stringify([this.#metodo, this.#caminho, this.#query ?? null, this.#corpo ?? null]); }
  get recusado() { return this.#estado === 'erro'; }
  get codigo() { return this.#codigo; }

  /** As opções do pedido para o enviar (sem voltar a pôr na fila se falhar). */
  opcoesDeEnvio() {
    return { metodo: this.#metodo, corpo: this.#corpo ?? undefined, query: this.#query ?? undefined, chaveEnvio: this.#id, fila: false };
  }

  /**
   * O que fazer quando o envio falha: 'mais_tarde' (pára a fila e tenta depois: sem rede, sessão expirada, servidor
   * em baixo...) ou 'recusar' (o servidor disse que não: fica marcado com o motivo, para a pessoa decidir, e a fila
   * continua). Um 409 vai para reagirAConflito, que cada tipo pode refinar.
   * @param {{ codigo?: string, estado?: number, message?: string }} erro
   * @returns {'mais_tarde'|'recusar'}
   */
  reagirA(erro) {
    if (voltarATentar(erro)) return 'mais_tarde';
    if (erro.estado === 409) return this.reagirAConflito(erro);
    return 'recusar';
  }

  /** Um conflito (409): por omissão, recusado com o motivo (por exemplo, a turma ficou cheia). @returns {'mais_tarde'|'recusar'} */
  reagirAConflito(_erro) { return 'recusar'; }

  /** A pessoa pode gravar por cima este registo recusado? A grelha de notas e as faltas, depois de um conflito de versão. */
  get podeGravarPorCima() { return false; }

  /**
   * Este registo torna `outro` (ainda por enviar) desnecessário? Por omissão não. As faltas de uma aula substituem as
   * da mesma aula gravadas antes sem rede (o servidor guarda a lista inteira): a anterior sai da fila, senão chegava
   * primeiro e a mais recente era recusada por conflito de versão com o que a própria pessoa enviou.
   */
  substitui(_outro) { return false; }

  get metodo() { return this.#metodo; }
  get query() { return this.#query; }

  /** O servidor recusou o registo: fica marcado com o motivo (e o código), para a pessoa decidir. */
  recusar(erro) {
    return this.#com({ estado: 'erro', erro: erro.message, codigo: erro.codigo ?? null });
  }

  /** Volta a ficar por enviar (depois de a pessoa corrigir o que faltava, por exemplo). */
  porEnviar() {
    return this.#com({ estado: 'pendente', erro: null, codigo: null });
  }

  /** Para gravar por cima depois de um conflito de versão (F0.10): o mesmo registo, sem a versão. */
  semVersao() {
    const { versao: _v, ...query } = this.#query ?? {};
    return this.#com({ query, codigo: null });
  }

  /** Uma cópia do registo com outros dados, do mesmo tipo. */
  #com(mudancas) {
    const Tipo = /** @type {typeof ComandoOffline} */ (this.constructor);
    return new Tipo({ ...this.#dados(), ...mudancas });
  }

  #dados() {
    return {
      id: this.#id, uid: this.#uid, metodo: this.#metodo, caminho: this.#caminho, query: this.#query, corpo: this.#corpo,
      criadoEm: this.#criadoEm, estado: this.#estado, erro: this.#erro, codigo: this.#codigo,
    };
  }
}
