import { RepositorioBase } from './RepositorioBase.js';

/** Estados de matrícula que contam como alunos avaliados no fim do ano. */
export const ESTADOS_AVALIADOS = ['activa', 'concluida'];

/**
 * O SQL do conselho de notas e das vistas anuais (Fase 3): a acta (conselhos_notas), os votos
 * (votos_conselho) e as leituras da mini-pauta anual, da visão única e do relatório. As mesmas consultas
 * servem fora e dentro de uma transacção. Responsabilidade única: só ler e gravar; as regras estão no
 * domínio (ConselhoNotas) e nos casos de uso (aplicacao/conselho).
 */
export class ConsultasConselho {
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

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // ---------------------------------------------------------------------- Acta

  conselhoDaTurma(turmaId, { bloquear = false } = {}) {
    return this.#um(`SELECT * FROM conselhos_notas WHERE turma_id = $1${bloquear ? ' FOR UPDATE' : ''}`, [turmaId]);
  }

  async terceiroTrimestrePublicado(turmaId) {
    return (await this.#q('SELECT 1 FROM publicacoes WHERE turma_id = $1 AND trimestre = 3', [turmaId])).length > 0;
  }

  /** Professores da turma (atribuições e director de turma), para a lista de presenças. */
  professoresDaTurma(turmaId, directorTurmaId) {
    return this.#q(`
      SELECT p.id, us.nome, coalesce(array_agg(d.sigla ORDER BY d.sigla) FILTER (WHERE d.id IS NOT NULL), '{}') AS disciplinas,
             p.id = $2 AS director_turma
      FROM professores p
      JOIN utilizadores us ON us.id = p.utilizador_id
      LEFT JOIN atribuicoes a ON a.professor_id = p.id AND a.turma_id = $1
      LEFT JOIN disciplinas d ON d.id = a.disciplina_id
      WHERE p.id = $2 OR a.turma_id = $1
      GROUP BY p.id, us.nome
      ORDER BY us.nome`, [turmaId, directorTurmaId]);
  }

  inserirConselho({ escolaId, turmaId, data, presentes, abertoPor }) {
    return this.#um(`
      INSERT INTO conselhos_notas (escola_id, turma_id, data, presentes, aberto_por) VALUES ($1, $2, $3, $4::uuid[], $5)
      RETURNING *`, [escolaId, turmaId, data, presentes, abertoPor]);
  }

  actualizarConselho(id, dados) {
    return this.#q(`
      UPDATE conselhos_notas SET data = coalesce($2, data), presentes = coalesce($3::uuid[], presentes),
             observacoes = CASE WHEN $4::boolean THEN $5 ELSE observacoes END, actualizado_em = now()
      WHERE id = $1`, [id, dados.data ?? null, dados.presentes ?? null, dados.observacoes !== undefined, dados.observacoes ?? null]);
  }

  /** Quantos votos e quantos valores tem o conselho (para a auditoria do fecho). */
  totaisVotos(conselhoId) {
    return this.#um('SELECT count(*)::int AS n, coalesce(sum(valores), 0)::int AS valores FROM votos_conselho WHERE conselho_id = $1', [conselhoId]);
  }

  fecharConselho(id, utilizadorId, estado) {
    return this.#q(`UPDATE conselhos_notas SET estado = $3, fechado_por = $2, fechado_em = now(), actualizado_em = now()
                    WHERE id = $1`, [id, utilizadorId, estado]);
  }

  reabrirConselho(id, estado) {
    return this.#q(`UPDATE conselhos_notas SET estado = $2, fechado_por = NULL, fechado_em = NULL, actualizado_em = now()
                    WHERE id = $1`, [id, estado]);
  }

  // ---------------------------------------------------------------------- Votos

  async matriculaAvaliada(matriculaId, turmaId) {
    return Boolean(await this.#um(`SELECT 1 FROM matriculas WHERE id = $1 AND turma_id = $2 AND estado = ANY($3::text[])`,
      [matriculaId, turmaId, ESTADOS_AVALIADOS]));
  }

  notaCalculada(matriculaId, disciplinaId) {
    return this.#um('SELECT nota_calculada FROM v_resultados_disciplina WHERE matricula_id = $1 AND disciplina_id = $2',
      [matriculaId, disciplinaId]);
  }

  voto(matriculaId, disciplinaId) {
    return this.#um('SELECT valores, justificacao FROM votos_conselho WHERE matricula_id = $1 AND disciplina_id = $2',
      [matriculaId, disciplinaId]);
  }

  apagarVoto(matriculaId, disciplinaId) {
    return this.#q('DELETE FROM votos_conselho WHERE matricula_id = $1 AND disciplina_id = $2', [matriculaId, disciplinaId]);
  }

  gravarVoto({ escolaId, conselhoId, matriculaId, disciplinaId, valores, justificacao, registadoPor }) {
    return this.#q(`
      INSERT INTO votos_conselho (escola_id, conselho_id, matricula_id, disciplina_id, valores, justificacao, registado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (matricula_id, disciplina_id)
      DO UPDATE SET valores = EXCLUDED.valores, justificacao = EXCLUDED.justificacao, registado_por = EXCLUDED.registado_por,
                    actualizado_em = now()`,
    [escolaId, conselhoId, matriculaId, disciplinaId, valores, justificacao, registadoPor]);
  }

  /** Votos do conselho, com o aluno, a disciplina, a nota calculada e a nota final. */
  listaVotos(conselhoId) {
    return this.#q(`
      SELECT v.id, v.matricula_id AS matricula, a.nome AS aluno, v.disciplina_id AS disciplina, d.sigla, d.nome AS disciplina_nome,
             r.nota_calculada, v.valores, r.nota_final, v.justificacao, us.nome AS registado_por, v.actualizado_em
      FROM votos_conselho v
      JOIN matriculas m ON m.id = v.matricula_id
      JOIN alunos a ON a.id = m.aluno_id
      JOIN disciplinas d ON d.id = v.disciplina_id
      JOIN utilizadores us ON us.id = v.registado_por
      LEFT JOIN v_resultados_disciplina r ON r.matricula_id = v.matricula_id AND r.disciplina_id = v.disciplina_id
                                       AND r.turma_id = (SELECT turma_id FROM conselhos_notas WHERE id = $1)
      WHERE v.conselho_id = $1
      ORDER BY a.nome, d.sigla`, [conselhoId]);
  }

  // ---------------------------------------------------------------------- Alunos e resultados da turma

  /** Alunos avaliados da turma (matrícula activa ou concluída), por nome. */
  alunosAvaliados(turmaId) {
    return this.#q(`
      SELECT m.id AS matricula, json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 AND m.estado = ANY($2::text[]) ORDER BY a.nome`, [turmaId, ESTADOS_AVALIADOS]);
  }

  resultadosDaTurma(turmaId) {
    return this.#q(`
      SELECT matricula_id, disciplina_id, nota_calculada, votos, nota_final FROM v_resultados_disciplina WHERE turma_id = $1`, [turmaId]);
  }

  /** Mini-pauta anual de uma disciplina: MT e notas de cada trimestre, MFD, exame, CF, votos e nota final. */
  miniPautaAnual(turmaId, disciplinaId) {
    // Resultados da turma calculados uma vez (ver RepositorioNotas.grelha)
    return this.#q(`
      WITH r AS MATERIALIZED (
        SELECT matricula_id, mfd, exame, cf, nota_calculada, votos, nota_final FROM v_resultados_disciplina
        WHERE turma_id = $1 AND disciplina_id = $2)
      SELECT m.id AS matricula, json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome, 'sexo', a.sexo) AS aluno,
             json_build_array(
               (SELECT mt FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 1),
               (SELECT mt FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 2),
               (SELECT mt FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 3)) AS mts,
             -- MAC, CPP (prova do professor, NPP; CP1 no técnico), CP2 (só no técnico, guardada em npt) e MT de cada trimestre
             json_build_array(
               (SELECT json_build_object('mac', mac, 'cpp', npp, 'cp2', npt, 'mt', mt) FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 1),
               (SELECT json_build_object('mac', mac, 'cpp', npp, 'cp2', npt, 'mt', mt) FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 2),
               (SELECT json_build_object('mac', mac, 'cpp', npp, 'cp2', npt, 'mt', mt) FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 3)) AS trimestres,
             r.mfd, r.exame, r.cf, r.nota_calculada, coalesce(r.votos, 0) AS votos, r.nota_final
      FROM matriculas m
      JOIN alunos a ON a.id = m.aluno_id
      LEFT JOIN r ON r.matricula_id = m.id
      WHERE m.turma_id = $1 AND m.estado = ANY($3::text[])
      ORDER BY a.nome`, [turmaId, disciplinaId, ESTADOS_AVALIADOS]);
  }

  /** Nome do professor da disciplina na turma (para a mini-pauta). */
  async professorDaDisciplina(turmaId, disciplinaId) {
    return (await this.#um(`SELECT us.nome FROM atribuicoes a JOIN professores p ON p.id = a.professor_id
      JOIN utilizadores us ON us.id = p.utilizador_id WHERE a.turma_id = $1 AND a.disciplina_id = $2`, [turmaId, disciplinaId]))?.nome ?? '';
  }

  /** Matrículas da turma por estado e sexo (Perfil de Aproveitamento). */
  matriculasPorEstadoESexo(turmaId) {
    return this.#q(`SELECT m.estado, a.sexo, count(*)::int AS n FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 GROUP BY m.estado, a.sexo`, [turmaId]);
  }

  async cicloDaClasse(codigo) {
    return (await this.#um('SELECT ciclo FROM classes_catalogo WHERE codigo = $1', [codigo]))?.ciclo;
  }

  /** MT de cada trimestre das disciplinas indicadas (visão única). */
  mtsDaTurma(turmaId, disciplinas) {
    return this.#q(`
      SELECT n.matricula_id, n.disciplina_id, n.trimestre, n.mt FROM notas n JOIN matriculas m ON m.id = n.matricula_id
      WHERE m.turma_id = $1 AND n.disciplina_id = ANY($2::uuid[])`, [turmaId, disciplinas]);
  }

  /** Nota final e votos das disciplinas indicadas (visão única). */
  finaisDaTurma(turmaId, disciplinas) {
    return this.#q(`
      SELECT r.matricula_id, r.disciplina_id, r.nota_final, coalesce(r.votos, 0) AS votos
      FROM v_resultados_disciplina r JOIN matriculas m ON m.id = r.matricula_id
      WHERE m.turma_id = $1 AND r.turma_id = $1 AND r.disciplina_id = ANY($2::uuid[])`, [turmaId, disciplinas]);
  }

  /** Todas as matrículas da turma, com o sexo e o motivo da desistência (relatório). */
  matriculasDoRelatorio(turmaId) {
    return this.#q(`
      SELECT m.id, m.estado, a.nome, a.sexo,
             (SELECT h.motivo FROM matricula_historico h WHERE h.matricula_id = m.id AND h.accao = 'desistir'
              ORDER BY h.criado_em DESC LIMIT 1) AS motivo_desistencia
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 ORDER BY a.nome`, [turmaId]);
  }
}

/** Repositório do conselho de notas: as consultas com o contexto verificado e a unidade de trabalho. */
export class RepositorioConselho extends RepositorioBase {
  #consultas = new ConsultasConselho((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasConselho) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasConselho(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
