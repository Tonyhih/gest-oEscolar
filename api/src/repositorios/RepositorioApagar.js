import { RepositorioBase } from './RepositorioBase.js';

/** O registo ainda é usado noutra tabela (chave estrangeira, erro 23503 do PostgreSQL). */
export class RegistoEmUso extends Error {
  constructor(tabela) {
    super(`Registo em uso em ${tabela ?? '?'}.`);
    this.tabela = tabela;
  }
}

/** Traduz o erro de chave estrangeira do PostgreSQL; os outros passam como estão. */
function traduzir(e) {
  if (e?.code !== '23503') return e;
  // A mensagem diz que tabela ainda usa o registo: «… violates foreign key constraint "…" on table "notas"»
  return new RegistoEmUso((String(e.message).match(/on table "(\w+)"\s*$/) ?? [])[1] ?? e.table);
}

const NOME_CLASSE = `SELECT c.*, cc.designacao AS nome_catalogo FROM classes c JOIN classes_catalogo cc ON cc.codigo = c.codigo`;

/**
 * O SQL para apagar o que se criou nos painéis da direcção (Fase 3): ler o registo, contar o que o usa e
 * apagá-lo com a configuração que só existe por causa dele. Responsabilidade única: só ler e gravar.
 */
export class ConsultasApagar {
  #q;
  #cliente;

  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0]; }
  async #contar(sql, p) { return (await this.#q(sql, p))[0].n; }

  turma(id, escolaId) { return this.#um(`SELECT * FROM turmas WHERE id = $1 AND escola_id = $2`, [id, escolaId]); }
  alunosDaTurma(id) { return this.#contar(`SELECT count(*)::int AS n FROM matriculas WHERE turma_id = $1`, [id]); }
  /** A turma e a configuração dela: professores das disciplinas, horário e datas das provas. */
  async apagarTurma(id) {
    for (const tabela of ['aulas', 'atribuicoes', 'datas_provas']) await this.#q(`DELETE FROM ${tabela} WHERE turma_id = $1`, [id]);
    await this.#q(`DELETE FROM turmas WHERE id = $1`, [id]);
  }

  utilizador(id, escolaId) { return this.#um(`SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2`, [id, escolaId]); }
  professorDaConta(id) { return this.#um(`SELECT id FROM professores WHERE utilizador_id = $1`, [id]); }
  turmasDoProfessor(professorId) {
    return this.#contar(`SELECT count(DISTINCT turma_id)::int AS n FROM atribuicoes WHERE professor_id = $1`, [professorId]);
  }
  turmasDirigidas(professorId) { return this.#contar(`SELECT count(*)::int AS n FROM turmas WHERE director_turma_id = $1`, [professorId]); }
  async apagarConta(id, professorId) {
    if (professorId) {
      await this.#q(`DELETE FROM professor_disciplinas WHERE professor_id = $1`, [professorId]);
      await this.#q(`DELETE FROM professores WHERE id = $1`, [professorId]);
    }
    await this.#q(`DELETE FROM utilizadores WHERE id = $1`, [id]);
  }

  ano(id, escolaId) { return this.#um(`SELECT * FROM anos_lectivos WHERE id = $1 AND escola_id = $2`, [id, escolaId]); }
  turmasDoAno(id) { return this.#contar(`SELECT count(*)::int AS n FROM turmas WHERE ano_lectivo_id = $1`, [id]); }
  async apagarAno(id) {
    await this.#q(`DELETE FROM trimestres WHERE ano_lectivo_id = $1`, [id]);
    await this.#q(`DELETE FROM anos_lectivos WHERE id = $1`, [id]);
  }

  classe(id, escolaId) { return this.#um(`${NOME_CLASSE} WHERE c.id = $1 AND c.escola_id = $2`, [id, escolaId]); }
  turmasDaClasse(id) { return this.#contar(`SELECT count(*)::int AS n FROM turmas WHERE classe_id = $1`, [id]); }
  async apagarClasse(id) {
    await this.#q(`DELETE FROM planos_curriculares WHERE classe_id = $1`, [id]); // as disciplinas do plano vão com ele
    await this.#q(`DELETE FROM classes WHERE id = $1`, [id]);
  }

  curso(id, escolaId) { return this.#um(`SELECT * FROM cursos WHERE id = $1 AND escola_id = $2`, [id, escolaId]); }
  turmasDoCurso(id) { return this.#contar(`SELECT count(*)::int AS n FROM turmas WHERE curso_id = $1`, [id]); }
  async apagarCurso(id) {
    await this.#q(`DELETE FROM planos_curriculares WHERE curso_id = $1`, [id]);
    await this.#q(`DELETE FROM cursos WHERE id = $1`, [id]);
  }

  disciplina(id, escolaId) { return this.#um(`SELECT * FROM disciplinas WHERE id = $1 AND escola_id = $2`, [id, escolaId]); }
  planosDaDisciplina(id) { return this.#contar(`SELECT count(*)::int AS n FROM plano_disciplinas WHERE disciplina_id = $1`, [id]); }
  async apagarDisciplina(id) {
    await this.#q(`DELETE FROM professor_disciplinas WHERE disciplina_id = $1`, [id]);
    await this.#q(`DELETE FROM disciplinas WHERE id = $1`, [id]);
  }

  plano(id, escolaId) {
    return this.#um(`SELECT p.*, cc.designacao AS classe_nome, cu.sigla AS curso_sigla FROM planos_curriculares p
                          JOIN classes c ON c.id = p.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
                          LEFT JOIN cursos cu ON cu.id = p.curso_id WHERE p.id = $1 AND p.escola_id = $2`, [id, escolaId]);
  }
  turmasDoPlano(classeId, cursoId) {
    return this.#contar(`SELECT count(*)::int AS n FROM turmas WHERE classe_id = $1 AND curso_id IS NOT DISTINCT FROM $2`, [classeId, cursoId]);
  }
  disciplinasDoPlano(id) { return this.#q(`SELECT disciplina_id, chave, carga_horaria_semanal FROM plano_disciplinas WHERE plano_id = $1`, [id]); }
  async apagarPlano(id) { await this.#q(`DELETE FROM planos_curriculares WHERE id = $1`, [id]); }

  rubrica(id, escolaId) { return this.#um(`SELECT * FROM rubricas WHERE id = $1 AND escola_id = $2`, [id, escolaId]); }
  cobrancasDaRubrica(id) { return this.#contar(`SELECT count(*)::int AS n FROM cobrancas WHERE rubrica_id = $1`, [id]); }
  async apagarRubrica(id) { await this.#q(`DELETE FROM rubricas WHERE id = $1`, [id]); }
}

/**
 * Repositório das eliminações (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase). O erro de chave estrangeira sai como RegistoEmUso, sem detalhes do PostgreSQL.
 */
export class RepositorioApagar extends RepositorioBase {
  #consultas = new ConsultasApagar((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasApagar) => Promise<any>} fn */
  async emTransaccao(fn) {
    try {
      return await this.transaccao((cliente, eventos) => fn(new ConsultasApagar(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
    } catch (e) {
      throw traduzir(e);
    }
  }
}
