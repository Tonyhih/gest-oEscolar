import { RepositorioBase } from './RepositorioBase.js';
import { SQL_TURMA } from './RepositorioTurmas.js';

// As aulas de um ano ($1 escola, $2 ano): as gravadas (o rascunho da direcção) e as da última publicação
const GRAVADAS = `SELECT turma_id, dia::int, tempo::int, disciplina_id, professor_id, oposto FROM aulas
  WHERE escola_id = $1 AND ano_lectivo_id = $2 AND tempo <= 6`;
// (um horário publicado antes da Educação Física no período oposto não traz «oposto»)
const PUBLICADAS = `SELECT x.turma_id, x.dia, x.tempo, x.disciplina_id, x.professor_id, coalesce(x.oposto, false) AS oposto FROM horarios_publicados h,
  jsonb_to_recordset(h.aulas) AS x(turma_id uuid, dia int, tempo int, disciplina_id uuid, professor_id uuid, oposto boolean)
  WHERE h.escola_id = $1 AND h.ano_lectivo_id = $2`;
// Os espaços da escola como ficam na publicação ($1 escola): só o que diz onde é cada aula, sempre pela mesma ordem
const ESPACOS_A_PUBLICAR = `SELECT coalesce(jsonb_agg(jsonb_build_object('nome', e.nome, 'disciplinas', x.disciplinas) ORDER BY e.nome, e.id), '[]')
  FROM espacos e JOIN (SELECT espaco_id, jsonb_agg(jsonb_build_object('id', disciplina_id, 'tempos', tempos) ORDER BY disciplina_id) AS disciplinas
    FROM espacos_disciplinas WHERE escola_id = $1 GROUP BY espaco_id) x ON x.espaco_id = e.id WHERE e.escola_id = $1`;

/**
 * O SQL do horário automático (RF119): as turmas do ano com o plano e o professor de cada disciplina, os dias em que os
 * professores não podem e as aulas gravadas. Responsabilidade única: só ler e gravar.
 */
