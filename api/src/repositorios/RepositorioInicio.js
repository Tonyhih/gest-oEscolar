import { RepositorioBase } from './RepositorioBase.js';

/** As datas vêm do pg como Date (meia-noite local) ou texto: fica sempre AAAA-MM-DD. */
function data(v) {
  if (typeof v === 'string') return v.slice(0, 10);
  return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/**
 * O SQL do início da escola (Fase 3): o ano activo, os trimestres, os professores, as disciplinas por atribuir,
 * os trimestres publicados e o resumo das propinas. Responsabilidade única: só ler.
 */
export class ConsultasInicio {
  #q;

  constructor(q) { this.#q = q; }

  async anoActivo(escolaId) {
    return (await this.#q('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [escolaId]))[0];
  }

  async trimestres(anoId) {
    return (await this.#q(
      'SELECT numero, inicio, fim, trimestre_aberto(ano_lectivo_id, numero) AS aberto FROM trimestres WHERE ano_lectivo_id = $1 ORDER BY numero', [anoId]))
      .map((t) => ({ numero: t.numero, inicio: data(t.inicio), fim: data(t.fim), aberto: t.aberto }));
  }

  async professoresActivos(escolaId) {
    return (await this.#q(`
    SELECT count(*)::int AS total FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE p.escola_id = $1 AND us.estado = 'activo'`, [escolaId]))[0].total;
  }

  /** Disciplinas do plano curricular de cada turma ainda sem professor (turma → total). */
  async disciplinasPorAtribuir(turmaIds) {
    return new Map((await this.#q(`
    SELECT t.id, count(pd.disciplina_id)::int AS total
    FROM turmas t
    JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = p.id
    WHERE t.id = ANY($1::uuid[])
      AND NOT EXISTS (SELECT 1 FROM atribuicoes a WHERE a.turma_id = t.id AND a.disciplina_id = pd.disciplina_id)
    GROUP BY t.id`, [turmaIds])).map((r) => [r.id, r.total]));
  }

  /** Os trimestres publicados de cada turma (turma → [números]). */
  async publicados(turmaIds) {
    const publicados = new Map();
    for (const r of await this.#q('SELECT turma_id, trimestre FROM publicacoes WHERE turma_id = ANY($1::uuid[]) ORDER BY trimestre', [turmaIds])) {
      if (!publicados.has(r.turma_id)) publicados.set(r.turma_id, []);
      publicados.get(r.turma_id).push(r.trimestre);
    }
    return publicados;
  }

  /** Recebido e pagamentos do mês, valor em atraso e alunos em dívida (linha em snake_case). */
  async resumoFinancas(escolaId, dia, mes) {
    return (await this.#q(`
    SELECT
      (SELECT coalesce(sum(valor_total), 0) FROM pagamentos
        WHERE escola_id = $1 AND estado = 'valido' AND to_char(data_pagamento, 'YYYY-MM') = $3) AS recebido_mes,
      (SELECT count(*)::int FROM pagamentos
        WHERE escola_id = $1 AND estado = 'valido' AND to_char(data_pagamento, 'YYYY-MM') = $3) AS pagamentos_mes,
      (SELECT coalesce(sum(valor), 0) FROM cobrancas WHERE escola_id = $1 AND estado = 'pendente' AND vencimento < $2) AS em_atraso,
      (SELECT count(DISTINCT aluno_id)::int FROM cobrancas
        WHERE escola_id = $1 AND estado = 'pendente' AND vencimento < $2) AS alunos_em_divida`,
    [escolaId, dia, mes]))[0];
  }
}

/** Repositório do início da escola (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioInicio extends RepositorioBase {
  #consultas = new ConsultasInicio((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
