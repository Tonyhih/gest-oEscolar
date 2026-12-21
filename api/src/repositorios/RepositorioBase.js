import { ContextoEscola } from '../infra/contexto-escola.js';
import { LigacaoBase } from '../infra/ligacao.js';
import { EventosDaOperacao, PublicadorEventos } from '../dominio/partilhado/eventos.js';

/**
 * Base de todos os repositórios (docs/08-arquitectura-alvo.md, D2): não há repositório sem ContextoEscola,
 * e a ligação usada tem de estar nesse mesmo contexto. É a barreira no código; a RLS é a barreira na base
 * de dados. Os módulos migrados para MVC (fase 2 em diante) estendem esta classe:
 *
 *   class RepositorioTurmas extends RepositorioBase {
 *     listar() { return this.todos('SELECT * FROM turmas WHERE escola_id = $1 ORDER BY nome', [this.escolaId]); }
 *   }
 *   new RepositorioTurmas(req.bd, req.contexto).listar();
 *
 * Unidade de trabalho e eventos (Fase 4, F4.1): `transaccao(fn)` dá a fn o cliente da transacção e a lista dos
 * eventos da operação. Os eventos registados publicam-se no fim, dentro da mesma transacção e antes do COMMIT, no
 * publicador recebido no construtor (a raiz de composição do módulo passa-o):
 *
 *   new RepositorioNotas(ligacao, ligacao.contexto, { publicador });
 *   repo.transaccao(async (cliente, eventos) => { ...; eventos.registar(new TrimestrePublicado(u, { turmaId, trimestre })); });
 */
export class RepositorioBase {
  #ligacao;
  #contexto;
  #publicador;

  /**
   * @param {LigacaoBase} ligacao
   * @param {ContextoEscola} contexto
   * @param {{ publicador?: PublicadorEventos | null }} [opcoes]
   */
  constructor(ligacao, contexto, { publicador = null } = {}) {
    if (!(contexto instanceof ContextoEscola)) throw new TypeError('Um repositório precisa de um ContextoEscola.');
    if (contexto.tipo === 'nenhum') throw new TypeError('Um repositório precisa de uma escola (ou do contexto da plataforma).');
    if (!(ligacao instanceof LigacaoBase)) throw new TypeError('Um repositório precisa da ligação do pedido.');
    if (publicador !== null && !(publicador instanceof PublicadorEventos)) throw new TypeError('O publicador tem de ser um PublicadorEventos.');
    this.#ligacao = ligacao;
    this.#contexto = contexto;
    this.#publicador = publicador;
  }

  get contexto() { return this.#contexto; }
  /** A escola do repositório (null no contexto da plataforma). */
  get escolaId() { return this.#contexto.escolaId; }

  #confirmar() {
    if (!this.#contexto.igual(this.#ligacao.contexto)) {
      throw new Error(`A ligação está noutro contexto (${this.#ligacao.contexto}) e não no do repositório (${this.#contexto}).`);
    }
  }

  /**
   * @param {string} sql
   * @param {any[]} [parametros]
   * @param {string} [nome]  com nome, a instrução fica preparada na ligação (para as consultas mais frequentes)
   */
  async todos(sql, parametros, nome) {
    this.#confirmar();
    return (await this.#ligacao.query(sql, parametros, nome)).rows;
  }

  async um(sql, parametros, nome) {
    return (await this.todos(sql, parametros, nome))[0] ?? null;
  }

  /** O publicador dos eventos do repositório (null se o módulo ainda não usa eventos). */
  get publicador() { return this.#publicador; }

  /**
   * Corre fn(cliente, eventos) numa transacção, no contexto do repositório (a unidade de trabalho). Se fn correr
   * bem, os eventos registados publicam-se ainda dentro da transacção, com { cliente }; se fn ou um observador
   * falhar, nada fica gravado.
   * @template T
   * @param {(cliente: any, eventos: EventosDaOperacao) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  transaccao(fn) {
    this.#confirmar();
    const publicador = this.#publicador;
    return this.#ligacao.transaccao(async (cliente) => {
      const eventos = new EventosDaOperacao();
      const resultado = await fn(cliente, eventos);
      await eventos.publicar(publicador, { cliente });
      return resultado;
    });
  }

  /**
   * Publica eventos de uma operação que não grava mais nada (por exemplo, a exportação de uma pauta, que só fica na
   * auditoria): numa transacção própria, para os observadores correrem como nas outras operações.
   * @param {...import('../dominio/partilhado/eventos.js').EventoDominio} eventos
   */
  async publicar(...eventos) {
    await this.transaccao(async (_cliente, lista) => { for (const e of eventos) lista.registar(e); });
  }
}