export class ConsultasHorario {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** O ano pedido, se for desta escola, ou o activo (null se não houver). */
  async ano(escolaId, anoId) {
    const r = await this.#q(`SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND ${anoId ? 'id = $2' : 'activo'}`,
      anoId ? [escolaId, anoId] : [escolaId]);
    return r[0] ?? null;
  }

  async aulasAoSabado(escolaId) {
    return (await this.#q('SELECT aulas_ao_sabado FROM escolas WHERE id = $1', [escolaId]))[0].aulas_ao_sabado;
  }

  /** Turmas activas do ano, sem as de avaliação descritiva nem as de estágio (como na Distribuição). */
  turmas(escolaId, anoId) {
    return this.#q(`${SQL_TURMA}
      WHERE t.escola_id = $1 AND t.ano_lectivo_id = $2 AND t.estado = 'activo' AND NOT c.avaliacao_qualitativa AND NOT c.apenas_estagio
      ORDER BY cc.ordem, t.nome, t.turno`, [escolaId, anoId]);
  }

  plano(ids) {
    return this.#q(`
      SELECT t.id AS turma, d.id, d.sigla, d.nome, pd.carga_horaria_semanal AS carga, a.professor_id AS professor, d.horario_fim
      FROM turmas t
      JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
      JOIN plano_disciplinas pd ON pd.plano_id = p.id
      JOIN disciplinas d ON d.id = pd.disciplina_id
      LEFT JOIN atribuicoes a ON a.turma_id = t.id AND a.disciplina_id = d.id
      WHERE t.id = ANY($1::uuid[]) ORDER BY d.nome`, [ids]);
  }

  /** As disciplinas da escola, uma linha por plano em que entram (para as cores). */
  disciplinas(escolaId) {
    return this.#q(`SELECT d.nome, pd.plano_id AS plano FROM disciplinas d LEFT JOIN plano_disciplinas pd ON pd.disciplina_id = d.id
      WHERE d.escola_id = $1`, [escolaId]);
  }

  professores(escolaId) {
    return this.#q(`
      SELECT p.id, us.nome,
             coalesce((SELECT array_agg(i.dia::int ORDER BY i.dia) FROM professores_indisponiveis i WHERE i.professor_id = p.id), '{}') AS indisponivel
      FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE p.escola_id = $1 ORDER BY us.nome`, [escolaId]);
  }

  aulas(ids) {
    return this.#q('SELECT turma_id, dia, tempo, oposto, disciplina_id FROM aulas WHERE turma_id = ANY($1::uuid[]) ORDER BY turma_id, oposto, dia, tempo', [ids]);
  }

  /** As aulas do ano com os nomes (as gravadas ou as publicadas): todas, as de uma turma ou as de umas fichas de professor. */
  aulasComNomes(escolaId, anoId, { turma = null, professores = null, publicadas = false } = {}) {
    return this.#q(`
      SELECT a.turma_id AS turma, a.dia, a.tempo, a.oposto, json_build_object('id', d.id, 'nome', d.nome, 'sigla', d.sigla) AS disciplina,
             json_build_object('id', p.id, 'nome', us.nome) AS professor
      FROM (${publicadas ? PUBLICADAS : GRAVADAS}) a JOIN disciplinas d ON d.id = a.disciplina_id
      JOIN professores p ON p.id = a.professor_id JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE ($3::uuid IS NULL OR a.turma_id = $3) AND ($4::uuid[] IS NULL OR a.professor_id = ANY($4::uuid[]))`, [escolaId, anoId, turma, professores]);
  }

  /** A publicação do ano ({ em, actual }: as aulas e os espaços são os que estão gravados?), ou null se nunca foi publicado. */
  async publicacao(escolaId, anoId) {
    return (await this.#q(`
      SELECT publicado_em AS em, NOT EXISTS (((${GRAVADAS}) EXCEPT (${PUBLICADAS})) UNION ALL ((${PUBLICADAS}) EXCEPT (${GRAVADAS})))
             AND espacos = (${ESPACOS_A_PUBLICAR}) AS actual
      FROM horarios_publicados WHERE escola_id = $1 AND ano_lectivo_id = $2`, [escolaId, anoId]))[0] ?? null;
  }

  /** Os espaços da escola quando se publicou o horário do ano (RF132). */
  async espacosPublicados(escolaId, anoId) {
    return (await this.#q('SELECT espacos FROM horarios_publicados WHERE escola_id = $1 AND ano_lectivo_id = $2', [escolaId, anoId]))[0]?.espacos ?? [];
  }

  /** Publica as aulas gravadas e os espaços: fica uma cópia, para o rascunho poder mudar sem ninguém o ver. */
  publicar(escolaId, anoId, utilizadorId) {
    return this.#q(`
      INSERT INTO horarios_publicados (escola_id, ano_lectivo_id, publicado_por, aulas, espacos)
      SELECT $1, $2, $3, coalesce(jsonb_agg(to_jsonb(g)), '[]'), (${ESPACOS_A_PUBLICAR}) FROM (${GRAVADAS}) g
      ON CONFLICT (ano_lectivo_id) DO UPDATE SET aulas = excluded.aulas, espacos = excluded.espacos, publicado_em = now(), publicado_por = excluded.publicado_por`, [escolaId, anoId, utilizadorId]);
  }

  /** @returns {Promise<any[]>} a linha retirada, ou nenhuma */
  retirarPublicacao(escolaId, anoId) {
    return this.#q('DELETE FROM horarios_publicados WHERE escola_id = $1 AND ano_lectivo_id = $2 RETURNING ano_lectivo_id', [escolaId, anoId]);
  }

  /** As horas dos tempos que a escola gravou, ou null (valem as sugeridas). */
  async horasTempos(escolaId) {
    return (await this.#q('SELECT horas_tempos FROM escolas WHERE id = $1', [escolaId]))[0].horas_tempos;
  }

  gravarHorasTempos(escolaId, horas) {
    return this.#q('UPDATE escolas SET horas_tempos = $2::jsonb WHERE id = $1', [escolaId, JSON.stringify(horas)]);
  }

  /** O que a escola escolheu para o fim do dia nestas disciplinas (fim: null se vale a regra de origem). */
  regrasDisciplinas(escolaId, ids) {
    return this.#q('SELECT id, nome, horario_fim AS fim FROM disciplinas WHERE escola_id = $1 AND id = ANY($2::uuid[]) ORDER BY nome, id', [escolaId, ids]);
  }

  /** @param {{ id: string, fim: string|null }[]} regras */
  gravarRegrasDisciplinas(escolaId, regras) {
    return this.#q(`UPDATE disciplinas d SET horario_fim = x.fim FROM unnest($2::uuid[], $3::text[]) AS x(id, fim)
      WHERE d.escola_id = $1 AND d.id = x.id`, [escolaId, regras.map((r) => r.id), regras.map((r) => r.fim)]);
  }

  /** Os espaços da escola (RF132), com as disciplinas que os usam. tempos: por semana, ou null se forem todos. */
  espacos(escolaId) {
    return this.#q(`
      SELECT e.id, e.nome, e.capacidade::int AS capacidade,
             coalesce(json_agg(json_build_object('id', d.id, 'nome', d.nome, 'tempos', x.tempos) ORDER BY d.nome, d.id) FILTER (WHERE d.id IS NOT NULL), '[]') AS disciplinas
      FROM espacos e LEFT JOIN espacos_disciplinas x ON x.escola_id = e.escola_id AND x.espaco_id = e.id LEFT JOIN disciplinas d ON d.id = x.disciplina_id
      WHERE e.escola_id = $1 GROUP BY e.id ORDER BY e.nome`, [escolaId]);
  }

  /**
   * Troca todos os espaços da escola (só numa transacção).
   * @param {{ nome: string, capacidade: number, disciplinas: { id: string, tempos: number|null }[] }[]} espacos
   */
  async substituirEspacos(escolaId, espacos) {
    await this.#q('DELETE FROM espacos WHERE escola_id = $1', [escolaId]); // as ligações às disciplinas vão com eles
    for (const { nome, capacidade, disciplinas } of espacos) {
      const [{ id }] = await this.#q('INSERT INTO espacos (escola_id, nome, capacidade) VALUES ($1, $2, $3) RETURNING id', [escolaId, nome, capacidade]);
      if (disciplinas.length) {
        await this.#q(`INSERT INTO espacos_disciplinas (escola_id, espaco_id, disciplina_id, tempos)
                       SELECT $1, $2, * FROM unnest($3::uuid[], $4::smallint[])`, [escolaId, id, disciplinas.map((d) => d.id), disciplinas.map((d) => d.tempos)]);
      }
    }
  }

  gravarSabado(escolaId, sim) {
    return this.#q('UPDATE escolas SET aulas_ao_sabado = $2 WHERE id = $1', [escolaId, sim]);
  }

  /** Troca os dias em que os professores da escola não podem (só numa transacção). */
  async substituirIndisponiveis(escolaId, lista) {
    await this.#q('DELETE FROM professores_indisponiveis WHERE escola_id = $1', [escolaId]);
    if (!lista.length) return;
    await this.#q(`INSERT INTO professores_indisponiveis (escola_id, professor_id, dia)
                   SELECT $1, * FROM unnest($2::uuid[], $3::smallint[])`, [escolaId, lista.map((i) => i.professor), lista.map((i) => i.dia)]);
  }

  /** As turmas do ano com o horário trancado passam a ser só estas (RF130). */
  trancar(escolaId, anoId, ids) {
    return this.#q(`UPDATE turmas SET horario_trancado = id = ANY($3::uuid[])
      WHERE escola_id = $1 AND ano_lectivo_id = $2 AND horario_trancado <> (id = ANY($3::uuid[]))`, [escolaId, anoId, ids]);
  }

  /** Troca todas as aulas do ano (só numa transacção). */
  async substituirAulas(escolaId, anoId, aulas) {
    await this.#q('DELETE FROM aulas WHERE escola_id = $1 AND ano_lectivo_id = $2', [escolaId, anoId]);
    if (!aulas.length) return;
    const coluna = (c) => aulas.map((a) => a[c]);
    await this.#q(`INSERT INTO aulas (escola_id, ano_lectivo_id, turma_id, turno, dia, tempo, oposto, disciplina_id, professor_id)
                   SELECT $1, $2, * FROM unnest($3::uuid[], $4::text[], $5::smallint[], $6::smallint[], $7::boolean[], $8::uuid[], $9::uuid[])`,
    [escolaId, anoId, coluna('turma'), coluna('turno'), coluna('dia'), coluna('tempo'), coluna('oposto'), coluna('disciplina'), coluna('professor')]);
  }
}

/** Repositório do horário: exige ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioHorario extends RepositorioBase {
  #consultas = new ConsultasHorario((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasHorario, eventos: any) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasHorario(async (sql, p) => (await cliente.query(sql, p)).rows), eventos));
  }
}
