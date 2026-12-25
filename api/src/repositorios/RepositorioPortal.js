import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

/**
 * O SQL do portal do encarregado e do aluno (Fase 3, RF50, RF51): as contas do portal, os alunos a que a
 * conta tem acesso e só o que a escola já publicou de cada matrícula (MT, notas finais, faltas, descritivas,
 * estágio). As mesmas consultas servem fora e dentro de uma transacção e (ConsultasPortal.de) sobre
 * qualquer executor. Responsabilidade única: só ler e gravar.
 */
export class ConsultasPortal {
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
  static de(bd) { return new ConsultasPortal(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // ---------------------------------------------------------------------- Contas do portal

  encarregadoParaAlterar(id, escolaId) { return this.#um('SELECT * FROM encarregados WHERE id = $1 AND escola_id = $2 FOR UPDATE', [id, escolaId]); }
  alunoParaAlterar(id, escolaId) { return this.#um('SELECT * FROM alunos WHERE id = $1 AND escola_id = $2 FOR UPDATE', [id, escolaId]); }

  /** Conta do portal com a palavra-passe gerada, ainda por usar. */
  inserirConta({ escolaId, nome, email, perfil, hash }) {
    return this.#um(`
      INSERT INTO utilizadores (escola_id, nome, email, perfil, palavra_passe_hash, trocar_palavra_passe)
      VALUES ($1, $2, $3, $4, $5, true) RETURNING id, nome, email, perfil, estado`, [escolaId, nome, email, perfil, hash]);
  }

  ligarEncarregadoAConta(encarregadoId, utilizadorId, email) {
    return this.#q('UPDATE encarregados SET utilizador_id = $2, email = coalesce(email, $3) WHERE id = $1', [encarregadoId, utilizadorId, email]);
  }

  ligarAlunoAConta(alunoId, utilizadorId) { return this.#q('UPDATE alunos SET utilizador_id = $2 WHERE id = $1', [alunoId, utilizadorId]); }

  // ---------------------------------------------------------------------- Alunos da conta

  /** Os educandos activos do encarregado, ou o próprio aluno. */
  alunosDaConta(utilizadorId, ehEncarregado) {
    return this.#q(ehEncarregado
      ? `SELECT a.id, a.nome, a.numero_processo FROM alunos a
         JOIN aluno_encarregados ae ON ae.aluno_id = a.id
         JOIN encarregados e ON e.id = ae.encarregado_id
         WHERE e.utilizador_id = $1 AND a.estado = 'activo' ORDER BY a.nome`
      : 'SELECT a.id, a.nome, a.numero_processo FROM alunos a WHERE a.utilizador_id = $1', [utilizadorId]);
  }

  /** A matrícula activa do aluno (do ano activo primeiro). */
  matriculaActiva(alunoId) {
    return this.#um(`
      SELECT m.id, m.turma_id, al.designacao AS ano, al.id AS ano_id, al.activo AS ano_activo
      FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
      WHERE m.aluno_id = $1 AND m.estado = 'activa' ORDER BY al.activo DESC, al.designacao DESC LIMIT 1`, [alunoId]);
  }

  /** Faltas uma a uma (as mais recentes primeiro), para o encarregado saber quando foram. */
  faltasUmaAUma(matriculaId) {
    return this.#q(`
      SELECT f.id, f.data, f.trimestre, f.estado, f.tipo, f.ocorrencia, f.motivo, d.sigla, d.nome AS disciplina
      FROM faltas f JOIN disciplinas d ON d.id = f.disciplina_id
      WHERE f.matricula_id = $1 AND f.estado <> 'anulada' ORDER BY f.data DESC, d.nome LIMIT 200`, [matriculaId]);
  }

  /** Contactos da escola, como pagar, e as duas regras do portal (propinas para o aluno, limite de faltas). */
  escolaDoPortal(escolaId) {
    return this.#um(`
      SELECT nome, telefone, email_contacto, morada, horario_atendimento, instrucoes_pagamento, propinas_no_portal_aluno, limite_aviso_faltas
      FROM escolas WHERE id = $1`, [escolaId]);
  }

  async propinasNoPortalAluno(escolaId) {
    return Boolean((await this.#um('SELECT propinas_no_portal_aluno AS sim FROM escolas WHERE id = $1', [escolaId]))?.sim);
  }

  trimestresDoAno(anoId) {
    return this.#q(`SELECT numero, inicio <= current_date AS comecou, fim >= current_date AS por_acabar
                    FROM trimestres WHERE ano_lectivo_id = $1 ORDER BY numero`, [anoId]);
  }

  // ---------------------------------------------------------------------- Resumo de uma matrícula

  turmaDoResumo(turmaId) {
    return this.#um(`
      SELECT t.*, ${SQL_DESIGNACAO_TURMA} AS designacao_curta, c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas,
             c.classe_de_exame, c.avaliacao_qualitativa, c.apenas_estagio, c.escala_maxima, c.ramo AS ramo_classe,
             us.nome AS director_turma
      FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
      LEFT JOIN professores p ON p.id = t.director_turma_id LEFT JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE t.id = $1`, [turmaId]);
  }

  async trimestresPublicados(turmaId) {
    return (await this.#q('SELECT trimestre FROM publicacoes WHERE turma_id = $1 ORDER BY trimestre', [turmaId])).map((r) => r.trimestre);
  }

  /** A acta do conselho de notas da turma está fechada? (não, se nunca se abriu ou se foi reaberta) */
  async conselhoFechado(turmaId) {
    return Boolean(await this.#um("SELECT 1 AS sim FROM conselhos_notas WHERE turma_id = $1 AND estado = 'fechado'", [turmaId]));
  }

  /** Faltas registadas por disciplina e trimestre (não dependem da publicação). */
  faltasPorDisciplina(matriculaId) {
    return this.#q(`
      SELECT d.sigla, d.nome, f.trimestre,
             count(*) FILTER (WHERE f.estado = 'justificada')::int AS justificadas,
             count(*) FILTER (WHERE f.estado = 'injustificada')::int AS injustificadas,
             count(*) FILTER (WHERE f.tipo = 'disciplinar')::int AS disciplinares
      FROM faltas f JOIN disciplinas d ON d.id = f.disciplina_id
      WHERE f.matricula_id = $1 AND f.estado <> 'anulada'
      GROUP BY d.sigla, d.nome, f.trimestre ORDER BY d.nome, f.trimestre`, [matriculaId]);
  }

  descritivasPublicadas(matriculaId, publicados) {
    return this.#q(`SELECT trimestre, texto FROM avaliacoes_descritivas
                    WHERE matricula_id = $1 AND trimestre = ANY($2::int[]) ORDER BY trimestre`, [matriculaId, publicados]);
  }

  estagio(matriculaId) {
    return this.#um('SELECT entidade, estado, nota, tfc_tema, tfc_nota, curso_concluido FROM estagios WHERE matricula_id = $1', [matriculaId]);
  }

  /**
   * As notas (ACs, MAC, provas, MT) só dos trimestres publicados: as do professor ou, com `comVotos`, as que
   * ficaram depois do conselho de notas.
   */
  notasPublicadas(matriculaId, publicados, { comVotos = true } = {}) {
    return this.#q(`SELECT disciplina_id, trimestre, ac1, ac2, ac3, ac4, ac5, mac, npp, npt, mt, so_mac FROM ${comVotos ? 'v_notas_votadas' : 'notas'}
                    WHERE matricula_id = $1 AND trimestre = ANY($2::int[])`, [matriculaId, publicados]);
  }

  /** Sem os votos (`comVotos: false`), a nota final é a calculada das notas do professor. */
  resultadosFinais(matriculaId, { comVotos = true } = {}) {
    return this.#q(`SELECT disciplina_id, ${comVotos ? 'nota_final' : 'nota_calculada AS nota_final'}, exame FROM v_resultados_disciplina WHERE matricula_id = $1`, [matriculaId]);
  }
}

/**
 * Repositório do portal (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioPortal extends RepositorioBase {
  #consultas = new ConsultasPortal((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasPortal) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasPortal(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
