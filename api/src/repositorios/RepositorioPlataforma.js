import { RepositorioBase } from './RepositorioBase.js';
import { colunas, inserir, paginar } from '../util/sql.js';

/**
 * O SQL do administrador da plataforma (Fase 3): escolas (RF01–RF04), director e equipa, mudar de director
 * e redefinir a palavra-passe do director com o pedido assinado. Corre no contexto da plataforma (todas as
 * escolas), por isso a escola vai sempre como parâmetro. Responsabilidade única: só ler e gravar.
 */
export class ConsultasPlataforma {
  #q;
  #cliente;

  /**
   * @param {(sql: string, parametros?: any[]) => Promise<any[]>} q
   * @param {any} [cliente]  o cliente da transacção (auditoria e tentativas de entrada)
   */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** Para util/sql (inserir, paginar), que pedem um executor com query(). */
  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  // ---------------------------------------------------------------------- Escolas

  /** Escolas com totais agregados (sem dados pessoais). */
  escolas({ pagina, limite }) {
    return paginar(this.#executor, `
      SELECT e.id, e.codigo, e.nome, e.provincia, e.municipio, e.natureza, e.ciclos, e.estado, e.facturacao_electronica,
             EXISTS (SELECT 1 FROM escola_logotipos l WHERE l.escola_id = e.id) AS tem_logotipo,
             (SELECT count(*)::int FROM alunos a WHERE a.escola_id = e.id AND a.estado = 'activo') AS total_alunos,
             (SELECT count(*)::int FROM turmas t JOIN anos_lectivos al ON al.id = t.ano_lectivo_id
               WHERE t.escola_id = e.id AND al.activo) AS total_turmas,
             (SELECT u.nome FROM utilizadores u WHERE u.escola_id = e.id AND u.perfil = 'director' AND u.estado = 'activo'
               ORDER BY u.criado_em LIMIT 1) AS director_nome
      FROM escolas e ORDER BY e.nome`, [], { pagina, limite });
  }

  inserirEscola(dados) { return inserir(this.#executor, 'escolas', colunas(dados)); }

  /**
   * O número seguinte das escolas de uma província (sigla), já reservado: o contador fica bloqueado até ao fim
   * da transacção, por isso duas escolas criadas ao mesmo tempo nunca recebem o mesmo número. Nunca fica
   * abaixo de um código já gravado com a mesma sigla (por exemplo, escrito à mão antes do código automático).
   */
  async proximoNumeroEscola(sigla) {
    const maiorGravado = `(SELECT coalesce(max(substring(codigo FROM '-([0-9]{1,6})$')::int), 0) FROM escolas
                           WHERE codigo ~ ('^' || $1 || '-[0-9]{1,6}$'))`;
    const r = await this.#um(`
      INSERT INTO codigos_escola_provincia AS c (sigla, ultimo) VALUES ($1, ${maiorGravado} + 1)
      ON CONFLICT (sigla) DO UPDATE SET ultimo = greatest(c.ultimo, ${maiorGravado}) + 1, actualizado_em = now()
      RETURNING ultimo`, [sigla]);
    return Number(r.ultimo);
  }
  escola(id, { bloquear = false } = {}) { return this.#um(`SELECT id, nome FROM escolas WHERE id = $1${bloquear ? ' FOR UPDATE' : ''}`, [id]); }
  mudarEstadoEscola(id, estado) { return this.#um('UPDATE escolas SET estado = $2 WHERE id = $1 RETURNING *', [id, estado]); }
  nomeDaEscola(id) { return this.#um('SELECT nome FROM escolas WHERE id = $1', [id]); }
  mudarNome(id, nome) { return this.#um('UPDATE escolas SET nome = $2 WHERE id = $1 RETURNING *', [id, nome]); }

  localDaEscola(id) { return this.#um('SELECT provincia, municipio FROM escolas WHERE id = $1', [id]); }
  mudarLocal(id, { provincia, municipio }) {
    return this.#um('UPDATE escolas SET provincia = $2, municipio = $3 WHERE id = $1 RETURNING *', [id, provincia, municipio]);
  }

  /** O interruptor da facturação electrónica da escola (null se a escola não existir). */
  facturacaoDaEscola(id) { return this.#um('SELECT facturacao_electronica AS ligada FROM escolas WHERE id = $1 FOR UPDATE', [id]); }
  ligarFacturacao(id, ligada) { return this.#q('UPDATE escolas SET facturacao_electronica = $2 WHERE id = $1', [id, ligada]); }

  // ---------------------------------------------------------------------- Director e equipa

  /** Os directores activos da escola, do mais antigo para o mais recente. */
  directoresActivos(escolaId) {
    return this.#q(`SELECT * FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' AND estado = 'activo' ORDER BY criado_em`, [escolaId]);
  }

  inserirUtilizador(linha) { return inserir(this.#executor, 'utilizadores', linha); }

  /** Que destes telemóveis já estão numa conta da equipa, em qualquer escola (migração 039). */
  async telefonesOcupados(telefones) {
    if (!telefones.length) return [];
    return (await this.#q('SELECT t FROM telefones_da_equipa_ocupados($1) AS t', [telefones])).map((r) => r.t);
  }

  /** As pessoas activas da escola com estes perfis, o director primeiro e depois pela ordem dos perfis. */
  pessoasActivas(escolaId, perfis) {
    return this.#q(`
      SELECT id, nome, perfil, nome_utilizador FROM utilizadores
      WHERE escola_id = $1 AND estado = 'activo' AND perfil = ANY($2)
      ORDER BY perfil = 'director' DESC, array_position($2::text[], perfil), nome`, [escolaId, perfis]);
  }

  pessoaActivaDaEquipa(utilizadorId, escolaId, perfis) {
    return this.#um(`SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2 AND estado = 'activo' AND perfil = ANY($3)`,
      [utilizadorId, escolaId, perfis]);
  }

  /** Passa a director, com uma palavra-passe nova, ainda por usar. */
  promoverADirector(utilizadorId, hash) {
    return this.#um(`UPDATE utilizadores SET perfil = 'director', palavra_passe_hash = $2, trocar_palavra_passe = true, senha_gerida = false
                     WHERE id = $1 RETURNING *`, [utilizadorId, hash]);
  }

  /** Desactiva a conta e termina as sessões abertas. */
  desactivar(utilizadorId) {
    return this.#q(`UPDATE utilizadores SET estado = 'inactivo', sessao_versao = sessao_versao + 1 WHERE id = $1`, [utilizadorId]);
  }

  /** Muda a função e termina as sessões abertas. */
  mudarPerfil(utilizadorId, perfil) {
    return this.#q('UPDATE utilizadores SET perfil = $2, sessao_versao = sessao_versao + 1 WHERE id = $1', [utilizadorId, perfil]);
  }

  /** Ficha de professor, se ainda não tiver. */
  garantirFichaDeProfessor(escolaId, utilizadorId) {
    return this.#q(`INSERT INTO professores (escola_id, utilizador_id) SELECT $1, $2
                    WHERE NOT EXISTS (SELECT 1 FROM professores WHERE utilizador_id = $2)`, [escolaId, utilizadorId]);
  }

  // ---------------------------------------------------------------------- Palavra-passe do director

  async pedidoAssinadoObrigatorio() {
    return Boolean((await this.#um('SELECT pedido_assinado_obrigatorio AS o FROM plataforma_definicoes'))?.o);
  }

  guardarPedidoAssinado({ escolaId, directorId, tipo, base64, nome, anexadoPor }) {
    return this.#um(`
      INSERT INTO pedidos_palavra_passe_director (escola_id, director_id, tipo, ficheiro, nome_ficheiro, anexado_por)
      VALUES ($1, $2, $3, decode($4, 'base64'), $5, $6) RETURNING id, anexado_em`, [escolaId, directorId, tipo, base64, nome, anexadoPor]);
  }

  /** Palavra-passe nova, ainda por usar (as sessões abertas terminam com o hash). */
  redefinirPalavraPasse(utilizadorId, hash) {
    return this.#um(`UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = true, senha_gerida = false
                     WHERE id = $1 RETURNING *`, [utilizadorId, hash]);
  }

  pedidosAssinados(escolaId) {
    return this.#q(`
      SELECT p.id, p.tipo, p.nome_ficheiro, octet_length(p.ficheiro)::int AS tamanho, p.anexado_em,
             d.nome AS director, a.nome AS anexado_por
      FROM pedidos_palavra_passe_director p
      JOIN utilizadores d ON d.id = p.director_id
      LEFT JOIN utilizadores a ON a.id = p.anexado_por
      WHERE p.escola_id = $1 ORDER BY p.anexado_em DESC`, [escolaId]);
  }

  pedidoAssinado(pedidoId, escolaId) {
    return this.#um(`SELECT tipo, encode(ficheiro, 'base64') AS b64, anexado_em FROM pedidos_palavra_passe_director
                     WHERE id = $1 AND escola_id = $2`, [pedidoId, escolaId]);
  }
}

/**
 * Repositório da plataforma (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola, aqui o da plataforma, e a ligação nesse contexto).
 */
export class RepositorioPlataforma extends RepositorioBase {
  #consultas = new ConsultasPlataforma((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasPlataforma) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasPlataforma(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
