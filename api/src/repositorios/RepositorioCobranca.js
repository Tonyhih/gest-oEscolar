import { RepositorioBase } from './RepositorioBase.js';
import { paginar } from '../util/sql.js';

/** Cópia, na auditoria de cada escola, da mudança do preço por aluno da plataforma. */
export const ACCAO_COPIA_PRECO = 'preco_aluno_plataforma';

// Alunos com matrícula activa no ano lectivo activo da escola
const SQL_MATRICULADOS = `
  (SELECT count(*)::int FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
    WHERE m.escola_id = e.id AND al.escola_id = e.id AND al.activo AND m.estado = 'activa')`;

const SQL_NOTA = `
  SELECT n.*, e.nome AS escola, e.codigo AS escola_codigo, ue.nome AS emitida_por_nome, up.nome AS pagamento_registado_por_nome
  FROM notas_cobranca n
  JOIN escolas e ON e.id = n.escola_id
  LEFT JOIN utilizadores ue ON ue.id = n.emitida_por
  LEFT JOIN utilizadores up ON up.id = n.pagamento_registado_por`;

/**
 * O SQL da cobrança da plataforma (Fase 3): as definições (preço por aluno, pedido assinado obrigatório),
 * o preço próprio de cada escola, as notas de cobrança e a auditoria do administrador. Corre no contexto
 * da plataforma. Responsabilidade única: só ler e gravar; as regras estão no domínio (NotaCobrancaEscola).
 */
export class ConsultasCobranca {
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

  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  // ---------------------------------------------------------------------- Definições

