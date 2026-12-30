import { RepositorioBase } from './RepositorioBase.js';

// O comunicado como a API o mostra (com o autor, os destinos e os números de leitura). Os destinos vêm como
// um json; «ref» volta a NULL quando é a escola inteira (gravado como '' para poder entrar na chave primária).
const SQL_COMUNICADO = `
  SELECT c.id, c.titulo, c.mensagem, c.estado, c.fixado, c.requer_confirmacao AS requer_confirmacao,
         c.publicar_em, c.publicado_em, c.criado_em, c.actualizado_em, c.autor_id, u.nome AS autor,
         coalesce((SELECT json_agg(json_build_object('tipo', d.tipo, 'ref', nullif(d.ref, '')) ORDER BY d.tipo, d.ref)
                   FROM comunicados_destino d WHERE d.comunicado_id = c.id), '[]'::json) AS destinos,
         (SELECT count(*)::int FROM comunicados_lidos l WHERE l.comunicado_id = c.id) AS lidos,
         (SELECT count(*)::int FROM comunicados_lidos l WHERE l.comunicado_id = c.id AND l.confirmado_em IS NOT NULL) AS confirmados
  FROM comunicados c JOIN utilizadores u ON u.id = c.autor_id`;

// A condição de audiência: um comunicado chega à conta se tem um destino «escola», um destino do seu perfil,
// ou uma das suas turmas ou níveis (classes). $2 perfil, $3 turmas (text[]), $4 níveis (text[]).
const SQL_AUDIENCIA = `
  EXISTS (SELECT 1 FROM comunicados_destino d WHERE d.comunicado_id = c.id AND (
    d.tipo = 'escola'
    OR (d.tipo = 'perfil' AND d.ref = $2)
    OR (d.tipo = 'turma'  AND d.ref = ANY($3))
    OR (d.tipo = 'nivel'  AND d.ref = ANY($4))))`;

const SQL_PUBLICADO_AGORA = `c.estado = 'publicado' AND (c.publicar_em IS NULL OR c.publicar_em <= now())`;

/**
 * SQL dos comunicados livres. Responsabilidade única: só ler e gravar; as regras estão no domínio (Comunicado,
 * EstadoComunicado). SQL sempre parametrizado; a escola vem da RLS (ContextoEscola), nunca concatenada.
 */
export class ConsultasComunicados {
  #q;
  #cliente;

  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // ---------------------------------------------------------------------- Gestão (direcção)

  /** Todos os comunicados da escola, os fixados primeiro e depois os mais recentes. */
  listar(escolaId) {
    return this.#q(`${SQL_COMUNICADO} WHERE c.escola_id = $1 ORDER BY c.fixado DESC, c.criado_em DESC`, [escolaId]);
  }

  /** Um comunicado da escola, com os destinos e os números de leitura. */
  obter(id, escolaId) {
    return this.#um(`${SQL_COMUNICADO} WHERE c.id = $1 AND c.escola_id = $2`, [id, escolaId]);
  }

  /** A linha gravada (estado e definições), para as transições e as validações. */
  linha(id, escolaId) {
    return this.#um('SELECT id, estado, requer_confirmacao, publicado_em FROM comunicados WHERE id = $1 AND escola_id = $2', [id, escolaId]);
  }

