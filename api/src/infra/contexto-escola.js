// Isolamento entre escolas (docs/08-arquitectura-alvo.md, D1): cada pedido diz de que escola é.
// A base de dados aplica-o com Row-Level Security (migração 025): o papel da API (pjschool_app) só vê as
// linhas cuja escola_id é igual a app.escola_id. O papel da plataforma vê todas as escolas e só é usado
// pelo administrador da plataforma e pelas entradas públicas (que procuram a conta antes de saber a escola).

export { PAPEL_PLATAFORMA } from '../bd/permissoes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CRIAR = Symbol('criar');

/** De que escola é o pedido. Imutável; só se cria com os métodos estáticos. */
export class ContextoEscola {
  #tipo;
  #escolaId;

  constructor(chave, tipo, escolaId = null) {
    if (chave !== CRIAR) throw new TypeError('Use ContextoEscola.daEscola(), .plataforma(), .sistema() ou .nenhum().');
    this.#tipo = tipo;
    this.#escolaId = escolaId;
    Object.freeze(this);
  }

  /** Um utilizador de uma escola: só vê e altera as linhas dessa escola. */
  static daEscola(escolaId) {
    if (typeof escolaId !== 'string' || !UUID.test(escolaId)) throw new TypeError('Escola inválida para o contexto.');
    return new ContextoEscola(CRIAR, 'escola', escolaId.toLowerCase());
  }

  /** O administrador da plataforma: todas as escolas. */
  static plataforma() { return new ContextoEscola(CRIAR, 'plataforma'); }

  /** Autenticação e entradas públicas: procuram a conta (de qualquer escola) antes de saber de que escola é. */
  static sistema() { return new ContextoEscola(CRIAR, 'sistema'); }

  /** Por omissão: não vê nenhuma linha de nenhuma escola. */
  static nenhum() { return new ContextoEscola(CRIAR, 'nenhum'); }

  /** O contexto de quem fez o pedido. */
  static doUtilizador(u) {
    if (u.perfil === 'admin_plataforma') return ContextoEscola.plataforma();
    return ContextoEscola.daEscola(u.escolaId);
  }

  get tipo() { return this.#tipo; }
  get escolaId() { return this.#escolaId; }
  /** true no administrador da plataforma e no sistema (usam o papel pjschool_plataforma). */
  get todasAsEscolas() { return this.#tipo === 'plataforma' || this.#tipo === 'sistema'; }

  /** Valor de app.escola_id ('' quando não há escola). O UUID foi validado, por isso pode ir no SQL. */
  get valorEscola() { return this.#escolaId ?? ''; }

  igual(outro) { return outro instanceof ContextoEscola && outro.#tipo === this.#tipo && outro.#escolaId === this.#escolaId; }

  toString() { return this.#escolaId ? `escola ${this.#escolaId}` : this.#tipo; }
}
