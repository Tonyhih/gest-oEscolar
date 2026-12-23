import { RepositorioBase } from './RepositorioBase.js';

const SQL_FALTA = `
  SELECT f.id, f.matricula_id AS matricula, f.disciplina_id AS disciplina, d.sigla, f.data, f.trimestre, f.estado, f.motivo,
         f.tipo, f.ocorrencia, f.actualizado_em,
         -- A versão das faltas da aula (conflito de versão, como nas notas): a última alteração, anuladas incluídas
         (SELECT date_trunc('milliseconds', max(g.actualizado_em)) FROM faltas g JOIN matriculas mg ON mg.id = g.matricula_id
          WHERE mg.turma_id = m.turma_id AND g.disciplina_id = f.disciplina_id AND g.data = f.data AND g.tipo = 'presenca') AS versao_aula,
         json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno
  FROM faltas f
  JOIN matriculas m ON m.id = f.matricula_id
  JOIN alunos a ON a.id = m.aluno_id
  JOIN disciplinas d ON d.id = f.disciplina_id`;

/**
 * O SQL das faltas (Fase 3): marcar as faltas de uma aula (RF35), justificar (RF36), listar e resumir (RF37)
 * e as faltas vermelhas (disciplinares). As mesmas consultas servem fora e dentro de uma transacção.
 * Responsabilidade única: só ler e gravar; as regras estão no domínio (Falta) e nos casos de uso.
 */
export class ConsultasFaltas {
  #q;
  #cliente;

