import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

/**
 * O SQL do quadro de honra (Fase 3): as médias por aluno, os trimestres com notas, a turma do aluno no portal e o
 * quadro especial (configuração, fotografias, lista publicada). Responsabilidade única: só ler e gravar.
 */
export class ConsultasQuadroHonra {
  #q;

  constructor(q) { this.#q = q; }

  /** Sobre uma ligação ou um cliente já aberto. */
  static de(bd) { return new ConsultasQuadroHonra(async (sql, p) => (await bd.query(sql, p)).rows); }

  /** Trimestres com alguma MT nestas turmas (entre os permitidos). */
  async trimestresComNotas(turmaIds, permitidos = [1, 2, 3]) {
    if (!turmaIds.length || !permitidos.length) return [];
    const rows = await this.#q(`
    SELECT DISTINCT n.trimestre FROM notas n JOIN matriculas m ON m.id = n.matricula_id
    WHERE m.turma_id = ANY($1::uuid[]) AND m.estado = 'activa' AND n.mt IS NOT NULL AND n.trimestre = ANY($2::int[])
    ORDER BY n.trimestre`, [turmaIds, permitidos]);
    return rows.map((r) => r.trimestre);
  }

  /**
   * Médias de cada aluno (matrículas activas) nas turmas e trimestres pedidos. Só os alunos que têm todas as MT
   * (disciplina e trimestre) que já existem na turma nesse período.
   */
  async medias(turmaIds, trimestres) {
    if (!turmaIds.length || !trimestres.length) return [];
    return this.#q(`
    WITH base AS (
      SELECT m.turma_id, m.aluno_id, n.disciplina_id, n.trimestre, n.mt
      FROM matriculas m JOIN notas n ON n.matricula_id = m.id
      WHERE m.turma_id = ANY($1::uuid[]) AND m.estado = 'activa' AND n.trimestre = ANY($2::int[]) AND n.mt IS NOT NULL
    ), na_turma AS (
      SELECT turma_id, count(DISTINCT disciplina_id::text || '|' || trimestre)::int AS total FROM base GROUP BY turma_id
    ), por_aluno AS (
      SELECT turma_id, aluno_id, avg(mt) AS media, count(*)::int AS notas, count(DISTINCT disciplina_id)::int AS disciplinas
      FROM base GROUP BY turma_id, aluno_id
    )
    SELECT p.turma_id, p.media, p.disciplinas, a.id, a.nome, a.numero_processo
    FROM por_aluno p
    JOIN na_turma t ON t.turma_id = p.turma_id
    JOIN alunos a ON a.id = p.aluno_id
    WHERE p.notas = t.total`, [turmaIds, trimestres]);
  }

  /** A turma da matrícula activa do aluno (a do ano activo primeiro), com a escala e o tipo de avaliação. */
  async turmaDoAluno(alunoId) {
    return (await this.#q(`
    SELECT t.id, ${SQL_DESIGNACAO_TURMA} AS designacao, c.escala_maxima, c.avaliacao_qualitativa, c.apenas_estagio
    FROM matriculas m
    JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
    JOIN turmas t ON t.id = m.turma_id
    JOIN classes c ON c.id = t.classe_id
    JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE m.aluno_id = $1 AND m.estado = 'activa' ORDER BY al.activo DESC, al.designacao DESC LIMIT 1`, [alunoId]))[0];
  }

  async trimestresPublicados(turmaId) {
    return (await this.#q('SELECT trimestre FROM publicacoes WHERE turma_id = $1 ORDER BY trimestre', [turmaId])).map((r) => r.trimestre);
  }

  // -------------------------------------------------- Quadro especial

  async anoActivo(escolaId) {
    return (await this.#q('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [escolaId]))[0];
  }

  async quadroDoAno(escolaId, anoId) {
    return (await this.#q('SELECT * FROM quadros_honra WHERE escola_id = $1 AND ano_lectivo_id = $2', [escolaId, anoId]))[0] ?? null;
  }

  /** Os alunos com fotografia no quadro (um conjunto de ids). */
  async comFotografia(quadroId) {
    if (!quadroId) return new Set();
    return new Set((await this.#q('SELECT aluno_id FROM quadro_honra_fotografias WHERE quadro_id = $1', [quadroId])).map((r) => r.aluno_id));
  }

  async guardarConfiguracao({ escolaId, anoId, periodo, titulo, utilizadorId }) {
    return (await this.#q(`
    INSERT INTO quadros_honra (escola_id, ano_lectivo_id, periodo, titulo, actualizado_por)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (escola_id, ano_lectivo_id)
    DO UPDATE SET periodo = EXCLUDED.periodo, titulo = EXCLUDED.titulo, actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()
    RETURNING *`, [escolaId, anoId, periodo, titulo, utilizadorId]))[0];
  }

  async guardarFotografia({ escolaId, quadroId, alunoId, tipo, base64, utilizadorId }) {
    await this.#q(`
    INSERT INTO quadro_honra_fotografias (escola_id, quadro_id, aluno_id, tipo, imagem, enviada_por)
    VALUES ($1, $2, $3, $4, decode($5, 'base64'), $6)
    ON CONFLICT (quadro_id, aluno_id)
    DO UPDATE SET tipo = EXCLUDED.tipo, imagem = EXCLUDED.imagem, enviada_por = EXCLUDED.enviada_por, enviada_em = now()`,
    [escolaId, quadroId, alunoId, tipo, base64, utilizadorId]);
  }

  async apagarFotografia(quadroId, alunoId) {
    await this.#q('DELETE FROM quadro_honra_fotografias WHERE quadro_id = $1 AND aluno_id = $2', [quadroId, alunoId]);
  }

  /** A fotografia como { tipo, b64 }, ou undefined. */
  async fotografia(quadroId, alunoId) {
    return (await this.#q(`SELECT tipo, encode(imagem, 'base64') AS b64 FROM quadro_honra_fotografias
    WHERE quadro_id = $1 AND aluno_id = $2`, [quadroId, alunoId]))[0];
  }

  async publicar(quadroId, lista, utilizadorId) {
    return (await this.#q(`UPDATE quadros_honra SET alunos = $2::jsonb, publicado = true, publicado_em = now(), publicado_por = $3
    WHERE id = $1 RETURNING *`, [quadroId, JSON.stringify(lista), utilizadorId]))[0];
  }

  async retirar(quadroId) {
    return (await this.#q('UPDATE quadros_honra SET publicado = false WHERE id = $1 RETURNING *', [quadroId]))[0];
  }

  /** O quadro publicado da escola no ano activo (portal), ou null. */
  async publicadoDaEscola(escolaId) {
    return (await this.#q(`SELECT q.* FROM quadros_honra q JOIN anos_lectivos al ON al.id = q.ano_lectivo_id AND al.activo
    WHERE q.escola_id = $1 AND q.publicado`, [escolaId]))[0] ?? null;
  }
}

/** Repositório do quadro de honra (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioQuadroHonra extends RepositorioBase {
  #consultas = new ConsultasQuadroHonra((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
