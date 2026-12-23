import { RepositorioBase } from './RepositorioBase.js';
import { actualizar, inserir } from '../util/sql.js';

// aberto: o estado que vale agora (pelas datas ou à mão); abertoManual: o interruptor de quando é à mão
const SQL_ANO = `
  SELECT a.id, a.designacao, a.activo, a.trimestres_pelas_datas,
         coalesce((SELECT json_agg(json_build_object('numero', t.numero, 'inicio', t.inicio, 'fim', t.fim,
                                                     'aberto', trimestre_aberto(t.ano_lectivo_id, t.numero),
                                                     'abertoManual', t.aberto, 'prolongadoAte', t.prolongado_ate)
                                    ORDER BY t.numero)
                   FROM trimestres t WHERE t.ano_lectivo_id = a.id), '[]') AS trimestres
  FROM anos_lectivos a`;

const SQL_CLASSE = `
  SELECT c.*, cc.designacao || CASE WHEN c.ramo = 'tecnico_profissional' THEN ' – Técnico-Profissional' ELSE '' END AS designacao,
         cc.ciclo, cc.ordem
  FROM classes c JOIN classes_catalogo cc ON cc.codigo = c.codigo`;

const SQL_PLANO = `
  SELECT p.id, p.classe_id AS classe, p.curso_id AS curso,
         coalesce((SELECT json_agg(json_build_object('disciplina', d.id, 'sigla', d.sigla, 'nome', d.nome,
                                                     'cargaHorariaSemanal', pd.carga_horaria_semanal, 'chave', pd.chave,
                                                     'componente', pd.componente)
                                   ORDER BY d.nome)
                   FROM plano_disciplinas pd JOIN disciplinas d ON d.id = pd.disciplina_id
                   WHERE pd.plano_id = p.id), '[]') AS disciplinas
  FROM planos_curriculares p`;

/**
 * O SQL da estrutura de ensino (Fase 3): anos lectivos e trimestres (RF10), prolongamentos por turma, o
 * catálogo e as classes da escola (RF11, RF14), cursos (RF12), disciplinas e planos curriculares (RF13).
 * As mesmas consultas servem fora e dentro de uma transacção e (ConsultasEstrutura.de) sobre qualquer
 * executor, para os módulos ainda não migrados. Responsabilidade única: só ler e gravar.
 */
