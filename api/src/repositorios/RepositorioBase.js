import { ContextoEscola } from '../infra/contexto-escola.js';
import { LigacaoBase } from '../infra/ligacao.js';

/**
 * Base de todos os repositórios (docs/08-arquitectura-alvo.md, D2): não há repositório sem ContextoEscola,
 * e a ligação usada tem de estar nesse mesmo contexto. É a barreira no código; a RLS é a barreira na base
 * de dados. Os módulos migrados para MVC (fase 2 em diante) estendem esta classe:
 *
 *   class RepositorioTurmas extends RepositorioBase {
 *     listar() { return this.todos('SELECT * FROM turmas WHERE escola_id = $1 ORDER BY nome', [this.escolaId]); }
 *   }
 *   new RepositorioTurmas(req.bd, req.contexto).listar();
 */
export class RepositorioBase {
  #ligacao;
  #contexto;

  constructor(ligacao, contexto) {
    if (!(contexto instanceof ContextoEscola)) throw new TypeError('Um repositório precisa de um ContextoEscola.');
    if (contexto.tipo === 'nenhum') throw new TypeError('Um repositório precisa de uma escola (ou do contexto da plataforma).');
    if (!(ligacao instanceof LigacaoBase)) throw new TypeError('Um repositório precisa da ligação do pedido.');
    this.#ligacao = ligacao;
    this.#contexto = contexto;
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

  /** Corre fn(cliente) numa transacção, no contexto do repositório. */
  transaccao(fn) {
    this.#confirmar();
    return this.#ligacao.transaccao(fn);
  }
}