  /** Quem já leu (e, se foi pedida, confirmou) o comunicado: o recibo de leitura. */
  leituras(id, escolaId) {
    return this.#q(`
      SELECT u.id AS utilizador_id, u.nome, u.perfil, l.lido_em, l.confirmado_em
      FROM comunicados_lidos l JOIN utilizadores u ON u.id = l.utilizador_id
      WHERE l.comunicado_id = $1 AND EXISTS (SELECT 1 FROM comunicados c WHERE c.id = $1 AND c.escola_id = $2)
      ORDER BY l.lido_em DESC`, [id, escolaId]);
  }

  /** As turmas do destino que não são desta escola (devia estar vazio). */
  async turmasEmFalta(refs) {
    if (!refs.length) return [];
    return (await this.#q('SELECT x AS ref FROM unnest($1::text[]) x WHERE NOT EXISTS (SELECT 1 FROM turmas t WHERE t.id::text = x)', [refs]))
      .map((r) => r.ref);
  }

  /** Os níveis (classes) do destino que não são desta escola. */
  async niveisEmFalta(refs) {
    if (!refs.length) return [];
    return (await this.#q('SELECT x AS ref FROM unnest($1::text[]) x WHERE NOT EXISTS (SELECT 1 FROM classes c WHERE c.id::text = x)', [refs]))
      .map((r) => r.ref);
  }

  async inserir(escolaId, autorId, d) {
    return (await this.#um(`
      INSERT INTO comunicados (escola_id, autor_id, titulo, mensagem, fixado, requer_confirmacao, publicar_em)
      VALUES ($1, $2, $3, $4, coalesce($5, false), coalesce($6, false), $7) RETURNING id`,
    [escolaId, autorId, d.titulo, d.mensagem, d.fixado ?? null, d.requerConfirmacao ?? null, d.publicarEm ?? null])).id;
  }

  /** Grava os destinos de um comunicado («escola» fica com ref '' para poder entrar na chave primária). */
  async gravarDestinos(comunicadoId, destinos) {
    for (const dst of destinos) {
      await this.#q('INSERT INTO comunicados_destino (comunicado_id, tipo, ref) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [comunicadoId, dst.tipo, dst.tipo === 'escola' ? '' : (dst.ref ?? '')]);
    }
  }

  apagarDestinos(comunicadoId) { return this.#q('DELETE FROM comunicados_destino WHERE comunicado_id = $1', [comunicadoId]); }

  /** Altera os campos indicados (coalesce mantém o gravado; publicar_em distingue «manter» de «limpar»). */
  actualizar(id, d) {
    return this.#q(`
      UPDATE comunicados SET
        titulo = coalesce($2, titulo), mensagem = coalesce($3, mensagem),
        fixado = coalesce($4, fixado), requer_confirmacao = coalesce($5, requer_confirmacao),
        publicar_em = CASE WHEN $6::boolean THEN $7 ELSE publicar_em END, actualizado_em = now()
      WHERE id = $1`,
    [id, d.titulo ?? null, d.mensagem ?? null, d.fixado ?? null, d.requerConfirmacao ?? null,
      d.publicarEm !== undefined, d.publicarEm ?? null]);
  }

  /** Muda o estado; ao publicar, grava o publicado_em (só da primeira vez). */
  mudarEstado(id, estado) {
    return this.#q(`
      UPDATE comunicados SET estado = $2,
        publicado_em = CASE WHEN $2 = 'publicado' THEN coalesce(publicado_em, now()) ELSE publicado_em END,
        actualizado_em = now()
      WHERE id = $1`, [id, estado]);
  }

  // ---------------------------------------------------------------------- Portal (feed)

  /** As turmas e os níveis (classes) das matrículas activas dos alunos da conta. */
  async contextoDoPortal(alunoIds) {
    if (!alunoIds.length) return { turmas: [], niveis: [] };
    const linhas = await this.#q(`
      SELECT DISTINCT m.turma_id::text AS turma, t.classe_id::text AS nivel
      FROM matriculas m JOIN turmas t ON t.id = m.turma_id
      WHERE m.aluno_id = ANY($1) AND m.estado = 'activa'`, [alunoIds]);
    return { turmas: [...new Set(linhas.map((l) => l.turma))], niveis: [...new Set(linhas.map((l) => l.nivel))] };
  }

  /** Os comunicados publicados dirigidos à conta, os fixados primeiro e depois os mais recentes. */
  feed(utilizadorId, perfil, turmas, niveis) {
    return this.#q(`
      SELECT c.id, c.titulo, c.mensagem, c.fixado, c.requer_confirmacao AS requer_confirmacao,
             c.publicado_em, c.criado_em, c.autor_id,
             cl.lido_em IS NOT NULL AS lido, cl.confirmado_em IS NOT NULL AS confirmado, cl.confirmado_em
      FROM comunicados c
      LEFT JOIN comunicados_lidos cl ON cl.comunicado_id = c.id AND cl.utilizador_id = $1
      WHERE ${SQL_PUBLICADO_AGORA} AND ${SQL_AUDIENCIA}
      ORDER BY c.fixado DESC, coalesce(c.publicado_em, c.criado_em) DESC`,
    [utilizadorId, perfil, turmas, niveis]);
  }

  /**
   * Marca como lidos (e, se for pedido e o comunicado o exigir, confirma) os comunicados visíveis à conta.
   * $5 limita aos ids indicados (NULL = todos os visíveis); $6 confirma.
   */
  marcarLidos(utilizadorId, perfil, turmas, niveis, ids, confirmar) {
    return this.#q(`
      INSERT INTO comunicados_lidos (comunicado_id, utilizador_id, confirmado_em)
      SELECT c.id, $1, CASE WHEN $6 AND c.requer_confirmacao THEN now() END
      FROM comunicados c
      WHERE ${SQL_PUBLICADO_AGORA} AND ${SQL_AUDIENCIA} AND ($5::uuid[] IS NULL OR c.id = ANY($5))
      ON CONFLICT (comunicado_id, utilizador_id)
      DO UPDATE SET confirmado_em = coalesce(comunicados_lidos.confirmado_em, EXCLUDED.confirmado_em)`,
    [utilizadorId, perfil, turmas, niveis, ids ?? null, confirmar ?? false]);
  }
}

/** Repositório dos comunicados livres (Repository + Unit of Work). */
export class RepositorioComunicados extends RepositorioBase {
  #consultas = new ConsultasComunicados((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasComunicados) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasComunicados(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
