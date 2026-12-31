import { RepositorioBase } from './RepositorioBase.js';
import { actualizar, inserir } from '../util/sql.js';
import { consultaPreparada } from '../infra/ligacao.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

/** Turma com a configuração de avaliação da classe. */
export const SQL_TURMA = `
  SELECT t.*, ${SQL_DESIGNACAO_TURMA} AS designacao_curta, cu.sigla AS curso_sigla,
         c.codigo AS classe_codigo, c.escala_maxima, c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas,
         c.classe_de_exame, c.avaliacao_qualitativa, c.apenas_estagio, c.pesos_ac, c.ramo, cc.ordem AS classe_ordem, cc.ciclo AS classe_ciclo,
         (SELECT count(*)::int FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'activa') AS total_alunos,
         (SELECT us.nome FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
          WHERE p.id = t.director_turma_id) AS director_turma_nome
  FROM turmas t
  JOIN classes c ON c.id = t.classe_id
  JOIN classes_catalogo cc ON cc.codigo = c.codigo
  LEFT JOIN cursos cu ON cu.id = t.curso_id`;

/** Coluna da autorização para criar turmas de cada subdirector. */
const AUTORIZACAO = { subdirector_pedagogico: 'subpedagogico_cria_turmas', subdirector_administrativo: 'subadministrativo_cria_turmas' };

/**
 * O SQL das turmas (Fase 3): a turma com a avaliação da classe, os alunos, as atribuições de professores
 * (RF20), a área do professor, o ranking e a distribuição. As mesmas consultas servem fora e dentro de uma
 * transacção, e (ConsultasTurmas.de) sobre qualquer executor: os outros módulos lêem a turma acessível e
 * as disciplinas do plano por aqui. Responsabilidade única: só ler e gravar.
 */
export class ConsultasTurmas {
  #q;
  #cliente;

