import { RepositorioBase } from './RepositorioBase.js';

const PENDENTES = `d.estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado') AND NOT d.formacao`;
const HA_MAIS_DE = (p) => `d.emitido_em < clock_timestamp() - ${p} * interval '1 hour'`;
/** Rejeitado e à espera de outro no lugar dele. Uma factura de um pagamento já anulado não precisa de outra, nem uma nota de crédito de uma factura que já se anulou. */
const POR_SUBSTITUIR = `d.estado = 'rejeitado' AND NOT d.formacao AND NOT EXISTS (SELECT 1 FROM fiscal_documentos n WHERE n.corrige_documento_id = d.id)
  AND CASE d.tipo WHEN 'NC' THEN NOT EXISTS (SELECT 1 FROM fiscal_documentos o WHERE o.referencia_documento_id = d.referencia_documento_id AND o.natureza = 'anulacao' AND o.estado NOT IN ('rejeitado', 'anulado'))
      ELSE EXISTS (SELECT 1 FROM pagamentos x WHERE x.id = d.pagamento_id AND x.estado = 'valido') END`;
const COM_FACTURA = `(EXISTS (SELECT 1 FROM fiscal_documentos f WHERE f.pagamento_id = s.pagamento_id) OR EXISTS (SELECT 1 FROM fiscal_recuperados x WHERE x.pagamento_id = s.pagamento_id))`;
const POR_VER = `resolvida_em IS NULL AND vista_em IS NULL`;
/** As facturas de adiantamento (f) com meses (c) que já começaram, ainda sem factura e com alguma coisa por devolver. */
export const MESES_POR_FACTURAR = `fiscal_documentos f JOIN pagamentos p ON p.id = f.pagamento_id AND p.estado = 'valido'
  JOIN fiscal_linhas l ON l.documento_id = f.id JOIN cobrancas c ON c.id = l.cobranca_id AND c.mes_referencia <= (clock_timestamp() AT TIME ZONE 'Africa/Luanda')::date
  WHERE f.tipo = 'FA' AND f.estado = 'valido' AND NOT EXISTS (SELECT 1 FROM fiscal_documentos m WHERE m.adiantamento_documento_id = f.id AND m.mes = date_trunc('month', c.mes_referencia))
    AND l.liquido + l.imposto > (SELECT coalesce(sum(x.liquido + x.imposto), 0) FROM fiscal_documentos n JOIN fiscal_linhas x ON x.documento_id = n.id
                                 WHERE n.referencia_documento_id = f.id AND n.estado NOT IN ('rejeitado', 'anulado') AND x.ordem_original = l.ordem)`;

/** O documento e de quem é; numa nota de crédito, o pagamento e o aluno são os da factura. */
const DOCUMENTO = `d.id, d.numero, d.tipo, to_char(d.data, 'YYYY-MM-DD') AS data, d.total::float8 AS total, d.estado, d.ambiente <> 'producao' AS sem_valor_fiscal,
  r.numero AS factura, r.id AS factura_id, to_char(d.mes, 'YYYY-MM') AS mes, d.natureza, d.motivo, d.cliente_nome, d.cliente_nif, p.aluno_id, a.nome AS aluno_nome, p.numero || '/' || p.ano AS recibo`;
const DE_QUEM = `LEFT JOIN fiscal_documentos r ON r.id = d.referencia_documento_id
  JOIN pagamentos p ON p.id = coalesce(d.pagamento_id, r.pagamento_id) JOIN alunos a ON a.id = p.aluno_id`;
/** A última resposta da AGT ao documento, com os erros ou os avisos dela. */
const RESPOSTA = `(SELECT e.erros FROM fiscal_envio_documentos e WHERE e.documento_id = d.id AND e.resultado <> 'devolvido')`;

