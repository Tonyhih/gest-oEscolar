import { RepositorioBase } from './RepositorioBase.js';
import { actualizar, inserir, paginar } from '../util/sql.js';
import { SQL_DESIGNACAO_TURMA, SQL_ESTADO_ACESSO } from './sqlPartilhado.js';

// Pesquisa sem distinguir acentos nem maiúsculas: «joao» encontra «João»
// (as maiúsculas acentuadas também, para não depender da configuração regional da base de dados)
const COM = 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ';
const SEM = 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc';
const SEM_ACENTOS = (expr) => `translate(lower(${expr}), '${COM}', '${SEM}')`;
/** % e _ escritos na pesquisa são letras, não «qualquer coisa». */
const literal = (t) => t.replace(/[\\%_]/g, '\\$&');

const SQL_PROFESSOR = `
  SELECT p.id, p.utilizador_id AS utilizador, u.nome, u.email, u.estado, p.numero_agente, p.habilitacoes,
         coalesce((SELECT array_agg(pd.disciplina_id::text) FROM professor_disciplinas pd WHERE pd.professor_id = p.id), '{}')
           AS disciplinas
  FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id`;

/**
 * O SQL das pessoas da escola (Fase 3): alunos (RF15, RF17), encarregados (RF16) e professores (RF18). As
 * mesmas consultas servem fora e dentro de uma transacção e (ConsultasPessoas.de) sobre qualquer executor:
 * as matrículas, os acessos, os documentos e o histórico usam a ficha do aluno e o encarregado por telefone.
 * Responsabilidade única: só ler e gravar; as regras estão no domínio (Aluno, Encarregado).
 */
export class ConsultasPessoas {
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

