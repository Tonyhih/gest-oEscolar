import { RepositorioBase } from './RepositorioBase.js';

const PENDENTES = `d.estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado') AND NOT d.formacao`;
const HA_MAIS_DE = (p) => `d.emitido_em < clock_timestamp() - ${p} * interval '1 hour'`;
/** Rejeitado e à espera de outro no lugar dele. Uma factura de um pagamento já anulado não precisa de outra. */
const POR_SUBSTITUIR = `d.estado = 'rejeitado' AND NOT d.formacao AND NOT EXISTS (SELECT 1 FROM fiscal_documentos n WHERE n.corrige_documento_id = d.id)
  AND (d.tipo = 'NC' OR EXISTS (SELECT 1 FROM pagamentos x WHERE x.id = d.pagamento_id AND x.estado = 'valido'))`;
const COM_FACTURA = `EXISTS (SELECT 1 FROM fiscal_documentos f WHERE f.pagamento_id = s.pagamento_id)`;

/** O documento e de quem é; numa nota de crédito, o pagamento e o aluno são os da factura. */
const DOCUMENTO = `d.id, d.numero, d.tipo, to_char(d.data, 'YYYY-MM-DD') AS data, d.total::float8 AS total, d.estado, d.ambiente <> 'producao' AS sem_valor_fiscal,
  r.numero AS factura, r.id AS factura_id, d.natureza, d.motivo, d.cliente_nome, d.cliente_nif, p.aluno_id, a.nome AS aluno_nome, p.numero || '/' || p.ano AS recibo`;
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
              WHERE s.escola_id = $1 AND p.estado = 'valido' AND NOT ${COM_FACTURA}) AS valor_por_facturar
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
                           s.motivos, p.aluno_id, a.nome AS aluno_nome
                    FROM fiscal_por_facturar s JOIN pagamentos p ON p.id = s.pagamento_id JOIN alunos a ON a.id = p.aluno_id
                    WHERE s.escola_id = $1 AND p.estado = 'valido' AND NOT ${COM_FACTURA} ORDER BY p.data_pagamento, p.numero LIMIT $2`, [escolaId, limite]);
  }
}

/** Repositório do acompanhamento: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioAcompanhamentoFiscal extends RepositorioBase {
  #consultas = new ConsultasAcompanhamentoFiscal((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