/** O SQL do ecrã do director: o que a AGT recusou, o que ainda não recebeu e o que ficou por facturar. Só lê. */
export class ConsultasAcompanhamentoFiscal {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Quantos há de cada coisa, mesmo dos que não cabem nas listas. */
  async totais(escolaId, { atraso, grave }) {
    return (await this.#q(`
      SELECT count(*) FILTER (WHERE ${POR_SUBSTITUIR})::int AS rejeitados,
             count(*) FILTER (WHERE ${PENDENTES})::int AS a_espera,
             count(*) FILTER (WHERE ${PENDENTES} AND ${HA_MAIS_DE('$2')})::int AS atrasados,
             count(*) FILTER (WHERE ${PENDENTES} AND ${HA_MAIS_DE('$3')})::int AS atrasados_graves,
             (SELECT count(*)::int FROM fiscal_paragens g WHERE g.escola_id = $1 AND g.fim IS NULL AND g.motivo IN ('chave', 'adesao')) AS paragens_da_escola,
             (SELECT count(*)::int FROM fiscal_por_facturar s JOIN pagamentos p ON p.id = s.pagamento_id
              WHERE s.escola_id = $1 AND p.estado = 'valido' AND NOT ${COM_FACTURA}) AS por_facturar,
             (SELECT coalesce(sum(p.valor_total), 0)::float8 FROM fiscal_por_facturar s JOIN pagamentos p ON p.id = s.pagamento_id
              WHERE s.escola_id = $1 AND p.estado = 'valido' AND NOT ${COM_FACTURA}) AS valor_por_facturar,
             (SELECT count(*)::int FROM fiscal_diferencas x WHERE x.escola_id = $1 AND x.tipo <> 'comprador' AND ${POR_VER}) AS diferencas,
             (SELECT count(*)::int FROM fiscal_diferencas x WHERE x.escola_id = $1 AND x.tipo = 'comprador' AND ${POR_VER}) AS recusadas,
             (SELECT count(DISTINCT f.id)::int FROM ${MESES_POR_FACTURAR} AND f.escola_id = $1) AS adiantamentos,
             (SELECT to_char(min(p.data_pagamento), 'YYYY-MM-DD') FROM fiscal_por_facturar s JOIN pagamentos p ON p.id = s.pagamento_id
              WHERE s.escola_id = $1 AND p.estado = 'valido' AND NOT ${COM_FACTURA}) AS por_facturar_desde,
             (SELECT count(*)::int FROM fiscal_contingencias x WHERE x.escola_id = $1 AND x.avisada_em IS NULL) AS contingencias_por_avisar
      FROM fiscal_documentos d WHERE d.escola_id = $1 AND d.estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado', 'rejeitado')`, [escolaId, atraso, grave]))[0];
  }

  rejeitados({ escolaId, limite }) {
    return this.#q(`SELECT ${DOCUMENTO}, coalesce(${RESPOSTA}, '[]') AS erros FROM fiscal_documentos d ${DE_QUEM}
                    WHERE d.escola_id = $1 AND ${POR_SUBSTITUIR} ORDER BY d.emitido_em, d.id LIMIT $2`, [escolaId, limite]);
  }

  atrasados({ escolaId, limite, horas }) {
    return this.#q(`SELECT ${DOCUMENTO}, floor(extract(epoch FROM clock_timestamp() - d.emitido_em) / 3600)::int AS horas FROM fiscal_documentos d ${DE_QUEM}
                    WHERE d.escola_id = $1 AND ${PENDENTES} AND ${HA_MAIS_DE('$3')} ORDER BY d.emitido_em, d.id LIMIT $2`, [escolaId, limite, horas]);
  }

  /** Porque é que os envios desta escola estão parados, desde quando e quantos documentos esperam por isso. */
  paragens(escolaId) {
    return this.#q(`SELECT g.id, g.motivo, g.codigo, g.inicio, s.codigo AS serie FROM fiscal_paragens g LEFT JOIN fiscal_series s ON s.id = g.serie_id
                    WHERE g.escola_id = $1 AND g.fim IS NULL ORDER BY g.inicio, g.id`, [escolaId]);
  }

  /** Os últimos que a AGT aceitou com penalização. */
  comAviso({ escolaId, limite }) {
    return this.#q(`SELECT ${DOCUMENTO}, ${RESPOSTA} AS avisos FROM fiscal_documentos d ${DE_QUEM}
                    WHERE d.escola_id = $1 AND d.id IN (SELECT e.documento_id FROM fiscal_envio_documentos e WHERE e.escola_id = $1 AND e.resultado = 'valido_com_aviso'
                                                          AND e.decidido_em > clock_timestamp() - interval '30 days')
                    ORDER BY d.emitido_em DESC, d.id LIMIT $2`, [escolaId, limite]);
  }

  notasCredito({ escolaId, limite }) {
    return this.#q(`SELECT ${DOCUMENTO} FROM fiscal_documentos d ${DE_QUEM} WHERE d.escola_id = $1 AND d.tipo = 'NC' AND NOT d.formacao
                    ORDER BY d.emitido_em DESC, d.id LIMIT $2`, [escolaId, limite]);
  }

  /** Os pagamentos registados sem factura, os mais antigos primeiro. */
  porFacturar({ escolaId, limite }) {
    return this.#q(`SELECT p.id AS pagamento_id, p.numero || '/' || p.ano AS recibo, to_char(p.data_pagamento, 'YYYY-MM-DD') AS data, p.valor_total::float8 AS total,
                           s.motivos, s.estabelecimento_id, p.aluno_id, a.nome AS aluno_nome
                    FROM fiscal_por_facturar s JOIN pagamentos p ON p.id = s.pagamento_id JOIN alunos a ON a.id = p.aluno_id
                    WHERE s.escola_id = $1 AND p.estado = 'valido' AND NOT ${COM_FACTURA} ORDER BY p.data_pagamento, p.numero LIMIT $2`, [escolaId, limite]);
  }

  /** As facturas de adiantamento com meses que já começaram e ainda não têm factura. */
  adiantamentos({ escolaId, limite }) {
    return this.#q(`SELECT f.id, f.numero, f.total::float8 AS total, p.numero || '/' || p.ano AS recibo, p.aluno_id, a.nome AS aluno_nome, f.meses
                    FROM (SELECT f.id, f.numero, f.total, f.pagamento_id, array_agg(DISTINCT to_char(c.mes_referencia, 'YYYY-MM')) AS meses FROM ${MESES_POR_FACTURAR} AND f.escola_id = $1
                          GROUP BY f.id, f.numero, f.total, f.pagamento_id) f
                    JOIN pagamentos p ON p.id = f.pagamento_id JOIN alunos a ON a.id = p.aluno_id ORDER BY f.meses, a.nome, f.id LIMIT $2`, [escolaId, limite]);
  }

  /** As mesmas, de todas as escolas com o módulo ligado: as mais antigas primeiro (só no contexto da plataforma). */
  porRegularizar(ambientes, limite) {
    return this.#q(`SELECT f.id, f.escola_id, e.codigo FROM (SELECT f.id, f.escola_id, f.ambiente, f.emitido_em FROM ${MESES_POR_FACTURAR} GROUP BY f.id) f JOIN escolas e ON e.id = f.escola_id
                    WHERE e.facturacao_electronica AND f.ambiente = ANY($1) ORDER BY f.emitido_em, f.id LIMIT $2`, [ambientes, limite]);
  }

  // ------------------------------------------------------------------ Séries, falhas e conferência

  /** As séries por fechar, menos as de formação, com quantos números faltam. */
  series(escolaId) {
    return this.#q(`SELECT s.id, s.codigo, s.tipo, s.ano, s.contingencia, s.recuperacao, s.estado, s.proximo - s.primeiro AS usados, s.ultimo - s.proximo + 1 AS faltam, e.nome AS estabelecimento
                    FROM fiscal_series s JOIN fiscal_estabelecimentos e ON e.id = s.estabelecimento_id
                    WHERE s.escola_id = $1 AND s.estado <> 'F' AND NOT s.formacao ORDER BY s.ano, e.nome, s.recuperacao, s.contingencia, s.tipo DESC, s.estado DESC`, [escolaId]);
  }

  /** As que se pediram à AGT e ainda não vieram, com a recusa dela, se a houve. */
  pedidosDeSeries(escolaId) {
    return this.#q(`SELECT p.id, p.tipo, p.ano, p.contingencia, p.recuperacao, p.pedido_em, coalesce(p.erros, '[]') AS erros, e.nome AS estabelecimento
                    FROM fiscal_pedidos_series p JOIN fiscal_estabelecimentos e ON e.id = p.estabelecimento_id
                    WHERE p.escola_id = $1 AND p.terminado_em IS NULL ORDER BY p.ano, e.nome, p.recuperacao, p.contingencia, p.tipo <> 'FR', p.tipo`, [escolaId]);
  }

  /** As contingências a decorrer ou de que a AGT ainda não foi informada, com as facturas que saíram assim. */
  contingencias({ escolaId, limite }) {
    return this.#q(`SELECT k.id, k.inicio, k.fim, k.avisada_em,
                           (SELECT count(*)::int FROM fiscal_documentos d WHERE d.escola_id = k.escola_id AND d.emissor_nif = k.nif AND d.ambiente = k.ambiente AND d.contingencia
                              AND d.emitido_em >= k.inicio AND (k.fim IS NULL OR d.emitido_em <= k.fim)) AS documentos
                    FROM fiscal_contingencias k WHERE k.escola_id = $1 AND (k.fim IS NULL OR k.avisada_em IS NULL) ORDER BY k.inicio DESC LIMIT $2`, [escolaId, limite]);
  }

  /** A última cópia da base reposta, enquanto a emissão estiver fechada ou houver facturas por ligar. */
  reposicao(escolaId) {
    return this.#q(`SELECT r.ordem, r.copia_de, r.causa, r.registada_em, r.confirmada_em, r.terminada_em, coalesce(r.series, '[]') AS series
                    FROM fiscal_reposicoes r WHERE r.escola_id = $1 AND (r.terminada_em IS NULL
                      OR EXISTS (SELECT 1 FROM fiscal_recuperados x WHERE x.escola_id = $1 AND x.pagamento_id IS NULL AND x.tipo IN ('FR', 'FA'))) ORDER BY r.ordem DESC LIMIT 1`, [escolaId]);
  }

  /** As facturas que a AGT tem e a cópia não trouxe, à espera de que se registe outra vez o pagamento. */
  porRecuperar({ escolaId, limite }) {
    return this.#q(`SELECT numero, to_char(data, 'YYYY-MM-DD') AS data, total::float8 AS total FROM fiscal_recuperados
                    WHERE escola_id = $1 AND pagamento_id IS NULL AND tipo IN ('FR', 'FA') ORDER BY data, numero LIMIT $2`, [escolaId, limite]);
  }

  /** O que a conferência encontrou e o director ainda não viu. */
  diferencas({ escolaId, limite }) {
    return this.#q(`SELECT x.id, x.tipo, x.numero, to_char(x.dia, 'YYYY-MM-DD') AS dia, x.total_agt::float8 AS total_agt, x.encontrada_em, d.total::float8 AS total, d.id AS documento_id, x.recusa_motivo,
                           (d.estado = 'valido' AND p.estado = 'valido') AS vale,
                           EXISTS (SELECT 1 FROM fiscal_documentos n WHERE n.referencia_documento_id = d.id AND n.mes IS NULL AND n.estado NOT IN ('rejeitado', 'anulado')) AS com_nota,
                           p.aluno_id, a.nome AS aluno_nome
                    FROM fiscal_diferencas x LEFT JOIN fiscal_documentos d ON d.id = x.documento_id LEFT JOIN fiscal_documentos r ON r.id = d.referencia_documento_id
                    LEFT JOIN pagamentos p ON p.id = coalesce(d.pagamento_id, r.pagamento_id) LEFT JOIN alunos a ON a.id = p.aluno_id
                    WHERE x.escola_id = $1 AND x.resolvida_em IS NULL AND x.vista_em IS NULL ORDER BY x.encontrada_em, x.numero LIMIT $2`, [escolaId, limite]);
  }

  /** O último dia que se comparou com a AGT, e quando. */
  ultimaConferencia(escolaId) {
    return this.#q(`SELECT to_char(dia, 'YYYY-MM-DD') AS dia, feita_em, na_agt, aqui FROM fiscal_conferencias WHERE escola_id = $1 AND volta = 1 ORDER BY dia DESC LIMIT 1`, [escolaId]);
  }
}

/** Repositório do acompanhamento: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioAcompanhamentoFiscal extends RepositorioBase {
  #consultas = new ConsultasAcompanhamentoFiscal((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
