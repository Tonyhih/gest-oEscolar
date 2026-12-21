// Um registo feito sem internet (pagamento, faltas, notas…), à espera de ser enviado ao servidor (F1.6).
// Guarda-se no IndexedDB com o mesmo formato de sempre (paraRegisto / doRegisto), por isso os registos que já
// estavam na fila antes desta versão continuam a ser lidos e enviados.

const REGRAS_DESCRICAO = [
  [/\/pagamentos\/[^/]+\/anular$/, 'Anulação de um pagamento'],
  [/\/pagamentos$/, 'Pagamento'],
  [/^\/matriculas\/importacao$/, 'Importação de uma lista de alunos'],
  [/^\/matriculas\/novas$/, 'Matrícula de um aluno novo'],
  [/^\/matriculas/, 'Matrícula'],
  [/\/faltas/, 'Faltas'],
  [/\/exame$/, 'Notas de exame'],
  [/\/notas/, 'Notas'],
  [/\/descritiva/, 'Avaliação descritiva'],
  [/^\/alunos\/[^/]+\/encarregados$/, 'Encarregados de um aluno'],
  [/^\/alunos$/, 'Novo aluno'],
  [/^\/alunos/, 'Ficha de um aluno'],
  [/^\/encarregados/, 'Encarregado'],
  [/pedidos-documentos|documentos/, 'Pedido de documento'],
  [/^\/financas/, 'Finanças'],
  [/^\/turmas/, 'Turma'],
  [/^\/professores/, 'Professor'],
  [/^\/utilizadores/, 'Utilizador'],
];

/** Cópia simples: os dados dos formulários são objectos reactivos do Vue, que o IndexedDB não guarda. */
const copia = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));

export class ComandoOffline {
  /** Nome claro do registo, para a lista «por enviar». */
  static descrever(metodo, caminho) {
    const r = REGRAS_DESCRICAO.find(([re]) => re.test(caminho));
    return r ? r[1] : metodo === 'POST' ? 'Novo registo' : 'Alteração';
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

  /** Um registo novo, por enviar. */
  static novo({ id, uid, metodo, caminho, query, corpo, criadoEm }) {
    return new ComandoOffline({ id, uid, metodo, caminho, query, corpo, criadoEm });
  }

  /** Lê um registo do IndexedDB (também os gravados antes desta versão, sem `codigo`). */
  static doRegisto(r) {
    return new ComandoOffline({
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
  get descricao() { return ComandoOffline.descrever(this.#metodo, this.#caminho); }
  /** Dois registos com a mesma assinatura são o mesmo pedido: não se repetem na fila. */
  get assinatura() { return JSON.stringify([this.#metodo, this.#caminho, this.#query ?? null, this.#corpo ?? null]); }
  get recusado() { return this.#estado === 'erro'; }
  get codigo() { return this.#codigo; }

  /** As opções do pedido para o enviar (sem voltar a pôr na fila se falhar). */
  opcoesDeEnvio() {
    return { metodo: this.#metodo, corpo: this.#corpo ?? undefined, query: this.#query ?? undefined, chaveEnvio: this.#id, fila: false };
  }

  /** O servidor recusou o registo: fica marcado com o motivo (e o código), para a pessoa decidir. */
  recusar(erro) {
    return new ComandoOffline({ ...this.#dados(), estado: 'erro', erro: erro.message, codigo: erro.codigo ?? null });
  }

  /** Volta a ficar por enviar (depois de a pessoa corrigir o que faltava, por exemplo). */
  porEnviar() {
    return new ComandoOffline({ ...this.#dados(), estado: 'pendente', erro: null, codigo: null });
  }

  /** Para gravar por cima depois de um conflito de versão (F0.10): o mesmo registo, sem a versão. */
  semVersao() {
    const { versao: _v, ...query } = this.#query ?? {};
    return new ComandoOffline({ ...this.#dados(), query, codigo: null });
  }

  #dados() {
    return {
      id: this.#id, uid: this.#uid, metodo: this.#metodo, caminho: this.#caminho, query: this.#query, corpo: this.#corpo,
      criadoEm: this.#criadoEm, estado: this.#estado, erro: this.#erro, codigo: this.#codigo,
    };
  }
}