export class ConsultasEstrutura {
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
  static de(bd) { return new ConsultasEstrutura(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** Para util/sql (inserir, actualizar), que pedem um executor com query(). */
  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  // ---------------------------------------------------------------------- Anos lectivos e trimestres

  anos(escolaId) { return this.#q(`${SQL_ANO} WHERE a.escola_id = $1 ORDER BY a.designacao DESC`, [escolaId]); }
  ano(id, escolaId) { return this.#um(`${SQL_ANO} WHERE a.id = $1 AND a.escola_id = $2`, [id, escolaId]); }
  anoActivo(escolaId) { return this.#um('SELECT * FROM anos_lectivos WHERE escola_id = $1 AND activo', [escolaId]); }

  async anoTemMatriculas(id) {
    return (await this.#q('SELECT 1 FROM matriculas WHERE ano_lectivo_id = $1 LIMIT 1', [id])).length > 0;
  }

  inserirAno(escolaId, { designacao, trimestresPelasDatas }) {
    return inserir(this.#executor, 'anos_lectivos', { escola_id: escolaId, designacao, trimestres_pelas_datas: trimestresPelasDatas });
  }

  inserirTrimestre(escolaId, anoId, t) {
    return inserir(this.#executor, 'trimestres', { escola_id: escolaId, ano_lectivo_id: anoId, numero: t.numero,
                                                   inicio: t.inicio, fim: t.fim, aberto: t.aberto, prolongado_ate: t.prolongadoAte ?? null });
  }

  mudarDesignacao(id, designacao) { return this.#q('UPDATE anos_lectivos SET designacao = $2 WHERE id = $1', [id, designacao]); }
  mudarTrimestresPelasDatas(id, valor) { return this.#q('UPDATE anos_lectivos SET trimestres_pelas_datas = $2 WHERE id = $1', [id, valor]); }

  /** Sem prolongadoAte no pedido, o prazo prolongado fica como estava. */
  actualizarTrimestre(anoId, t) {
    return this.#q(`UPDATE trimestres SET inicio = $3, fim = $4, aberto = $5,
                      prolongado_ate = CASE WHEN $6::boolean THEN $7::date ELSE prolongado_ate END
                    WHERE ano_lectivo_id = $1 AND numero = $2`,
    [anoId, t.numero, t.inicio, t.fim, t.aberto, t.prolongadoAte !== undefined, t.prolongadoAte ?? null]);
  }

  /** Desactiva os outros anos da escola e activa este (só numa transacção). */
  async activarAno(escolaId, id) {
    await this.#q('UPDATE anos_lectivos SET activo = false WHERE escola_id = $1 AND activo AND id <> $2', [escolaId, id]);
    await this.#q('UPDATE anos_lectivos SET activo = true WHERE id = $1', [id]);
  }

  // ---------------------------------------------------------------------- Prolongamentos por turma (M4)

  prolongamentosDoAno(anoId, escolaId) {
    return this.#q(`
      SELECT p.turma_id AS turma, p.trimestre, p.ate
      FROM prolongamentos_trimestre p JOIN turmas t ON t.id = p.turma_id
      WHERE t.ano_lectivo_id = $1 AND p.escola_id = $2 ORDER BY p.trimestre, p.ate`, [anoId, escolaId]);
  }

  turmaComAno(turmaId, escolaId) { return this.#um('SELECT id, ano_lectivo_id FROM turmas WHERE id = $1 AND escola_id = $2', [turmaId, escolaId]); }
  trimestre(anoId, numero) { return this.#um('SELECT fim FROM trimestres WHERE ano_lectivo_id = $1 AND numero = $2', [anoId, numero]); }
  prolongamento(turmaId, trimestre) {
    return this.#um('SELECT ate FROM prolongamentos_trimestre WHERE turma_id = $1 AND trimestre = $2', [turmaId, trimestre]);
  }

  gravarProlongamento(escolaId, turmaId, trimestre, ate, criadoPor) {
    return this.#q(`INSERT INTO prolongamentos_trimestre (escola_id, turma_id, trimestre, ate, criado_por) VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (turma_id, trimestre) DO UPDATE SET ate = EXCLUDED.ate, criado_por = EXCLUDED.criado_por, criado_em = now()`,
    [escolaId, turmaId, trimestre, ate, criadoPor]);
  }

  apagarProlongamento(turmaId, trimestre) {
    return this.#q('DELETE FROM prolongamentos_trimestre WHERE turma_id = $1 AND trimestre = $2', [turmaId, trimestre]);
  }

  // ---------------------------------------------------------------------- Classes

  catalogo() { return this.#q('SELECT codigo, designacao, ciclo FROM classes_catalogo ORDER BY ordem'); }
  classeDoCatalogo(codigo) { return this.#um('SELECT * FROM classes_catalogo WHERE codigo = $1', [codigo]); }
  classes(escolaId) { return this.#q(`${SQL_CLASSE} WHERE c.escola_id = $1 ORDER BY cc.ordem, c.ramo`, [escolaId]); }
  classe(id) { return this.#um(`${SQL_CLASSE} WHERE c.id = $1`, [id]); }
  classeSimples(id, escolaId) { return this.#um('SELECT * FROM classes WHERE id = $1 AND escola_id = $2', [id, escolaId]); }
  inserirClasse(dados) { return inserir(this.#executor, 'classes', dados); }
  actualizarClasse(id, escolaId, dados) { return actualizar(this.#executor, 'classes', { id, escolaId }, dados); }

  /**
   * Novos pesos das avaliações contínuas: o MAC é recalculado nos trimestres ainda não publicados (os
   * publicados só mudam por correcção do director). Devolve quantas notas mudaram.
   */
  async recalcularMacs(classeId, pesos, escolaId) {
    return (await this.#q(`
      UPDATE notas n SET mac = mac_ponderada(ARRAY[n.ac1, n.ac2, n.ac3, n.ac4, n.ac5], $2::smallint[])
      FROM matriculas m JOIN turmas t ON t.id = m.turma_id
      WHERE n.matricula_id = m.id AND t.classe_id = $1 AND n.escola_id = $3
        AND num_nonnulls(n.ac1, n.ac2, n.ac3, n.ac4, n.ac5) > 0
        AND NOT EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = t.id AND p.trimestre = n.trimestre)
      RETURNING n.id`, [classeId, pesos, escolaId])).length;
  }

  // ---------------------------------------------------------------------- Cursos e disciplinas

  cursos(escolaId) { return this.#q('SELECT * FROM cursos WHERE escola_id = $1 ORDER BY nome', [escolaId]); }
  /** O director autorizou a secretaria a criar a classe, o curso e o plano do catálogo ao criar turmas? */
  async secretariaCriaPlanos(escolaId) {
    return (await this.#um('SELECT secretaria_cria_planos FROM escolas WHERE id = $1', [escolaId]))?.secretaria_cria_planos === true;
  }
  curso(id, escolaId) { return this.#um('SELECT * FROM cursos WHERE id = $1 AND escola_id = $2', [id, escolaId]); }

  async ehCoordenadorDaEscola(utilizadorId, escolaId) {
    return (await this.#q(`SELECT 1 FROM utilizadores WHERE id = $1 AND escola_id = $2 AND perfil = 'coordenador'`,
      [utilizadorId, escolaId])).length > 0;
  }

  async coordenaCurso(cursoId, utilizadorId) {
    return (await this.#q('SELECT 1 FROM cursos WHERE id = $1 AND coordenador_id = $2', [cursoId ?? null, utilizadorId])).length > 0;
  }

  inserirCurso(dados) { return inserir(this.#executor, 'cursos', dados); }
  actualizarCurso(id, escolaId, dados) { return actualizar(this.#executor, 'cursos', { id, escolaId }, dados); }

  disciplinas(escolaId) { return this.#q('SELECT * FROM disciplinas WHERE escola_id = $1 ORDER BY nome', [escolaId]); }
  inserirDisciplina(dados) { return inserir(this.#executor, 'disciplinas', dados); }
  actualizarDisciplina(id, escolaId, dados) { return actualizar(this.#executor, 'disciplinas', { id, escolaId }, dados); }

  // ---------------------------------------------------------------------- Planos curriculares

  planos(escolaId, { classe, curso }) {
    const p = [escolaId, classe];
    let filtro = 'p.escola_id = $1 AND p.classe_id = $2';
    if (curso) { p.push(curso); filtro += ' AND p.curso_id = $3'; }
    return this.#q(`${SQL_PLANO} WHERE ${filtro}`, p);
  }

  plano(id) { return this.#um(`${SQL_PLANO} WHERE p.id = $1`, [id]); }
  planoDaEscola(id, escolaId) { return this.#um(`${SQL_PLANO} WHERE p.id = $1 AND p.escola_id = $2`, [id, escolaId]); }
  inserirPlano(dados) { return inserir(this.#executor, 'planos_curriculares', dados); }

  // ---------------------------------------------------------------------- Catálogo nacional dos planos (migração 040)

  /** Os cursos do catálogo, com as classes que têm grelha e o curso da escola já ligado a cada um. */
  catalogoCursos(escolaId) {
    return this.#q(`
      SELECT cc.codigo, cc.nome, cc.sigla, cc.ciclo, cc.ramo, cc.area, cc.com_curso, cc.pos_laboral,
             coalesce((SELECT json_agg(json_build_object('classe', p.classe_codigo, 'completo', p.completo, 'oficial', f.oficial)
                                       ORDER BY k.ordem)
                       FROM catalogo_planos p JOIN catalogo_fontes f ON f.codigo = p.fonte
                       JOIN classes_catalogo k ON k.codigo = p.classe_codigo
                       WHERE p.curso = cc.codigo), '[]') AS classes,
             (SELECT c.id FROM cursos c WHERE c.escola_id = $1 AND c.catalogo_curso = cc.codigo) AS curso_da_escola
      FROM catalogo_cursos cc ORDER BY cc.ordem`, [escolaId]);
  }

  cursoDoCatalogo(codigo) { return this.#um('SELECT * FROM catalogo_cursos WHERE codigo = $1', [codigo]); }

  /** A grelha de um curso do catálogo numa classe: fonte, avisos e disciplinas pela ordem da fonte. */
  grelhaDoCatalogo(curso, classeCodigo) {
    return this.#um(`
      SELECT p.curso, p.classe_codigo AS classe, p.completo, p.total_fonte, p.nota,
             json_build_object('titulo', f.titulo, 'url', f.url, 'oficial', f.oficial, 'nota', f.nota) AS fonte,
             coalesce((SELECT json_agg(json_build_object('codigo', d.codigo, 'nome', d.nome, 'sigla', d.sigla,
                                                         'nomesOriginais', d.nomes_originais,
                                                         'cargaHorariaSemanal', pd.carga_horaria_semanal,
                                                         'componente', pd.componente, 'chave', pd.chave,
                                                         'nomeOriginal', pd.nome_original) ORDER BY pd.ordem)
                       FROM catalogo_plano_disciplinas pd JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina
                       WHERE pd.curso = p.curso AND pd.classe_codigo = p.classe_codigo), '[]') AS disciplinas
      FROM catalogo_planos p JOIN catalogo_fontes f ON f.codigo = p.fonte
      WHERE p.curso = $1 AND p.classe_codigo = $2`, [curso, classeCodigo]);
  }

  disciplinasDoCatalogo() { return this.#q('SELECT codigo, nome, sigla, nomes_originais FROM catalogo_disciplinas ORDER BY nome'); }

  /** Troca as disciplinas do plano (só numa transacção). `linhas` já em snake_case (colunas()). */
  async substituirDisciplinasDoPlano(planoId, linhas) {
    await this.#q('DELETE FROM plano_disciplinas WHERE plano_id = $1', [planoId]);
    for (const l of linhas) await inserir(this.#executor, 'plano_disciplinas', l);
  }
}

/**
 * Repositório da estrutura de ensino (Fase 3). Princípio: responsabilidade única (só persistência) e
 * substituição de Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioEstrutura extends RepositorioBase {
  #consultas = new ConsultasEstrutura((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasEstrutura) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasEstrutura(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