  /**
   * @param {(sql: string, parametros?: any[]) => Promise<any[]>} q
   * @param {any} [cliente]  o cliente da transacção (auditoria e avisos)
   */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** Número do trimestre a que pertence a data, no ano lectivo (null se nenhum). */
  async trimestreDaData(anoLectivoId, data) {
    return (await this.#um('SELECT numero FROM trimestres WHERE ano_lectivo_id = $1 AND $2::date BETWEEN inicio AND fim',
      [anoLectivoId, data]))?.numero ?? null;
  }

  /** Quantas das matrículas pedidas são activas desta turma. */
  async contarMatriculasActivas(turmaId, ids) {
    return (await this.#q(`SELECT id FROM matriculas WHERE turma_id = $1 AND estado = 'activa' AND id = ANY($2::uuid[])`,
      [turmaId, ids])).length;
  }

  /** A matrícula activa da turma, com o aluno (para o aviso da falta vermelha). */
  matriculaActiva(matriculaId, turmaId) {
    return this.#um(`SELECT m.id, a.id AS aluno_id, a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
                     WHERE m.id = $1 AND m.turma_id = $2 AND m.estado = 'activa'`, [matriculaId, turmaId]);
  }

  /** As faltas injustificadas de presença dos outros alunos nessa aula passam a «anulada» (nunca se apagam). */
  anularFaltasDosOutros(turmaId, disciplinaId, data, matriculas) {
    return this.#q(`
      UPDATE faltas SET estado = 'anulada'
      WHERE disciplina_id = $2 AND data = $3 AND estado = 'injustificada' AND tipo = 'presenca'
        AND matricula_id IN (SELECT id FROM matriculas WHERE turma_id = $1)
        AND NOT (matricula_id = ANY($4::uuid[]))`, [turmaId, disciplinaId, data, matriculas]);
  }

  /**
   * Falta de presença (uma anulada volta a injustificada). Uma falta que já está marcada não muda (nem a data da
   * última alteração, que é a versão das faltas da aula).
   */
  gravarFaltaPresenca({ escolaId, matriculaId, disciplinaId, data, trimestre, registadaPor }) {
    return this.#q(`
      INSERT INTO faltas (escola_id, matricula_id, disciplina_id, data, trimestre, registada_por, ano)
      VALUES ($1, $2, $3, $4, $5, $6, (SELECT ano FROM matriculas WHERE id = $2))
      ON CONFLICT (matricula_id, disciplina_id, data, ano)
      DO UPDATE SET estado = 'injustificada' WHERE faltas.estado = 'anulada'`,
    [escolaId, matriculaId, disciplinaId, data, trimestre, registadaPor]);
  }

  /** A falta que o aluno já tem nessa aula, bloqueada (só numa transacção). */
  faltaNaAula(matriculaId, disciplinaId, data) {
    return this.#um('SELECT id, tipo, estado FROM faltas WHERE matricula_id = $1 AND disciplina_id = $2 AND data = $3 FOR UPDATE',
      [matriculaId, disciplinaId, data]);
  }

  /** Falta vermelha (uma de presença na mesma aula passa a vermelha). Devolve o id. */
  async gravarFaltaDisciplinar({ escolaId, matriculaId, disciplinaId, data, trimestre, registadaPor, ocorrencia }) {
    return (await this.#um(`
      INSERT INTO faltas (escola_id, matricula_id, disciplina_id, data, trimestre, registada_por, tipo, ocorrencia, ano)
      VALUES ($1, $2, $3, $4, $5, $6, 'disciplinar', $7, (SELECT ano FROM matriculas WHERE id = $2))
      ON CONFLICT (matricula_id, disciplina_id, data, ano)
      DO UPDATE SET tipo = 'disciplinar', ocorrencia = $7, estado = 'injustificada', motivo = NULL, justificada_por = NULL, registada_por = $6
      RETURNING id`, [escolaId, matriculaId, disciplinaId, data, trimestre, registadaPor, ocorrencia])).id;
  }

  async nomeDaDisciplina(disciplinaId) {
    return (await this.#um('SELECT nome FROM disciplinas WHERE id = $1', [disciplinaId]))?.nome;
  }

  /** A falta da escola, com a turma da matrícula. */
  faltaComTurma(faltaId, escolaId) {
    return this.#um(`SELECT f.*, m.turma_id FROM faltas f JOIN matriculas m ON m.id = f.matricula_id
                     WHERE f.id = $1 AND f.escola_id = $2`, [faltaId, escolaId]);
  }

  falta(faltaId, escolaId) { return this.#um('SELECT * FROM faltas WHERE id = $1 AND escola_id = $2', [faltaId, escolaId]); }

  justificarFalta(faltaId, { estado, motivo }, justificadaPor) {
    return this.#q('UPDATE faltas SET estado = $4, motivo = $2, justificada_por = $3 WHERE id = $1', [faltaId, motivo, justificadaPor, estado]);
  }

  mudarEstado(faltaId, { estado, motivo }) {
    return this.#q('UPDATE faltas SET estado = $3, motivo = $2 WHERE id = $1', [faltaId, motivo, estado]);
  }

  /**
   * As faltas desta aula mudaram depois de `versao` (ao milissegundo, como nas notas)? Ao contrário das notas, contam
   * também as da própria pessoa: só o professor da disciplina marca as faltas da aula, e o que importa é não gravar uma
   * lista antiga (guardada sem rede, ou mostrada com a rede lenta) por cima do que ele gravou noutro aparelho.
   */
  async aulaAlteradaDepois({ turmaId, disciplinaId, data, versao }) {
    // A versão «aula sem faltas» (AULA_SEM_FALTAS, o início de 1970): a pessoa não viu nenhuma; mudou se agora há
    const vazia = new Date(versao).getTime() === 0;
    const [r] = await this.#q(`
      SELECT EXISTS (
        SELECT 1 FROM faltas f JOIN matriculas m ON m.id = f.matricula_id
        WHERE m.turma_id = $1 AND f.disciplina_id = $2 AND f.data = $3 AND f.tipo = 'presenca'
          AND (CASE WHEN $5 THEN f.estado <> 'anulada'
                    ELSE date_trunc('milliseconds', f.actualizado_em) > $4::timestamptz END)) AS alterada`,
    [turmaId, disciplinaId, data, versao, vazia]);
    return r.alterada;
  }

  // ---------------------------------------------------------------------- Leituras

  faltaFormatada(faltaId) { return this.#um(`${SQL_FALTA} WHERE f.id = $1`, [faltaId]); }

  faltasDaAula(turmaId, disciplinaId, data) {
    return this.#q(`${SQL_FALTA} WHERE m.turma_id = $1 AND f.disciplina_id = $2 AND f.data = $3 AND f.estado <> 'anulada'
                    ORDER BY a.nome`, [turmaId, disciplinaId, data]);
  }

  /** Faltas da turma (sem as anuladas), filtradas por disciplinas, aluno e trimestre. */
  faltasDaTurma(turmaId, { disciplinas, aluno, trimestre }) {
    const p = [turmaId];
    const filtros = ['m.turma_id = $1', `f.estado <> 'anulada'`];
    if (disciplinas) { p.push(disciplinas); filtros.push(`f.disciplina_id = ANY($${p.length}::uuid[])`); }
    if (aluno) { p.push(aluno); filtros.push(`a.id = $${p.length}`); }
    if (trimestre) { p.push(trimestre); filtros.push(`f.trimestre = $${p.length}`); }
    return this.#q(`${SQL_FALTA} WHERE ${filtros.join(' AND ')} ORDER BY f.data DESC, a.nome`, p);
  }

  /** Totais por aluno activo e disciplina no trimestre. */
  resumoDaTurma(turmaId, trimestre) {
    return this.#q(`
      SELECT json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno,
             coalesce(json_agg(json_build_object('disciplina', d.sigla, 'justificadas', x.j, 'injustificadas', x.i, 'disciplinares', x.v)
                               ORDER BY d.sigla) FILTER (WHERE d.id IS NOT NULL), '[]') AS por_disciplina
      FROM matriculas m
      JOIN alunos a ON a.id = m.aluno_id
      LEFT JOIN (SELECT matricula_id, disciplina_id,
                        count(*) FILTER (WHERE estado = 'justificada')::int AS j,
                        count(*) FILTER (WHERE estado = 'injustificada')::int AS i,
                        count(*) FILTER (WHERE tipo = 'disciplinar')::int AS v
                 FROM faltas WHERE trimestre = $2 AND estado <> 'anulada'
                 GROUP BY matricula_id, disciplina_id) x ON x.matricula_id = m.id
      LEFT JOIN disciplinas d ON d.id = x.disciplina_id
      WHERE m.turma_id = $1 AND m.estado = 'activa'
      GROUP BY a.id, a.numero_processo, a.nome
      ORDER BY a.nome`, [turmaId, trimestre]);
  }
}

/**
 * Repositório das faltas (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioFaltas extends RepositorioBase {
  #consultas = new ConsultasFaltas((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasFaltas) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasFaltas(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
