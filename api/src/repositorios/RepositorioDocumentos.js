import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

/**
 * O SQL dos documentos oficiais (Fase 3): as leituras do termo de frequência e do certificado, as matrículas
 * das declarações e a tabela documentos (numeração, emissão e reimpressão). As mesmas consultas servem fora
 * e dentro de uma transacção. Responsabilidade única: só ler e gravar; as regras estão no domínio
 * (dominio/documentos) e nos casos de uso (aplicacao/documentos).
 */
export class ConsultasDocumentos {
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

  // ---------------------------------------------------------------------- Termo de frequência

  /** Matrículas do aluno (sem as anuladas), do ano mais recente para o mais antigo. */
  matriculasDoAluno(alunoId) {
    return this.#q(`
      SELECT m.* FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
      WHERE m.aluno_id = $1 AND m.estado <> 'anulada' ORDER BY al.designacao DESC`, [alunoId]);
  }

  /**
   * A turma de uma metade do termo, com a classe, o ano lectivo e o director de turma; para o termo técnico, o ramo,
   * se é só de estágio, o curso e o coordenador do curso.
   */
  turmaDoTermo(turmaId) {
    return this.#um(`
      SELECT t.*, c.codigo AS classe_codigo, c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas, c.classe_de_exame,
             c.ramo AS ramo_classe, c.apenas_estagio, cu.nome AS curso_nome, cu.ramo AS curso_ramo, uc.nome AS coordenador_curso,
             ${SQL_DESIGNACAO_TURMA} AS designacao_curta, al.designacao AS ano, us.nome AS dt
      FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
      JOIN anos_lectivos al ON al.id = t.ano_lectivo_id
      LEFT JOIN professores p ON p.id = t.director_turma_id LEFT JOIN utilizadores us ON us.id = p.utilizador_id
      LEFT JOIN cursos cu ON cu.id = t.curso_id LEFT JOIN utilizadores uc ON uc.id = cu.coordenador_id
      WHERE t.id = $1`, [turmaId]);
  }

  /** O estágio de uma matrícula, para a folha da 13.ª do termo técnico (entidade, tutor, professor, datas, notas). */
  estagioDaMatricula(matriculaId) {
    return this.#um(`
      SELECT e.entidade, e.orientador_entidade, us.nome AS professor_acompanhante, e.inicio, e.fim, e.nota,
             e.tfc_tema, e.tfc_juri, e.tfc_data_defesa, e.tfc_nota
      FROM estagios e LEFT JOIN professores p ON p.id = e.orientador_escola_id LEFT JOIN utilizadores us ON us.id = p.utilizador_id
      WHERE e.matricula_id = $1`, [matriculaId]);
  }

  /** As notas de exame de uma matrícula, com a disciplina (termo de exame). */
  examesDaMatricula(matriculaId) {
    return this.#q(`
      SELECT d.nome AS disciplina, x.nota, x.criado_em::date AS lancado_em FROM exames x JOIN disciplinas d ON d.id = x.disciplina_id
      WHERE x.matricula_id = $1 ORDER BY d.nome`, [matriculaId]);
  }

  /** Número do aluno na turma (ordem alfabética, sem as matrículas anuladas). */
  async numeroNaTurma(turmaId, matriculaId) {
    return (await this.#um(`
      SELECT n FROM (SELECT m.id, row_number() OVER (ORDER BY a.nome) AS n FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
                     WHERE m.turma_id = $1 AND m.estado <> 'anulada') x WHERE id = $2`, [turmaId, matriculaId]))?.n;
  }

  mtsDaMatricula(matriculaId) {
    return this.#q('SELECT disciplina_id, trimestre, mt FROM notas WHERE matricula_id = $1', [matriculaId]);
  }

  faltasDaMatricula(matriculaId) {
    return this.#q(`SELECT disciplina_id, trimestre, count(*)::int AS n FROM faltas WHERE matricula_id = $1 AND estado <> 'anulada'
                    GROUP BY disciplina_id, trimestre`, [matriculaId]);
  }

  resultadosDaMatricula(matriculaId) {
    return this.#q('SELECT disciplina_id, mfd, exame, nota_final, nota_minima_aprovacao FROM v_resultados_disciplina WHERE matricula_id = $1',
      [matriculaId]);
  }

  // ---------------------------------------------------------------------- Certificado

  /** A matrícula mais recente em cada classe do ciclo. */
  matriculasDoCiclo(alunoId, codigos) {
    return this.#q(`
      SELECT DISTINCT ON (c.codigo) c.codigo, m.id AS matricula, al.designacao AS ano, t.id AS turma_id
      FROM matriculas m
      JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
      JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
      WHERE m.aluno_id = $1 AND m.estado <> 'anulada' AND c.codigo = ANY($2::text[])
      ORDER BY c.codigo, al.designacao DESC`, [alunoId, codigos]);
  }

  notasFinaisDaMatricula(matriculaId) {
    return this.#q(`
      SELECT d.id, d.nome, v.nota_final FROM v_resultados_disciplina v JOIN disciplinas d ON d.id = v.disciplina_id
      WHERE v.matricula_id = $1`, [matriculaId]);
  }

  classeECursoDaTurma(turmaId) {
    return this.#um('SELECT classe_id, curso_id FROM turmas WHERE id = $1', [turmaId]);
  }

  /**
   * Curso do aluno: o da matrícula mais recente nas classes dadas (por omissão o II Ciclo, da 10.ª à 13.ª; na
   * Formação Profissional Básica, da 7.ª à 9.ª).
   */
  cursoDoAluno(alunoId, codigos = ['10', '11', '12', '13']) {
    return this.#um(`
      SELECT cu.id, cu.nome, cu.ramo FROM matriculas m
      JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id JOIN cursos cu ON cu.id = t.curso_id
      JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
      WHERE m.aluno_id = $1 AND m.estado <> 'anulada' AND c.codigo = ANY($2::text[])
      ORDER BY al.designacao DESC, c.codigo::int DESC LIMIT 1`, [alunoId, codigos]);
  }

  /** Componente de formação de cada disciplina, pelos planos curriculares das classes do ciclo (a classe mais alta primeiro). */
  async componentesDisciplinas(escolaId, codigos, cursoId) {
    const rows = await this.#q(`
      SELECT DISTINCT ON (pd.disciplina_id) pd.disciplina_id, pd.componente
      FROM planos_curriculares p JOIN classes c ON c.id = p.classe_id JOIN plano_disciplinas pd ON pd.plano_id = p.id
      WHERE p.escola_id = $1 AND c.codigo = ANY($2::text[]) AND pd.componente IS NOT NULL
        AND ($3::uuid IS NULL OR p.curso_id = $3 OR p.curso_id IS NULL)
      ORDER BY pd.disciplina_id, (p.curso_id = $3) DESC NULLS LAST, c.codigo::int DESC`, [escolaId, codigos, cursoId]);
    return new Map(rows.map((r) => [r.disciplina_id, r.componente]));
  }

  /**
   * Estágio curricular e prova de aptidão (no sistema, a nota do TFC) da matrícula mais recente com estágio. Com
   * classes, só as matrículas nessas classes (a Formação Profissional Básica não usa o estágio do técnico médio).
   */
  estagioDoAluno(alunoId, codigos = null) {
    return this.#um(`
      SELECT e.nota, e.tfc_nota, al.designacao AS ano FROM estagios e
      JOIN matriculas m ON m.id = e.matricula_id JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
      JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
      WHERE m.aluno_id = $1 AND m.estado <> 'anulada' AND ($2::text[] IS NULL OR c.codigo = ANY($2::text[]))
      ORDER BY al.designacao DESC LIMIT 1`, [alunoId, codigos]);
  }

  // ---------------------------------------------------------------------- Declarações

  /** Matrícula do aluno no ano pedido (ou a activa do ano lectivo activo). */
  matriculaDoAno(alunoId, anoLectivo) {
    return this.#um(`
      SELECT m.id, m.turma_id, m.estado, al.designacao AS ano, al.activo
      FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
      WHERE m.aluno_id = $1 AND m.estado <> 'anulada' AND ($2::uuid IS NULL OR al.id = $2)
      ORDER BY al.activo DESC, al.designacao DESC LIMIT 1`, [alunoId, anoLectivo ?? null]);
  }

  /** A classe e o curso (nome e ramo, se tiver) da turma, para o texto das declarações. */
  classeECursoParaDeclaracao(turmaId) {
    return this.#um(`
      SELECT c.codigo AS classe, cu.nome AS curso_nome, cu.ramo AS curso_ramo
      FROM turmas t JOIN classes c ON c.id = t.classe_id LEFT JOIN cursos cu ON cu.id = t.curso_id WHERE t.id = $1`, [turmaId]);
  }

  // ---------------------------------------------------------------------- Diplomas (lista de finalistas)

  /** Os alunos de uma turma (sem as matrículas anuladas), por ordem alfabética. */
  alunosDaTurma(turmaId) {
    return this.#q(`
      SELECT a.id, a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 AND m.estado <> 'anulada' ORDER BY a.nome`, [turmaId]);
  }

  /** O último certificado emitido (não rascunho) do aluno nesse ciclo: número, livro e folha. */
  certificadoEmitido(alunoId, ciclo) {
    return this.#um(`
      SELECT dados->>'numeroTexto' AS numero_texto, dados->>'livroRegisto' AS livro_registo, dados->>'folhaRegisto' AS folha_registo
      FROM documentos WHERE aluno_id = $1 AND tipo = 'certificado' AND ciclo = $2 AND NOT rascunho
      ORDER BY emitido_em DESC LIMIT 1`, [alunoId, ciclo]);
  }

  // ---------------------------------------------------------------------- Tabela documentos

  /** Bloqueia a escola para que dois pedidos em simultâneo não recebam o mesmo número (só numa transacção). */
  bloquearNumeracao(escolaId) {
    return this.#q('SELECT id FROM escolas WHERE id = $1 FOR UPDATE', [escolaId]);
  }

  async proximoNumero(escolaId, tipo, ano) {
    return (await this.#um(`SELECT coalesce(max(numero), 0) + 1 AS n FROM documentos
                            WHERE escola_id = $1 AND tipo = $2 AND ano = $3`, [escolaId, tipo, ano])).n;
  }

  /** Grava o documento emitido (com o código de verificação, se tiver) e devolve o id. */
  async inserirDocumento({ escolaId, tipo, ciclo = null, numero, ano, alunoId, rascunho = false, dados, emitidoPor, codigoVerificacao = null }) {
    return (await this.#um(`
      INSERT INTO documentos (escola_id, tipo, ciclo, numero, ano, aluno_id, rascunho, dados, emitido_por, codigo_verificacao)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [escolaId, tipo, ciclo, numero, ano, alunoId, rascunho, JSON.stringify(dados), emitidoPor, codigoVerificacao])).id;
  }

  documento(id, escolaId) {
    return this.#um(`
      SELECT d.id, d.tipo, d.ciclo, d.numero, d.ano, d.rascunho, d.emitido_em, d.aluno_id AS aluno, us.nome AS emitido_por,
             d.dados->>'numeroTexto' AS numero_texto, d.codigo_verificacao
      FROM documentos d JOIN utilizadores us ON us.id = d.emitido_por WHERE d.id = $1 AND d.escola_id = $2`, [id, escolaId]);
  }

  documentosDoAluno(alunoId, escolaId) {
    return this.#q(`
      SELECT d.id, d.tipo, d.ciclo, d.numero, d.ano, d.rascunho, d.emitido_em, us.nome AS emitido_por, d.dados->>'numeroTexto' AS numero_texto,
             d.codigo_verificacao
      FROM documentos d JOIN utilizadores us ON us.id = d.emitido_por
      WHERE d.aluno_id = $1 AND d.escola_id = $2 ORDER BY d.emitido_em DESC`, [alunoId, escolaId]);
  }

  /** O tipo e os dados guardados, para reimprimir. */
  dadosDoDocumento(id, escolaId) {
    return this.#um('SELECT tipo, dados FROM documentos WHERE id = $1 AND escola_id = $2', [id, escolaId]);
  }
}

/**
 * Repositório dos documentos oficiais (Fase 3). Princípio: responsabilidade única (só persistência) e
 * substituição de Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioDocumentos extends RepositorioBase {
  #consultas = new ConsultasDocumentos((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasDocumentos) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasDocumentos(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