  /** Sobre uma ligação ou um cliente de transacção já aberto. */
  static de(bd) { return new ConsultasPessoas(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** Para util/sql (inserir, actualizar, paginar), que pedem um executor com query(). */
  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  // ---------------------------------------------------------------------- Alunos

  /** Página de alunos; cada palavra da pesquisa pode estar em qualquer parte do nome, ou no n.º de processo. */
  pesquisarAlunos(escolaId, { pesquisa, turma, pagina, limite }) {
    const p = [escolaId];
    const filtros = ['a.escola_id = $1'];
    if (pesquisa) {
      const como = (t) => { p.push(`%${literal(t)}%`); return SEM_ACENTOS(`$${p.length}`); };
      const palavras = pesquisa.split(/\s+/).filter(Boolean).slice(0, 8);
      const noNome = palavras.map((w) => `${SEM_ACENTOS('a.nome')} LIKE ${como(w)}`).join(' AND ');
      filtros.push(`((${noNome}) OR lower(a.numero_processo) LIKE ${como(pesquisa)})`);
    }
    if (turma) { p.push(turma); filtros.push(`m.turma_id = $${p.length}`); }
    return paginar(this.#executor, `
      SELECT a.id, a.numero_processo, a.nome, a.estado, ${SQL_DESIGNACAO_TURMA} AS turma, t.id AS turma_id
      FROM alunos a
      LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
        AND m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = a.escola_id AND activo)
      LEFT JOIN turmas t ON t.id = m.turma_id
      LEFT JOIN classes c ON c.id = t.classe_id
      LEFT JOIN classes_catalogo cc ON cc.codigo = c.codigo
      WHERE ${filtros.join(' AND ')}
      ORDER BY a.nome`, p, { pagina, limite });
  }

  /** A ficha do aluno com os encarregados, as turmas e as matrículas. */
  fichaDoAluno(id, escolaId) {
    return this.#um(`
      SELECT a.*, a.utilizador_id IS NOT NULL AS acesso_portal,
             coalesce((SELECT json_agg(json_build_object(
                         'encarregado', json_build_object('id', e.id, 'nome', e.nome, 'telefone', e.telefone, 'email', e.email,
                                                          'acessoPortal', e.utilizador_id IS NOT NULL,
                                                          'estadoAcesso', ${SQL_ESTADO_ACESSO('e')}),
                         'parentesco', ae.parentesco, 'principal', ae.principal) ORDER BY ae.principal DESC, e.nome)
                       FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
                       WHERE ae.aluno_id = a.id), '[]') AS encarregados,
             coalesce((SELECT array_agg(m.turma_id::text) FROM matriculas m WHERE m.aluno_id = a.id), '{}') AS turmas,
             coalesce((SELECT json_agg(json_build_object(
                         'id', m.id, 'turma', m.turma_id, 'turmaDesignacao', ${SQL_DESIGNACAO_TURMA},
                         'anoLectivo', al.id, 'anoLectivoDesignacao', al.designacao, 'tipo', m.tipo, 'estado', m.estado,
                         'classe', c.codigo, 'ramo', c.ramo)
                         ORDER BY al.designacao DESC, m.criado_em DESC)
                       FROM matriculas m
                       JOIN turmas t ON t.id = m.turma_id
                       JOIN classes c ON c.id = t.classe_id
                       JOIN classes_catalogo cc ON cc.codigo = c.codigo
                       JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
                       WHERE m.aluno_id = a.id), '[]') AS matriculas
      FROM alunos a WHERE a.id = $1 AND a.escola_id = $2`, [id, escolaId]);
  }

  aluno(id, escolaId) { return this.#um('SELECT * FROM alunos WHERE id = $1 AND escola_id = $2', [id, escolaId]); }

  /** Código da escola e quantos alunos tem, para o número de processo seguinte. */
  codigoEAlunosDaEscola(escolaId) {
    return this.#um('SELECT e.codigo, (SELECT count(*)::int FROM alunos WHERE escola_id = e.id) AS n FROM escolas e WHERE e.id = $1', [escolaId]);
  }

  inserirAluno(dados) { return inserir(this.#executor, 'alunos', dados); }
  actualizarAluno(id, escolaId, dados) { return actualizar(this.#executor, 'alunos', { id, escolaId }, dados); }

  /** Troca os encarregados do aluno (só numa transacção). `linhas` já em snake_case. */
  async substituirEncarregadosDoAluno(alunoId, linhas) {
    await this.#q('DELETE FROM aluno_encarregados WHERE aluno_id = $1', [alunoId]);
    for (const l of linhas) await inserir(this.#executor, 'aluno_encarregados', l);
  }

  ligarEncarregado(linha) { return inserir(this.#executor, 'aluno_encarregados', linha); }

  // ---------------------------------------------------------------------- Encarregados

  /** O encarregado da escola com este número normalizado (o que já tem conta, senão o mais antigo). */
  encarregadoPorTelefoneNormalizado(escolaId, telefone) {
    return this.#um(`
      SELECT * FROM encarregados WHERE escola_id = $1 AND telefone_normalizado = $2
      ORDER BY utilizador_id IS NULL, criado_em LIMIT 1`, [escolaId, telefone]);
  }

  pesquisarEncarregados(escolaId, pesquisa) {
    const p = [escolaId];
    let filtro = '';
    if (pesquisa) { p.push(`%${literal(pesquisa.toLowerCase())}%`); filtro = 'AND (lower(nome) LIKE $2 OR telefone LIKE $2)'; }
    return this.#q(`SELECT * FROM encarregados WHERE escola_id = $1 ${filtro} ORDER BY nome LIMIT 50`, p);
  }

  inserirEncarregado(linha) { return inserir(this.#executor, 'encarregados', linha); }

  // ---------------------------------------------------------------------- Professores

  professores(escolaId) { return this.#q(`${SQL_PROFESSOR} WHERE p.escola_id = $1 ORDER BY u.nome`, [escolaId]); }
  professor(id) { return this.#um(`${SQL_PROFESSOR} WHERE p.id = $1`, [id]); }

  async perfilDoUtilizador(utilizadorId, escolaId) {
    return (await this.#um('SELECT perfil FROM utilizadores WHERE id = $1 AND escola_id = $2', [utilizadorId, escolaId]))?.perfil ?? null;
  }

  async temFichaDeProfessor(utilizadorId) {
    return (await this.#q('SELECT 1 FROM professores WHERE utilizador_id = $1', [utilizadorId])).length > 0;
  }

  inserirProfessor(dados) { return inserir(this.#executor, 'professores', dados); }
  actualizarProfessor(id, escolaId, dados) { return actualizar(this.#executor, 'professores', { id, escolaId }, dados); }

  /** Troca as disciplinas que o professor lecciona (só numa transacção). */
  async substituirDisciplinasDoProfessor(escolaId, professorId, disciplinas) {
    await this.#q('DELETE FROM professor_disciplinas WHERE professor_id = $1', [professorId]);
    for (const d of new Set(disciplinas)) {
      await inserir(this.#executor, 'professor_disciplinas', { escola_id: escolaId, professor_id: professorId, disciplina_id: d });
    }
  }
}

/**
 * Repositório das pessoas da escola (Fase 3). Princípio: responsabilidade única (só persistência) e
 * substituição de Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioPessoas extends RepositorioBase {
  #consultas = new ConsultasPessoas((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasPessoas) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasPessoas(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
