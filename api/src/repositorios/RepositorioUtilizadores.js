import { RepositorioBase } from './RepositorioBase.js';
import { inserir, paginar } from '../util/sql.js';

/**
 * O SQL da equipa da escola (Fase 3, RF07–RF09): contas da equipa, palavras-passe geridas, importação e a
 * lista de acessos. Responsabilidade única: só ler e gravar; as regras estão no domínio (Equipa).
 */
export class ConsultasUtilizadores {
  #q;
  #cliente;

  /**
   * @param {(sql: string, parametros?: any[]) => Promise<any[]>} q
   * @param {any} [cliente]  o cliente da transacção (para a auditoria)
   */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /** Sobre uma ligação ou um cliente de transacção já aberto. */
  static de(bd) { return new ConsultasUtilizadores(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  /** A equipa da escola, com o nome de utilizador gerado (4 números). */
  equipa(escolaId, { perfil, pagina, limite }) {
    const p = [escolaId];
    let filtro = '';
    if (perfil) { p.push(perfil); filtro = 'AND perfil = $2'; }
    return paginar(this.#executor, `SELECT id, nome, email, telefone, perfil, estado, nome_utilizador, senha_gerida, trocar_palavra_passe FROM utilizadores
                                    WHERE escola_id = $1 ${filtro} ORDER BY nome`, p, { pagina, limite });
  }

  inserirUtilizador(linha) { return inserir(this.#executor, 'utilizadores', linha); }
  inserirProfessor(linha) { return inserir(this.#executor, 'professores', linha); }

  async numerosDeAgente(escolaId) {
    return (await this.#q('SELECT lower(numero_agente) AS a FROM professores WHERE escola_id = $1 AND numero_agente IS NOT NULL', [escolaId]))
      .map((r) => r.a);
  }

  /** Dos emails dados (em minúsculas), os que já têm conta. */
  /** Que destes telemóveis já estão numa conta da equipa, em qualquer escola (fora a conta `excepto`). */
  async telefonesOcupados(telefones, excepto = null) {
    if (!telefones.length) return [];
    return (await this.#q('SELECT t FROM telefones_da_equipa_ocupados($1, $2) AS t', [telefones, excepto])).map((r) => r.t);
  }

  async emailsComConta(emails) {
    if (!emails.length) return [];
    return (await this.#q('SELECT lower(email) AS e FROM utilizadores WHERE lower(email) = ANY($1)', [emails])).map((r) => r.e);
  }

  utilizador(id, escolaId) { return this.#um('SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2', [id, escolaId]); }

  async outroDirectorActivo(escolaId, id) {
    return (await this.#q(`SELECT 1 FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' AND estado = 'activo' AND id <> $2`,
      [escolaId, id])).length > 0;
  }

  actualizarNomeEstado(id, escolaId, { nome, estado }) {
    return this.#um(`UPDATE utilizadores SET nome = coalesce($3, nome), estado = coalesce($4, estado)
                     WHERE id = $1 AND escola_id = $2 RETURNING *`, [id, escolaId, nome ?? null, estado ?? null]);
  }

  /** O telemóvel com que a pessoa da equipa entra (null tira-o). */
  actualizarTelefone(id, escolaId, telefone) {
    return this.#um('UPDATE utilizadores SET telefone = $3 WHERE id = $1 AND escola_id = $2 RETURNING *', [id, escolaId, telefone]);
  }

  /** Palavra-passe gerida nova para uma conta da equipa (não do portal). */
  reporPalavraPasse(id, escolaId, campos) {
    return this.#um(`UPDATE utilizadores SET palavra_passe_hash = $3, trocar_palavra_passe = $4, senha_gerida = $5
                     WHERE id = $1 AND escola_id = $2 AND perfil NOT IN ('aluno', 'encarregado') RETURNING id, nome_utilizador`,
    [id, escolaId, campos.palavra_passe_hash, campos.trocar_palavra_passe, campos.senha_gerida]);
  }

  /** A equipa da escola do director (sem ele), pela ordem das funções. */
  equipaParaAcessos(escolaId, directorId) {
    return this.#q(`
      SELECT nome, email, telefone, perfil, estado, nome_utilizador, senha_gerida, trocar_palavra_passe FROM utilizadores
      WHERE escola_id = $1 AND perfil NOT IN ('aluno', 'encarregado') AND id <> $2
      ORDER BY array_position(ARRAY['subdirector_pedagogico', 'subdirector_administrativo', 'coordenador', 'secretaria', 'professor'], perfil::text), nome`,
    [escolaId, directorId]);
  }
}

/**
 * Repositório da equipa (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioUtilizadores extends RepositorioBase {
  #consultas = new ConsultasUtilizadores((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasUtilizadores) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasUtilizadores(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