  /**
   * @param {(sql: string, parametros?: any[], nome?: string) => Promise<any[]>} q  com nome, a consulta fica preparada
   * @param {any} [cliente]  o cliente da transacção (para a auditoria)
   */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /** Sobre uma ligação ou um cliente de transacção já aberto (para os módulos ainda não migrados). */
  static de(bd) {
    return new ConsultasTurmas(async (sql, p, nome) => (await (nome ? consultaPreparada(bd, nome, sql, p) : bd.query(sql, p))).rows, bd);
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p, nome) { return (await this.#q(sql, p, nome))[0] ?? null; }

  /** Para util/sql (inserir, actualizar), que pedem um executor com query(). */
  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  // ---------------------------------------------------------------------- Turma

  turmaDaEscola(turmaId, escolaId) {
    return this.#um(`${SQL_TURMA} WHERE t.id = $1 AND t.escola_id = $2`, [turmaId, escolaId], 'turmas.acessivel');
  }

  async disciplinasDoProfessorNaTurma(turmaId, professorId) {
    return (await this.#q('SELECT disciplina_id FROM atribuicoes WHERE turma_id = $1 AND professor_id = $2', [turmaId, professorId],
      'turmas.disciplinas-professor')).map((r) => r.disciplina_id);
  }

  turma(turmaId) { return this.#um(`${SQL_TURMA} WHERE t.id = $1`, [turmaId]); }

  /** A turma bloqueada para alterar (só numa transacção). */
  turmaParaAlterar(turmaId, escolaId) {
    return this.#um(`${SQL_TURMA} WHERE t.id = $1 AND t.escola_id = $2 FOR UPDATE OF t`, [turmaId, escolaId]);
  }

  /** Turmas do ano pedido (ou do activo); o professor só vê as que lecciona ou dirige. */
  listar(escolaId, { anoLectivo, classe, turno, professorId }) {
    const p = [escolaId];
    const filtros = ['t.escola_id = $1'];
    if (anoLectivo) { p.push(anoLectivo); filtros.push(`t.ano_lectivo_id = $${p.length}`); }
    else filtros.push('t.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo)');
    if (classe) { p.push(classe); filtros.push(`t.classe_id = $${p.length}`); }
    if (turno) { p.push(turno); filtros.push(`t.turno = $${p.length}`); }
    if (professorId) {
      p.push(professorId);
      filtros.push(`(t.director_turma_id = $${p.length}
                     OR EXISTS (SELECT 1 FROM atribuicoes a WHERE a.turma_id = t.id AND a.professor_id = $${p.length}))`);
    }
    return this.#q(`${SQL_TURMA} WHERE ${filtros.join(' AND ')} ORDER BY cc.ordem, t.nome, t.turno`, p);
  }

  alunosActivos(turmaId) {
    return this.#q(`
      SELECT a.id, a.numero_processo, a.nome, m.id AS matricula
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [turmaId]);
  }

  classe(classeId, escolaId) { return this.#um('SELECT * FROM classes WHERE id = $1 AND escola_id = $2', [classeId, escolaId]); }
  curso(cursoId, escolaId) { return this.#um('SELECT * FROM cursos WHERE id = $1 AND escola_id = $2', [cursoId, escolaId]); }

  /** Estado da conta do professor desta escola (null se não for desta escola). */
  async estadoDoProfessor(professorId, escolaId) {
    return (await this.#um(`
      SELECT us.estado FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE p.id = $1 AND p.escola_id = $2`, [professorId, escolaId]))?.estado ?? null;
  }

  /** O director autorizou este perfil de subdirector a criar turmas? (outros perfis: true) */
  async podeCriarTurmas(perfil, escolaId) {
    const coluna = AUTORIZACAO[perfil];
    if (!coluna) return true;
    return Boolean((await this.#um(`SELECT ${coluna} AS sim FROM escolas WHERE id = $1`, [escolaId]))?.sim);
  }

  inserirTurma(dados) { return inserir(this.#executor, 'turmas', dados); }
  actualizarTurma(id, escolaId, dados) { return actualizar(this.#executor, 'turmas', { id, escolaId }, dados); }

  // ---------------------------------------------------------------------- Plano e atribuições (RF20)

  /** Disciplinas do plano curricular da turma (com a marca de disciplina-chave). */
  disciplinasDoPlano(classeId, cursoId) {
    return this.#q(`
      SELECT d.id, d.sigla, d.nome, pd.chave
      FROM planos_curriculares p
      JOIN plano_disciplinas pd ON pd.plano_id = p.id
      JOIN disciplinas d ON d.id = pd.disciplina_id
      WHERE p.classe_id = $1 AND p.curso_id IS NOT DISTINCT FROM $2
      ORDER BY pd.chave DESC, d.nome`, [classeId, cursoId], 'turmas.disciplinas');
  }

  atribuicoesDaTurma(turmaId) {
    return this.#q(`
      SELECT a.disciplina_id AS disciplina, d.sigla, a.professor_id AS professor, us.nome AS professor_nome
      FROM atribuicoes a JOIN disciplinas d ON d.id = a.disciplina_id
      JOIN professores p ON p.id = a.professor_id JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE a.turma_id = $1 ORDER BY d.nome`, [turmaId]);
  }

  async coordenaCurso(cursoId, utilizadorId) {
    return (await this.#q('SELECT 1 FROM cursos WHERE id = $1 AND coordenador_id = $2', [cursoId, utilizadorId])).length > 0;
  }

  async cursosCoordenados(escolaId, utilizadorId) {
    return (await this.#q('SELECT id FROM cursos WHERE escola_id = $1 AND coordenador_id = $2', [escolaId, utilizadorId])).map((r) => r.id);
  }

  atribuicoesSimples(turmaId) {
    return this.#q('SELECT disciplina_id, professor_id FROM atribuicoes WHERE turma_id = $1', [turmaId]);
  }

  /** Troca as atribuições da turma (só numa transacção). */
  async substituirAtribuicoes(escolaId, turmaId, lista) {
    await this.#q('DELETE FROM atribuicoes WHERE turma_id = $1', [turmaId]);
    for (const a of lista) {
      await inserir(this.#executor, 'atribuicoes', { escola_id: escolaId, turma_id: turmaId, disciplina_id: a.disciplina, professor_id: a.professor });
    }
  }

  /**
   * Depois de mudar as atribuições: as aulas do horário passam para o novo professor. Saem as das disciplinas sem
   * professor e as que o poriam em duas turmas à mesma hora; a página «Horário» avisa que é preciso gerar de novo.
   */
  async sincronizarAulas(turmaId) {
    await this.#q(`DELETE FROM aulas a WHERE a.turma_id = $1
                   AND NOT EXISTS (SELECT 1 FROM atribuicoes t WHERE t.turma_id = a.turma_id AND t.disciplina_id = a.disciplina_id)`, [turmaId]);
    await this.#q(`DELETE FROM aulas a USING atribuicoes t, aulas o
                   WHERE a.turma_id = $1 AND t.turma_id = a.turma_id AND t.disciplina_id = a.disciplina_id AND a.professor_id <> t.professor_id
                     AND o.professor_id = t.professor_id AND o.turma_id <> a.turma_id AND o.ano_lectivo_id = a.ano_lectivo_id
                     AND o.periodo = a.periodo AND o.dia = a.dia AND o.tempo = a.tempo`, [turmaId]);
    await this.#q(`UPDATE aulas a SET professor_id = t.professor_id FROM atribuicoes t
                   WHERE a.turma_id = $1 AND t.turma_id = a.turma_id AND t.disciplina_id = a.disciplina_id AND a.professor_id <> t.professor_id`,
    [turmaId]);
  }

  /** A turma mudou de turno: o horário que tinha deixa de servir. */
  apagarAulas(turmaId) { return this.#q('DELETE FROM aulas WHERE turma_id = $1', [turmaId]); }

  // ---------------------------------------------------------------------- Área do professor

  fichaDoProfessor(professorId, escolaId) {
    return this.#um('SELECT numero_agente, habilitacoes FROM professores WHERE id = $1 AND escola_id = $2', [professorId, escolaId]);
  }

  disciplinasDoProfessor(professorId, escolaId) {
    return this.#q(`
      SELECT a.turma_id, d.id, d.sigla, d.nome
      FROM atribuicoes a JOIN disciplinas d ON d.id = a.disciplina_id
      WHERE a.professor_id = $1 AND a.escola_id = $2 ORDER BY d.nome`, [professorId, escolaId]);
  }

  classesDasTurmas(escolaId, ids) {
    return this.#q(`
      SELECT t.id, c.codigo, cc.designacao, cc.ordem
      FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
      WHERE t.escola_id = $1 AND t.id = ANY($2::uuid[])`, [escolaId, ids]);
  }

  /** Cada trimestre de cada turma: aberto (aceita notas) e publicado (pauta publicada). */
  trimestresDasTurmas(escolaId, ids) {
    return this.#q(`
      SELECT t.id AS turma_id, tr.numero, trimestre_aberto(tr.ano_lectivo_id, tr.numero, t.id) AS aberto,
             EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = t.id AND p.trimestre = tr.numero) AS publicado
      FROM turmas t JOIN trimestres tr ON tr.ano_lectivo_id = t.ano_lectivo_id
      WHERE t.escola_id = $1 AND t.id = ANY($2::uuid[]) ORDER BY tr.numero`, [escolaId, ids]);
  }

  /** Nos trimestres abertos e não publicados, quantos alunos activos ainda não têm a MT em cada disciplina do professor. */
  mediasPorLancar(professorId, escolaId, ids) {
    return this.#q(`
      SELECT a.turma_id, a.disciplina_id, tr.numero AS trimestre, tr.fim,
             (SELECT count(*)::int FROM matriculas m WHERE m.turma_id = a.turma_id AND m.estado = 'activa') AS alunos,
             (SELECT count(*)::int FROM notas n JOIN matriculas m ON m.id = n.matricula_id AND m.estado = 'activa'
              WHERE m.turma_id = a.turma_id AND n.disciplina_id = a.disciplina_id AND n.trimestre = tr.numero
                AND n.mt IS NOT NULL) AS com_media
      FROM atribuicoes a
      JOIN turmas t ON t.id = a.turma_id
      JOIN trimestres tr ON tr.ano_lectivo_id = t.ano_lectivo_id AND trimestre_aberto(tr.ano_lectivo_id, tr.numero, t.id)
      WHERE a.professor_id = $1 AND a.escola_id = $2 AND a.turma_id = ANY($3::uuid[])
        AND NOT EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = a.turma_id AND p.trimestre = tr.numero)
      ORDER BY tr.fim, a.turma_id`, [professorId, escolaId, ids]);
  }

  // ---------------------------------------------------------------------- Ranking

  async trimestresComMedias(turmaId) {
    return (await this.#q(`
      SELECT DISTINCT n.trimestre FROM notas n JOIN matriculas m ON m.id = n.matricula_id
      WHERE m.turma_id = $1 AND m.estado = 'activa' AND n.mt IS NOT NULL ORDER BY n.trimestre`, [turmaId])).map((r) => r.trimestre);
  }

  /** Média das MT de cada aluno activo no trimestre (só quem tem pelo menos uma), da maior para a menor. */
  mediasDosAlunos(turmaId, trimestre) {
    return this.#q(`
      SELECT a.id, a.nome, a.numero_processo, avg(n.mt) AS media, count(n.mt)::int AS disciplinas
      FROM matriculas m
      JOIN alunos a ON a.id = m.aluno_id
      JOIN notas n ON n.matricula_id = m.id AND n.trimestre = $2 AND n.mt IS NOT NULL
      WHERE m.turma_id = $1 AND m.estado = 'activa'
      GROUP BY a.id, a.nome, a.numero_processo
      ORDER BY avg(n.mt) DESC, a.nome`, [turmaId, trimestre]);
  }

  // ---------------------------------------------------------------------- Distribuição

  /** Disciplinas do plano de cada turma, com a carga semanal e o professor atribuído. */
  planoDasTurmas(ids) {
    return this.#q(`
      SELECT t.id AS turma, d.id, d.sigla, d.nome, pd.chave, pd.carga_horaria_semanal AS carga, a.professor_id AS professor
      FROM turmas t
      JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
      JOIN plano_disciplinas pd ON pd.plano_id = p.id
      JOIN disciplinas d ON d.id = pd.disciplina_id
      LEFT JOIN atribuicoes a ON a.turma_id = t.id AND a.disciplina_id = d.id
      WHERE t.id = ANY($1) ORDER BY d.nome`, [ids]);
  }

  professoresComDisciplinas(escolaId) {
    return this.#q(`
      SELECT p.id, us.nome, us.estado,
             coalesce((SELECT array_agg(pd.disciplina_id::text) FROM professor_disciplinas pd WHERE pd.professor_id = p.id), '{}') AS disciplinas
      FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE p.escola_id = $1 ORDER BY us.nome`, [escolaId]);
  }
}

/**
 * Repositório das turmas (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioTurmas extends RepositorioBase {
  #consultas = new ConsultasTurmas((sql, p, nome) => this.todos(sql, p, nome));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasTurmas) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasTurmas(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
