import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA, SQL_ESTADO_ACESSO } from './sqlPartilhado.js';

// Colunas de um código da tabela codigos_acesso (ca) para o CodigoAcesso, sem chocar com as da ficha
const COLUNAS_CODIGO = 'ca.usado_em AS codigo_usado_em, ca.expira_em AS codigo_expira_em, now() AS agora_bd';

const SQL_PEDIDOS = `
  SELECT p.id, p.nome, p.telefone, p.criado_em, a.id AS aluno_id, a.nome AS aluno, a.numero_processo,
         (SELECT ${SQL_DESIGNACAO_TURMA} FROM matriculas m JOIN turmas t ON t.id = m.turma_id
            JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
          WHERE m.aluno_id = a.id AND m.estado = 'activa' ORDER BY m.criado_em DESC LIMIT 1) AS turma,
         (SELECT json_build_object('id', e.id, 'nome', e.nome, 'parentesco', ae.parentesco, 'acessoPortal', e.utilizador_id IS NOT NULL)
          FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
          WHERE ae.aluno_id = a.id AND e.telefone_normalizado = p.telefone LIMIT 1) AS encarregado
  FROM pedidos_acesso p JOIN alunos a ON a.id = p.aluno_id`;

/**
 * O SQL dos acessos ao portal (Fase 3): contas do portal, códigos de activação, códigos de recuperação e
 * pedidos de acesso. O mesmo conjunto de consultas serve fora de uma transacção (RepositorioAcessos) e
 * dentro dela (a unidade de trabalho de emTransaccao), porque muitas regras lêem nos dois sítios.
 *
 * Responsabilidade única: só ler e gravar. As regras (quem pode, o que se devolve) estão nos casos de uso
 * (aplicacao/acessos) e no domínio (CodigoAcesso).
 */
export class ConsultasAcessos {
  #q;
  #cliente;
  #eventos;

  /**
   * @param {(sql: string, parametros?: any[]) => Promise<any[]>} q  corre o SQL e devolve as linhas
   * @param {any} [cliente]  o cliente da transacção (para os serviços que ainda o pedem)
   * @param {import('../dominio/partilhado/eventos.js').EventosDaOperacao | null} [eventos]  os eventos da unidade de
   *   trabalho (Fase 4): as operações dos acessos registam aqui o que vai para a auditoria
   */
  constructor(q, cliente = null, eventos = null) {
    this.#q = q;
    this.#cliente = cliente;
    this.#eventos = eventos;
  }