  definicoes() {
    return this.#um(`
      SELECT d.preco_aluno, d.pedido_assinado_obrigatorio, d.actualizado_em, u.nome AS actualizado_por
      FROM plataforma_definicoes d LEFT JOIN utilizadores u ON u.id = d.actualizado_por`);
  }

  actualizarDefinicoes({ precoAluno, pedidoAssinadoObrigatorio }, actualizadoPor) {
    return this.#q(`
      UPDATE plataforma_definicoes SET
        preco_aluno = coalesce($1, preco_aluno),
        pedido_assinado_obrigatorio = coalesce($2, pedido_assinado_obrigatorio),
        actualizado_por = $3, actualizado_em = now()`,
    [precoAluno ?? null, pedidoAssinadoObrigatorio ?? null, actualizadoPor]);
  }

  /** O preço da plataforma, bloqueado até ao fim da transacção (a numeração das notas não se repete). */
  precoDaPlataformaBloqueado() { return this.#um('SELECT preco_aluno FROM plataforma_definicoes FOR UPDATE'); }

  /** As escolas que pagam o preço da plataforma (sem preço próprio). */
  async escolasComPrecoDaPlataforma() {
    return (await this.#q('SELECT e.id FROM escolas e WHERE NOT EXISTS (SELECT 1 FROM cobranca_escolas ce WHERE ce.escola_id = e.id)'))
      .map((r) => r.id);
  }

  // ---------------------------------------------------------------------- Escolas

  /** Cada escola com os alunos matriculados, o preço próprio, o que está por pagar e a última nota. */
  resumoEscolas() {
    return this.#q(`
      SELECT e.id, e.nome, e.codigo, e.estado,
             (SELECT designacao FROM anos_lectivos al WHERE al.escola_id = e.id AND al.activo LIMIT 1) AS ano_lectivo,
             ${SQL_MATRICULADOS} AS alunos_matriculados,
             ce.preco_aluno AS preco_proprio,
             (SELECT coalesce(sum(n.total), 0) FROM notas_cobranca n WHERE n.escola_id = e.id AND n.estado = 'por_pagar') AS por_pagar,
             (SELECT count(*)::int FROM notas_cobranca n WHERE n.escola_id = e.id AND n.estado = 'por_pagar') AS notas_por_pagar,
             (SELECT row_to_json(x) FROM (
                SELECT n.id, n.numero, n.ano, n.estado, n.total, n.emitida_em FROM notas_cobranca n
                WHERE n.escola_id = e.id ORDER BY n.emitida_em DESC LIMIT 1) x) AS ultima_nota
      FROM escolas e LEFT JOIN cobranca_escolas ce ON ce.escola_id = e.id
      ORDER BY e.nome`);
  }

  async existeEscola(escolaId) { return (await this.#q('SELECT 1 FROM escolas WHERE id = $1', [escolaId])).length > 0; }

  precoProprio(escolaId) { return this.#um('SELECT preco_aluno FROM cobranca_escolas WHERE escola_id = $1', [escolaId]); }

  apagarPrecoProprio(escolaId) { return this.#q('DELETE FROM cobranca_escolas WHERE escola_id = $1', [escolaId]); }

  gravarPrecoProprio(escolaId, precoAluno, actualizadoPor) {
    return this.#q(`
      INSERT INTO cobranca_escolas (escola_id, preco_aluno, actualizado_por) VALUES ($1, $2, $3)
      ON CONFLICT (escola_id) DO UPDATE SET preco_aluno = EXCLUDED.preco_aluno, actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()`,
    [escolaId, precoAluno, actualizadoPor]);
  }

  /** A escola com o preço próprio, o ano lectivo activo e os alunos matriculados hoje. */
  escolaParaNota(escolaId) {
    return this.#um(`
      SELECT e.id, e.nome, ce.preco_aluno AS preco_proprio,
             (SELECT designacao FROM anos_lectivos al WHERE al.escola_id = e.id AND al.activo LIMIT 1) AS ano_lectivo,
             ${SQL_MATRICULADOS} AS alunos
      FROM escolas e LEFT JOIN cobranca_escolas ce ON ce.escola_id = e.id WHERE e.id = $1`, [escolaId]);
  }

  // ---------------------------------------------------------------------- Notas de cobrança

  async proximoNumero(ano) {
    return Number((await this.#um('SELECT coalesce(max(numero), 0) + 1 AS n FROM notas_cobranca WHERE ano = $1', [ano])).n);
  }

  async inserirNota({ escolaId, ano, numero, referencia, anoLectivo, alunos, precoAluno, total, observacao, emitidaPor }) {
    return (await this.#um(`
      INSERT INTO notas_cobranca (escola_id, ano, numero, referencia, ano_lectivo, alunos, preco_aluno, total, observacao, emitida_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $10, $8, $9) RETURNING id`,
    [escolaId, ano, numero, referencia, anoLectivo, alunos, precoAluno, observacao, emitidaPor, total])).id;
  }

  nota(id) { return this.#um(`${SQL_NOTA} WHERE n.id = $1`, [id]); }

  notas({ escola, estado } = {}) {
    const p = [];
    const filtros = [];
    if (escola) { p.push(escola); filtros.push(`n.escola_id = $${p.length}`); }
    if (estado) { p.push(estado); filtros.push(`n.estado = $${p.length}`); }
    return this.#q(`${SQL_NOTA} ${filtros.length ? `WHERE ${filtros.join(' AND ')}` : ''}
      ORDER BY n.emitida_em DESC, n.numero DESC LIMIT 500`, p);
  }

  notaParaAlterar(id) { return this.#um('SELECT id, escola_id, estado, pago_em FROM notas_cobranca WHERE id = $1 FOR UPDATE', [id]); }

  registarPagamento(id, { estado, pagoEm }, registadoPor) {
    return this.#q(`
      UPDATE notas_cobranca SET estado = $2, pago_em = $3, pagamento_registado_por = $4, pagamento_registado_em = now()
      WHERE id = $1`, [id, estado, pagoEm, registadoPor]);
  }

  // ---------------------------------------------------------------------- Auditoria do administrador

  /** O que os administradores fizeram (sem as cópias do preço nas escolas), o mais recente primeiro. */
  auditoriaDosAdministradores({ escola, entidade, de, ate, pagina, limite }) {
    const p = [ACCAO_COPIA_PRECO];
    const filtros = [`u.perfil = 'admin_plataforma'`, 'a.accao <> $1'];
    if (escola) { p.push(escola); filtros.push(`a.escola_id = $${p.length}`); }
    if (entidade) { p.push(entidade); filtros.push(`a.entidade = $${p.length}`); }
    if (de) { p.push(de); filtros.push(`a.criado_em >= $${p.length}::date`); }
    if (ate) { p.push(ate); filtros.push(`a.criado_em < $${p.length}::date + 1`); }
    return paginar(this.#executor, `
      SELECT a.id::text, a.criado_em AS data, u.nome AS utilizador, e.nome AS escola,
             a.entidade, a.entidade_id, a.accao, a.antes, a.depois, a.justificacao
      FROM auditoria a JOIN utilizadores u ON u.id = a.utilizador_id LEFT JOIN escolas e ON e.id = a.escola_id
      WHERE ${filtros.join(' AND ')}
      ORDER BY a.criado_em DESC, a.id DESC`, p, { pagina, limite });
  }
}

/**
 * Repositório da cobrança (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola, aqui o da plataforma, e a ligação nesse contexto).
 */
export class RepositorioCobranca extends RepositorioBase {
  #consultas = new ConsultasCobranca((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasCobranca) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasCobranca(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
