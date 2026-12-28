import { RepositorioBase } from './RepositorioBase.js';
import { SQL_TURMA } from './RepositorioTurmas.js';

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
      SELECT t.id AS turma, d.id, d.sigla, d.nome, pd.carga_horaria_semanal AS carga, a.professor_id AS professor
      FROM turmas t
      JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
      JOIN plano_disciplinas pd ON pd.plano_id = p.id
      JOIN disciplinas d ON d.id = pd.disciplina_id
      LEFT JOIN atribuicoes a ON a.turma_id = t.id AND a.disciplina_id = d.id
      WHERE t.id = ANY($1::uuid[]) ORDER BY d.nome`, [ids]);
  }

  professores(escolaId) {
    return this.#q(`
      SELECT p.id, us.nome,
             coalesce((SELECT array_agg(i.dia::int ORDER BY i.dia) FROM professores_indisponiveis i WHERE i.professor_id = p.id), '{}') AS indisponivel
      FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE p.escola_id = $1 ORDER BY us.nome`, [escolaId]);
  }

  aulas(ids) {
    return this.#q('SELECT turma_id, dia, tempo, disciplina_id FROM aulas WHERE turma_id = ANY($1::uuid[]) ORDER BY turma_id, dia, tempo', [ids]);
  }

  /** As aulas gravadas do ano com os nomes: todas, as de uma turma ou as de um professor. */
  aulasComNomes(escolaId, anoId, { turma = null, professor = null } = {}) {
    return this.#q(`
      SELECT a.turma_id AS turma, a.dia, a.tempo, json_build_object('nome', d.nome, 'sigla', d.sigla) AS disciplina,
             json_build_object('id', p.id, 'nome', us.nome) AS professor
      FROM aulas a JOIN disciplinas d ON d.id = a.disciplina_id
      JOIN professores p ON p.id = a.professor_id JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE a.escola_id = $1 AND a.ano_lectivo_id = $2 AND a.tempo <= 6
        AND ($3::uuid IS NULL OR a.turma_id = $3) AND ($4::uuid IS NULL OR a.professor_id = $4)`, [escolaId, anoId, turma, professor]);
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

  /** Troca todas as aulas do ano (só numa transacção). */
  async substituirAulas(escolaId, anoId, aulas) {
    await this.#q('DELETE FROM aulas WHERE escola_id = $1 AND ano_lectivo_id = $2', [escolaId, anoId]);
    if (!aulas.length) return;
    const coluna = (c) => aulas.map((a) => a[c]);
    await this.#q(`INSERT INTO aulas (escola_id, ano_lectivo_id, turma_id, turno, dia, tempo, disciplina_id, professor_id)
                   SELECT $1, $2, * FROM unnest($3::uuid[], $4::text[], $5::smallint[], $6::smallint[], $7::uuid[], $8::uuid[])`,
    [escolaId, anoId, coluna('turma'), coluna('turno'), coluna('dia'), coluna('tempo'), coluna('disciplina'), coluna('professor')]);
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