  get cliente() { return this.#cliente; }

  /** Os eventos da unidade de trabalho (só dentro de uma transacção). */
  get eventos() {
    if (!this.#eventos) throw new TypeError('Os eventos só existem dentro de uma unidade de trabalho (emTransaccao).');
    return this.#eventos;
  }

  /**
   * As consultas sobre o cliente de uma transacção que já está aberta (por exemplo, a da matrícula), com os eventos
   * dessa transacção.
   */
  static doCliente(cliente, eventos = null) {
    return new ConsultasAcessos(async (sql, p) => (await cliente.query(sql, p)).rows, cliente, eventos);
  }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // ---------------------------------------------------------------------- Encarregados

  encarregado(id) { return this.#um('SELECT * FROM encarregados WHERE id = $1', [id]); }

  encarregadoDaEscola(id, escolaId, { bloquear = false } = {}) {
    return this.#um(`SELECT * FROM encarregados WHERE id = $1 AND escola_id = $2${bloquear ? ' FOR UPDATE' : ''}`, [id, escolaId]);
  }

  /** Alunos de todas as fichas com este telemóvel na escola, com o parentesco. */
  alunosDoTelefone(escolaId, telefoneNormalizado) {
    return this.#q(`
      SELECT a.id, a.nome, ae.parentesco FROM aluno_encarregados ae JOIN alunos a ON a.id = ae.aluno_id
      JOIN encarregados e ON e.id = ae.encarregado_id
      WHERE e.escola_id = $1 AND e.telefone_normalizado = $2 ORDER BY a.nome`, [escolaId, telefoneNormalizado]);
  }

  /** Para a folha de acesso: os educandos activos (por telemóvel ou, sem ele, pela ficha) e a turma de cada um. */
  alunosDaFolha(escolaId, telefoneNormalizado, encarregadoId) {
    return this.#q(`
      SELECT a.nome, ${SQL_DESIGNACAO_TURMA} AS turma
      FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id JOIN alunos a ON a.id = ae.aluno_id
      LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
        AND m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = a.escola_id AND activo)
      LEFT JOIN turmas t ON t.id = m.turma_id LEFT JOIN classes cl ON cl.id = t.classe_id
      LEFT JOIN classes_catalogo cc ON cc.codigo = cl.codigo
      WHERE e.escola_id = $1 AND a.estado = 'activo'
        AND (e.telefone_normalizado = $2 OR ($2::text IS NULL AND e.id = $3)) ORDER BY a.nome`,
    [escolaId, telefoneNormalizado, encarregadoId]);
  }

  /** Educandos de um encarregado, o principal primeiro (para o nome de utilizador gerado). */
  educandosDoEncarregado(encarregadoId) {
    return this.#q(`
      SELECT a.id, a.numero_processo FROM aluno_encarregados ae JOIN alunos a ON a.id = ae.aluno_id
      WHERE ae.encarregado_id = $1 ORDER BY ae.principal DESC, a.criado_em`, [encarregadoId]);
  }

  ligarEncarregadoAConta(encarregadoId, utilizadorId) {
    return this.#q('UPDATE encarregados SET utilizador_id = $2 WHERE id = $1', [encarregadoId, utilizadorId]);
  }

  /** Liga a conta a todas as fichas da escola com este telemóvel que ainda não têm outra; devolve os ids. */
  async ligarFichasDoTelefone(escolaId, telefoneNormalizado, utilizadorId) {
    return (await this.#q(`
      UPDATE encarregados SET utilizador_id = $3
      WHERE escola_id = $1 AND telefone_normalizado = $2 AND (utilizador_id IS NULL OR utilizador_id = $3) RETURNING id`,
    [escolaId, telefoneNormalizado, utilizadorId])).map((r) => r.id);
  }

  /** Encarregado principal de cada aluno com matrícula activa na turma, e o estado do acesso. */
  encarregadosDaTurma(turmaId) {
    return this.#q(`
      SELECT a.id AS aluno_id, a.nome AS aluno, e.id AS encarregado_id, e.nome AS encarregado, e.telefone,
             CASE WHEN e.id IS NULL THEN NULL ELSE ${SQL_ESTADO_ACESSO('e')} END AS estado
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      LEFT JOIN LATERAL (SELECT e.* FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
                         WHERE ae.aluno_id = a.id ORDER BY ae.principal DESC, e.criado_em LIMIT 1) e ON true
      WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [turmaId]);
  }

  // ---------------------------------------------------------------------- Contas (utilizadores)

  conta(id) { return this.#um('SELECT estado, trocar_palavra_passe FROM utilizadores WHERE id = $1', [id]); }

  contaBloqueada(id) { return this.#um('SELECT estado FROM utilizadores WHERE id = $1 FOR UPDATE', [id]); }

  contaComUtilizador(id) { return this.#um('SELECT id, nome_utilizador, telefone FROM utilizadores WHERE id = $1', [id]); }

  contaPorTelefone(telefoneNormalizado) {
    // Só as contas de encarregado: o mesmo número pode estar também na conta da equipa de um professor
    return this.#um("SELECT id, escola_id, perfil FROM utilizadores WHERE telefone = $1 AND perfil = 'encarregado'", [telefoneNormalizado]);
  }

  /** A conta com este telemóvel e o código de recuperação (para a recuperação automática). */
  contaParaRecuperar(telefoneNormalizado) {
    return this.#um(`SELECT u.id, u.recuperacao_hash, u.estado, e.estado AS escola_estado
      FROM utilizadores u LEFT JOIN escolas e ON e.id = u.escola_id WHERE u.telefone = $1 AND u.perfil = 'encarregado'`, [telefoneNormalizado]);
  }

  /** Contas de aluno com este n.º de processo (já limpo); o mesmo número pode existir em escolas diferentes. */
  contasPorProcesso(processoLimpo) {
    return this.#q(`
      SELECT u.id, u.palavra_passe_hash, u.recuperacao_hash, u.estado, e.estado AS escola_estado
      FROM alunos a JOIN utilizadores u ON u.id = a.utilizador_id JOIN escolas e ON e.id = a.escola_id
      WHERE upper(regexp_replace(a.numero_processo, '[^A-Za-z0-9]', '', 'g')) = $1 AND u.perfil = 'aluno'
      LIMIT 5`, [processoLimpo]);
  }

  async emailLivre(email) {
    return !(await this.#q('SELECT 1 FROM utilizadores WHERE lower(email) = lower($1)', [email])).length;
  }

  async nomeUtilizadorLivre(nome) {
    return !(await this.#q('SELECT 1 FROM utilizadores WHERE nome_utilizador = $1', [nome])).length;
  }

  /** O código passa a ser a palavra-passe da conta, ainda por usar; as sessões abertas terminam. */
  porPalavraPasseProvisoria(id, hash) {
    return this.#q(`UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = true, senha_gerida = false,
      sessao_versao = sessao_versao + 1
      WHERE id = $1`, [id, hash]);
  }

  /** A conta criada sem telemóvel passa a entrar também com o número, se ele estiver livre. */
  acrescentarTelefoneSeLivre(id, telefoneNormalizado) {
    return this.#q(`UPDATE utilizadores SET telefone = $2 WHERE id = $1 AND telefone IS NULL
      AND NOT EXISTS (SELECT 1 FROM utilizadores WHERE telefone = $2 AND perfil = 'encarregado')`, [id, telefoneNormalizado]);
  }

  /** Palavra-passe escolhida pela pessoa (activação e recuperação). */
  definirPalavraPasse(id, hash) {
    return this.#q('UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false, senha_gerida = false WHERE id = $1', [id, hash]);
  }

  definirPalavraPasseETelefone(id, hash, telefoneNormalizado) {
    return this.#q(`UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false, senha_gerida = false,
      telefone = coalesce(telefone, $3) WHERE id = $1`, [id, hash, telefoneNormalizado]);
  }

  definirRecuperacao(id, recuperacaoHash) {
    return this.#q('UPDATE utilizadores SET recuperacao_hash = $2 WHERE id = $1', [id, recuperacaoHash]);
  }

  /** Conta de encarregado com telemóvel; `provisoria` diz se a palavra-passe é o código da escola. */
  async inserirContaEncarregado({ escolaId, nome, email, telefone, hash, provisoria }) {
    return (await this.#um(`
      INSERT INTO utilizadores (escola_id, nome, email, telefone, perfil, palavra_passe_hash, trocar_palavra_passe)
      VALUES ($1, $2, $3, $4, 'encarregado', $5, $6) RETURNING id`, [escolaId, nome, email, telefone, hash, provisoria])).id;
  }

  /** Conta de encarregado sem telemóvel, com o nome de utilizador gerado. */
  async inserirContaEncarregadoSemTelefone({ escolaId, nome, utilizador, hash }) {
    return (await this.#um(`
      INSERT INTO utilizadores (escola_id, nome, perfil, nome_utilizador, palavra_passe_hash, trocar_palavra_passe)
      VALUES ($1, $2, 'encarregado', $3, $4, true) RETURNING id`, [escolaId, nome, utilizador, hash])).id;
  }

  async inserirContaAluno({ escolaId, nome, hash, provisoria }) {
    return (await this.#um(`
      INSERT INTO utilizadores (escola_id, nome, perfil, palavra_passe_hash, trocar_palavra_passe)
      VALUES ($1, $2, 'aluno', $3, $4) RETURNING id`, [escolaId, nome, hash, provisoria])).id;
  }

  /** Savepoint para a criação da conta: um número ou email de outra escola só se descobre pelo índice único. */
  savepoint(nome) { return this.#q(`SAVEPOINT ${nome}`); }
  libertarSavepoint(nome) { return this.#q(`RELEASE SAVEPOINT ${nome}`); }
  voltarAoSavepoint(nome) { return this.#q(`ROLLBACK TO SAVEPOINT ${nome}`); }

  // ---------------------------------------------------------------------- Alunos

  aluno(id) { return this.#um('SELECT * FROM alunos WHERE id = $1', [id]); }

  /** O aluno activo da escola, com a turma e o estado da conta. */
  alunoComConta(alunoId, escolaId) {
    return this.#um(`
      SELECT a.id, a.nome, a.numero_processo, a.utilizador_id, us.estado AS conta_estado,
             us.trocar_palavra_passe AS conta_provisoria, m.turma_id, ${SQL_DESIGNACAO_TURMA} AS turma
      FROM alunos a LEFT JOIN utilizadores us ON us.id = a.utilizador_id
      LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
        AND m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = a.escola_id AND activo)
      LEFT JOIN turmas t ON t.id = m.turma_id LEFT JOIN classes cl ON cl.id = t.classe_id
      LEFT JOIN classes_catalogo cc ON cc.codigo = cl.codigo
      WHERE a.id = $1 AND a.escola_id = $2 AND a.estado = 'activo'`, [alunoId, escolaId]);
  }

  /** Alunos activos com matrícula activa na turma, com o estado da conta. */
  alunosDaTurmaComConta(turmaId, designacao) {
    return this.#q(`
      SELECT a.id, a.nome, a.numero_processo, a.utilizador_id, us.estado AS conta_estado,
             us.trocar_palavra_passe AS conta_provisoria, $2::text AS turma
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id LEFT JOIN utilizadores us ON us.id = a.utilizador_id
      WHERE m.turma_id = $1 AND m.estado = 'activa' AND a.estado = 'activo' ORDER BY a.nome`, [turmaId, designacao]);
  }

  ligarAlunoAConta(alunoId, utilizadorId) {
    return this.#q('UPDATE alunos SET utilizador_id = $2 WHERE id = $1', [alunoId, utilizadorId]);
  }

  /** Alunos activos com este n.º de processo, em escolas activas (pedido de acesso). */
  alunosPorProcesso(numeroProcesso) {
    return this.#q(`SELECT a.id, a.escola_id FROM alunos a JOIN escolas e ON e.id = a.escola_id
      WHERE upper(a.numero_processo) = upper($1) AND a.estado = 'activo' AND e.estado = 'activo'`, [numeroProcesso]);
  }

  // ---------------------------------------------------------------------- Turmas e escola

  turma(turmaId, escolaId) {
    return this.#um(`SELECT t.id, ${SQL_DESIGNACAO_TURMA} AS designacao FROM turmas t
      JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
      WHERE t.id = $1 AND t.escola_id = $2`, [turmaId, escolaId]);
  }

  escola(escolaId) { return this.#um('SELECT nome FROM escolas WHERE id = $1', [escolaId]); }

  // ---------------------------------------------------------------------- Códigos de activação antigos

  /** O código (tabela codigos_acesso) pelo HMAC, bloqueado, com o criador e o estado da escola. */
  codigoAntigo(codigoHash) {
    return this.#um(`
      SELECT ca.id, ca.aluno_id, ca.encarregado_id, ca.escola_id, cr.perfil AS criador_perfil, es.estado AS escola_estado,
             ${COLUNAS_CODIGO}
      FROM codigos_acesso ca JOIN escolas es ON es.id = ca.escola_id LEFT JOIN utilizadores cr ON cr.id = ca.criado_por
      WHERE ca.codigo_hash = $1 FOR UPDATE OF ca`, [codigoHash]);
  }

  /** O código do encarregado, com a ficha dele (activação com o telemóvel). */
  codigoAntigoDoEncarregado(codigoHash) {
    return this.#um(`
      SELECT ca.id, e.*, es.estado AS escola_estado, cr.perfil AS criador_perfil, ${COLUNAS_CODIGO}
      FROM codigos_acesso ca JOIN encarregados e ON e.id = ca.encarregado_id JOIN escolas es ON es.id = ca.escola_id
      LEFT JOIN utilizadores cr ON cr.id = ca.criado_por
      WHERE ca.codigo_hash = $1 FOR UPDATE OF ca`, [codigoHash]);
  }

  /** O código do aluno, com a ficha dele (activação com o n.º de processo). */
  codigoAntigoDoAluno(codigoHash) {
    return this.#um(`
      SELECT ca.id AS codigo_id, a.*, es.estado AS escola_estado, cr.perfil AS criador_perfil, ${COLUNAS_CODIGO}
      FROM codigos_acesso ca JOIN alunos a ON a.id = ca.aluno_id JOIN escolas es ON es.id = ca.escola_id
      LEFT JOIN utilizadores cr ON cr.id = ca.criado_por
      WHERE ca.codigo_hash = $1 FOR UPDATE OF ca`, [codigoHash]);
  }

  gastarCodigosDoEncarregado(encarregadoId) {
    return this.#q('UPDATE codigos_acesso SET usado_em = now() WHERE encarregado_id = $1 AND usado_em IS NULL', [encarregadoId]);
  }

  gastarCodigosDosEncarregados(ids) {
    return this.#q('UPDATE codigos_acesso SET usado_em = now() WHERE encarregado_id = ANY($1::uuid[]) AND usado_em IS NULL', [ids]);
  }

  gastarCodigosDoAluno(alunoId) {
    return this.#q('UPDATE codigos_acesso SET usado_em = now() WHERE aluno_id = $1 AND usado_em IS NULL', [alunoId]);
  }

  // ---------------------------------------------------------------------- Pedidos de acesso

  async pedidoRepetido(alunoId, telefone) {
    return (await this.#q(`SELECT 1 FROM pedidos_acesso WHERE aluno_id = $1 AND telefone = $2 AND estado = 'pendente'`,
      [alunoId, telefone])).length > 0;
  }

  inserirPedido({ escolaId, alunoId, nome, telefone }) {
    return this.#q('INSERT INTO pedidos_acesso (escola_id, aluno_id, nome, telefone) VALUES ($1, $2, $3, $4)',
      [escolaId, alunoId, nome, telefone]);
  }

  pedidosPendentes(escolaId) {
    return this.#q(`${SQL_PEDIDOS} WHERE p.escola_id = $1 AND p.estado = 'pendente' ORDER BY p.criado_em`, [escolaId]);
  }

  pedidoPendenteBloqueado(id, escolaId) {
    return this.#um(`${SQL_PEDIDOS} WHERE p.id = $1 AND p.escola_id = $2 AND p.estado = 'pendente' FOR UPDATE OF p`, [id, escolaId]);
  }

  resolverPedido(id, estado, utilizadorId) {
    return this.#q(`UPDATE pedidos_acesso SET estado = $2, resolvido_em = now(), resolvido_por = $3 WHERE id = $1`,
      [id, estado, utilizadorId]);
  }

  async contarPedidosPendentes(escolaId) {
    return (await this.#um(`SELECT count(*)::int AS n FROM pedidos_acesso WHERE escola_id = $1 AND estado = 'pendente'`,
      [escolaId])).n;
  }
}

/**
 * Repositório dos acessos ao portal. Fora de uma transacção, as consultas passam pela verificação do
 * contexto da escola (RepositorioBase); dentro, a unidade de trabalho usa o cliente da transacção.
 */
export class RepositorioAcessos extends RepositorioBase {
  #consultas = new ConsultasAcessos((sql, p) => this.todos(sql, p));

  /** As consultas fora de uma transacção. */
  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasAcessos) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(ConsultasAcessos.doCliente(cliente, eventos), eventos));
  }
}
