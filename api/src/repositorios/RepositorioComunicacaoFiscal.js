import { SituacaoDaEmissao } from '../dominio/facturacao/index.js';

/**
 * O SQL da comunicação de uma escola com a AGT: quando ela respondeu pela última vez (fiscal_comunicacao), as vezes em que se
 * emitiu em contingência (fiscal_contingencias) e o que daí resulta para a emissão. Responsabilidade única: só ler e gravar.
 */
export class ConsultasComunicacaoFiscal {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta. */
  static de(cliente) { return new ConsultasComunicacaoFiscal(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** A AGT respondeu. entrega: a uma entrega de facturas. */
  respondeu(escolaId, { nif, ambiente }, { entrega = false } = {}) {
    return this.#q(`INSERT INTO fiscal_comunicacao (escola_id, nif, ambiente, ultima_resposta_em, ultima_entrega_em)
                    VALUES ($1, $2, $3, clock_timestamp(), CASE WHEN $4 THEN clock_timestamp() END)
                    ON CONFLICT (escola_id, nif, ambiente) DO UPDATE SET ultima_resposta_em = EXCLUDED.ultima_resposta_em,
                      ultima_entrega_em = coalesce(EXCLUDED.ultima_entrega_em, fiscal_comunicacao.ultima_entrega_em)`, [escolaId, nif, ambiente, entrega]);
  }

  /** A AGT voltou a receber facturas. @returns {Promise<boolean>} se a escola estava em contingência */
  async terminar(escolaId, { nif, ambiente }) {
    return (await this.#q(`UPDATE fiscal_contingencias SET fim = clock_timestamp() WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND fim IS NULL RETURNING id`, [escolaId, nif, ambiente])).length > 0;
  }

  /**
   * Se a escola pode emitir agora e se é em contingência. Conta como falta de resposta da AGT só o tempo em que há facturas à
   * espera dela; e como falta de entrega, só o tempo em que um envio falha.
   * @returns {Promise<SituacaoDaEmissao>}
   */
  async situacao(escolaId, { nif, ambiente }) {
    return SituacaoDaEmissao.daLinha(await this.#um(`
      SELECT clock_timestamp() AS agora, c.ultima_entrega_em::text AS ultima_entrega,
        coalesce((SELECT v.integra FROM fiscal_verificacoes v WHERE v.escola_id = $1 ORDER BY v.verificada_em DESC LIMIT 1), true) AS integra,
        EXISTS (SELECT 1 FROM fiscal_reposicoes r WHERE r.escola_id = $1 AND r.terminada_em IS NULL) AS reposicao,
        EXISTS (SELECT 1 FROM fiscal_contingencias k WHERE k.escola_id = $1 AND k.nif = $2 AND k.ambiente = $3 AND k.fim IS NULL) AS contingencia_aberta,
        CASE WHEN d.desde IS NOT NULL THEN greatest(d.desde, c.ultima_resposta_em) END AS sem_resposta_desde,
        CASE WHEN v.desde IS NOT NULL THEN greatest(v.desde, c.ultima_entrega_em) END AS sem_entrega_desde
      FROM (SELECT min(x.emitido_em) AS desde FROM fiscal_documentos x WHERE x.escola_id = $1 AND x.emissor_nif = $2 AND x.ambiente = $3 AND NOT x.formacao
              AND x.estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado')) d
      CROSS JOIN (SELECT min(e.criado_em) AS desde FROM fiscal_envios e WHERE e.escola_id = $1 AND e.nif = $2 AND e.ambiente = $3
                    AND e.estado = 'por_entregar' AND e.ultima_falha IS NOT NULL
                    AND NOT EXISTS (SELECT 1 FROM fiscal_paragens p WHERE p.escola_id = $1 AND p.fim IS NULL AND p.motivo <> 'serie')) v
      LEFT JOIN fiscal_comunicacao c ON c.escola_id = $1 AND c.nif = $2 AND c.ambiente = $3`, [escolaId, nif, ambiente]));
  }

  /**
   * Regista que a escola começou a emitir em contingência.
   * @param {string|null} ultimaEntrega a que se viu em situacao: se entretanto a AGT recebeu outra, já não começa. Comparam-se as entregas e não as horas,
   *   porque uma entrega pode ter hora anterior e só ficar gravada depois
   * @returns {Promise<boolean>} false se já lá estava, ou se já não é preciso
   */
  async comecar(escolaId, { nif, ambiente }, ultimaEntrega) {
    return (await this.#q(`INSERT INTO fiscal_contingencias (escola_id, nif, ambiente)
                           SELECT $1::uuid, $2::text, $3::text WHERE (SELECT c.ultima_entrega_em FROM fiscal_comunicacao c
                             WHERE c.escola_id = $1 AND c.nif = $2 AND c.ambiente = $3) IS NOT DISTINCT FROM $4::timestamptz
                           ON CONFLICT (escola_id, nif, ambiente) WHERE fim IS NULL DO NOTHING RETURNING id`, [escolaId, nif, ambiente, ultimaEntrega])).length > 0;
  }

  /** O director informou a AGT, como a lei manda. @returns {Promise<{ id: string, inicio: Date }|null>} null se não houver essa contingência, ou se já estava dito */
  marcarAvisada(id, escolaId, utilizadorId) {
    return this.#um(`UPDATE fiscal_contingencias SET avisada_em = clock_timestamp(), avisada_por = $3
                     WHERE id = $1 AND escola_id = $2 AND avisada_em IS NULL RETURNING id, inicio`, [id, escolaId, utilizadorId]);
  }
}
