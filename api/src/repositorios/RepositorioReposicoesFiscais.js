import { RepositorioBase } from './RepositorioBase.js';
import { ConsultasChavesFiscais } from './RepositorioChavesFiscais.js';
import { ConsultasFacturacao } from './RepositorioFacturacao.js';

const DAQUI_A = (p) => `clock_timestamp() + ${p} * interval '1 second'`;

/** O SQL das cópias da base repostas (fiscal_reposicoes) e do que a AGT tem e a cópia não trouxe (fiscal_recuperados). Responsabilidade única: só ler e gravar. */
export class ConsultasReposicoesFiscais {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta. */
  static de(cliente) { return new ConsultasReposicoesFiscais(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** As escolas que já têm séries: são as que podiam repetir números. Só no contexto da plataforma. */
  escolasComSeries() {
    return this.#q(`SELECT e.id, e.codigo FROM escolas e WHERE EXISTS (SELECT 1 FROM fiscal_series s WHERE s.escola_id = e.id AND NOT s.formacao) ORDER BY e.codigo`);
  }

  /** As que esperam que se pergunte à AGT. Só no contexto da plataforma. */
  porConfirmar(ambientes) {
    return this.#q(`SELECT e.id, e.codigo FROM fiscal_reposicoes r JOIN escolas e ON e.id = r.escola_id JOIN fiscal_escolas f ON f.escola_id = e.id
                    WHERE r.confirmada_em IS NULL AND r.proxima_em <= clock_timestamp() AND f.ambiente = ANY($1) ORDER BY r.registada_em`, [ambientes]);
  }

  /**
   * Fecha a emissão da escola. Se já estava fechada por outra reposição, essa recomeça: a cópia mais antiga é a que conta.
   * @param {string} escolaId
   * @param {{ copiaDe: Date|string, causa: 'registada'|'descoberta', ordem?: number }} dados ordem: pelo menos quantas já houve, contadas fora da base
   * @returns {Promise<{ id: string, ordem: number }>}
   */
  async abrir(escolaId, { copiaDe, causa, ordem = 1 }) {
    await this.#q('SELECT 1 FROM fiscal_escolas WHERE escola_id = $1 FOR UPDATE', [escolaId]);
    // Uma descoberta não acrescenta nada à que já está aberta
    const aberta = await this.#um(`UPDATE fiscal_reposicoes SET copia_de = least(copia_de, $2::timestamptz), confirmada_em = NULL, series = NULL, proxima_em = clock_timestamp()
                                   WHERE escola_id = $1 AND terminada_em IS NULL AND $3 = 'registada' RETURNING id, ordem`, [escolaId, copiaDe, causa])
      ?? await this.#um('SELECT id, ordem FROM fiscal_reposicoes WHERE escola_id = $1 AND terminada_em IS NULL', [escolaId]);
    if (aberta) return aberta;
    return this.#um(`INSERT INTO fiscal_reposicoes (escola_id, copia_de, causa, ordem)
      VALUES ($1, $2, $3, greatest($4::int, (SELECT coalesce(max(ordem), 0) + 1 FROM fiscal_reposicoes WHERE escola_id = $1))) RETURNING id, ordem`, [escolaId, copiaDe, causa, ordem]);
  }

  /** A que está por confirmar e na hora, só para quem a levou durante algum tempo, ou null. */
  reservar(escolaId, segundos) {
    return this.#um(`UPDATE fiscal_reposicoes SET proxima_em = ${DAQUI_A('$2')}, tentativas = tentativas + 1
                     WHERE escola_id = $1 AND confirmada_em IS NULL AND proxima_em <= clock_timestamp()
                     RETURNING id, ordem, copia_de, tentativas, to_char(copia_de AT TIME ZONE 'Africa/Luanda', 'YYYY-MM-DD') AS desde`, [escolaId, segundos]);
  }

  adiar(id, escolaId, { segundos, falha }) {
    return this.#q(`UPDATE fiscal_reposicoes SET proxima_em = ${DAQUI_A('$3')}, ultima_falha = $4 WHERE id = $1 AND escola_id = $2 AND confirmada_em IS NULL`, [id, escolaId, segundos, falha]);
  }

  /** @returns {Promise<boolean>} false se já não estava por confirmar */
  async confirmar(id, escolaId, series) {
    return (await this.#q(`UPDATE fiscal_reposicoes SET series = $3, confirmada_em = clock_timestamp(), proxima_em = NULL, ultima_falha = NULL
                           WHERE id = $1 AND escola_id = $2 AND confirmada_em IS NULL RETURNING id`, [id, escolaId, JSON.stringify(series)])).length > 0;
  }

  /** Se a escola tem uma por confirmar com a AGT. */
  async porConfirmarNaEscola(escolaId) {
    return (await this.#um('SELECT EXISTS (SELECT 1 FROM fiscal_reposicoes WHERE escola_id = $1 AND confirmada_em IS NULL) AS sim', [escolaId])).sim;
  }

  /** As séries por fechar, com o último número que demos e o código do estabelecimento na AGT. */
  seriesAConfirmar(escolaId, { nif, ambiente }) {
    return this.#q(`SELECT s.codigo, s.proximo - 1 AS ultimo, e.codigo_agt AS estabelecimento FROM fiscal_series s JOIN fiscal_estabelecimentos e ON e.id = s.estabelecimento_id
                    WHERE s.escola_id = $1 AND s.nif = $2 AND s.ambiente = $3 AND s.estado <> 'F' AND NOT s.formacao AND e.codigo_agt IS NOT NULL ORDER BY s.registada_em, s.id`, [escolaId, nif, ambiente]);
  }

  /** Fecha todas as séries que podiam repetir números. */
  fecharSeries(escolaId, { nif, ambiente }) {
    return this.#q(`UPDATE fiscal_series SET estado = 'F' WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND estado <> 'F' AND NOT formacao`, [escolaId, nif, ambiente]);
  }

  /** Dos números que a AGT tem, os que não estão aqui. @param {string[]} numeros @returns {Promise<string[]>} */
  async desconhecidos(escolaId, { nif, ambiente }, numeros) {
    return (await this.#q(`SELECT n.numero FROM unnest($4::text[]) AS n(numero)
                           WHERE NOT EXISTS (SELECT 1 FROM fiscal_documentos d WHERE d.escola_id = $1 AND d.emissor_nif = $2 AND d.ambiente = $3 AND d.numero = n.numero)`,
    [escolaId, nif, ambiente, numeros])).map((l) => l.numero);
  }

  guardarRecuperado(escolaId, reposicaoId, { nif, ambiente }, { numero, tipo, data, total }) {
    return this.#q(`INSERT INTO fiscal_recuperados (escola_id, reposicao_id, nif, ambiente, numero, tipo, data, total) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT DO NOTHING`, [escolaId, reposicaoId, nif, ambiente, numero, tipo, data, total]);
  }

  /** Volta a abrir a emissão se a AGT já confirmou e cada estabelecimento em uso já tem outra série de facturas-recibo deste ano. @returns {Promise<boolean>} */
  async terminar(escolaId, { nif, ambiente, ano }) {
    return (await this.#q(`UPDATE fiscal_reposicoes SET terminada_em = clock_timestamp()
      WHERE escola_id = $1 AND confirmada_em IS NOT NULL AND terminada_em IS NULL
        AND EXISTS (SELECT 1 FROM fiscal_estabelecimentos e WHERE e.escola_id = $1 AND e.activo AND e.codigo_agt IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM fiscal_estabelecimentos e WHERE e.escola_id = $1 AND e.activo AND e.codigo_agt IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM fiscal_series s WHERE s.escola_id = $1 AND s.estabelecimento_id = e.id AND s.nif = $2 AND s.ambiente = $3 AND s.ano = $4
                            AND s.tipo = 'FR' AND s.estado <> 'F' AND NOT s.contingencia AND NOT s.formacao AND NOT s.recuperacao))
      RETURNING id`, [escolaId, nif, ambiente, ano])).length > 0;
  }

  // ------------------------------------------------------------------ O duplicado

  /** Se alguma vez se repôs uma cópia nesta escola: só então há facturas que só existem no duplicado. */
  async houve(escolaId) { return (await this.#um('SELECT EXISTS (SELECT 1 FROM fiscal_reposicoes WHERE escola_id = $1) AS sim', [escolaId])).sim; }

  /** A factura que a AGT tem com este número e nós não, bloqueada, ou null. */
  recuperado(escolaId, { nif, ambiente }, numero) {
    return this.#um(`SELECT numero, to_char(data, 'YYYY-MM-DD') AS data, total::text AS total, pagamento_id FROM fiscal_recuperados
                     WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND numero = $4 FOR UPDATE`, [escolaId, nif, ambiente, numero]);
  }

  ligar(escolaId, { nif, ambiente }, numero, pagamentoId) {
    return this.#q('UPDATE fiscal_recuperados SET pagamento_id = $5 WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND numero = $4 AND pagamento_id IS NULL', [escolaId, nif, ambiente, numero, pagamentoId]);
  }

  /**
   * Liga os pagamentos registados com o duplicado na mão, enquanto a AGT não tinha respondido, às facturas que ela afinal tem.
   * Só se o valor for o mesmo.
   */
  ligarOsRegistados(escolaId, { nif, ambiente }) {
    return this.#q(`UPDATE fiscal_recuperados r SET pagamento_id = p.id FROM fiscal_por_facturar s JOIN pagamentos p ON p.id = s.pagamento_id
                    WHERE r.escola_id = $1 AND r.nif = $2 AND r.ambiente = $3 AND r.pagamento_id IS NULL AND s.escola_id = $1 AND s.origem = 'D'
                      AND r.numero = 'FR ' || s.origem_serie || '/' || s.origem_numero AND p.estado = 'valido' AND p.valor_total = r.total RETURNING r.numero`, [escolaId, nif, ambiente]);
  }

  /** O número da factura recuperada deste pagamento, ou null. */
  async doPagamento(pagamentoId, escolaId) {
    return (await this.#um('SELECT numero FROM fiscal_recuperados WHERE pagamento_id = $1 AND escola_id = $2', [pagamentoId, escolaId]))?.numero ?? null;
  }
}

/** Repositório das reposições: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioReposicoesFiscais extends RepositorioBase {
  #consultas = new ConsultasReposicoesFiscais((sql, p) => this.todos(sql, p));
  #chaves = new ConsultasChavesFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
  get chaves() { return this.#chaves; }

  /**
   * @template T
   * @param {(uow: { reposicoes: ConsultasReposicoesFiscais, facturacao: ConsultasFacturacao }) => Promise<T>} fn
   */
  emTransaccao(fn) {
    return this.transaccao((cliente) => fn({ reposicoes: ConsultasReposicoesFiscais.de(cliente), facturacao: ConsultasFacturacao.de(cliente) }));
  }
}
