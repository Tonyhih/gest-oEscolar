import { RepositorioBase } from './RepositorioBase.js';
import { actualizar, inserir } from '../util/sql.js';
import { ConteudoFiscal } from '../dominio/facturacao/index.js';

// Tudo em texto e sempre com a mesma forma: não depende do fuso, do formato das datas nem das casas decimais da coluna
const DATA = (c) => `to_char(${c}, 'YYYY-MM-DD')`;
const NUMERO = (c) => `trim_scale(${c})::text`;
const ESPECIAIS = {
  data: DATA, data_servico: DATA, origem_data: DATA, mes: DATA, emitido_em: (c) => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
  liquido: NUMERO, imposto: NUMERO, total: NUMERO, preco_base: NUMERO, preco_unitario: NUMERO, desconto: NUMERO, taxa: NUMERO,
};
const emTexto = (tabela, coluna) => (ESPECIAIS[coluna] ?? ((c) => `${c}::text`))(`${tabela}.${coluna}`);

const SQL_DOCUMENTO = `
  SELECT ${ConteudoFiscal.COLUNAS.map((c) => `${emTexto('d', c)} AS ${c}`).join(', ')}, d.resumo, d.resumo_anterior, d.estado,
         (SELECT c.numero FROM fiscal_documentos c WHERE c.id = d.corrige_documento_id) AS corrige_numero,
         (SELECT r.numero FROM fiscal_documentos r WHERE r.id = d.referencia_documento_id) AS referencia_numero,
         (SELECT a.numero FROM fiscal_documentos a WHERE a.id = d.adiantamento_documento_id) AS adiantamento_numero,
         d.assinatura, (SELECT c.publica FROM fiscal_chaves c WHERE c.id = d.chave_id) AS chave_publica,
         coalesce((SELECT json_agg(json_build_object(${ConteudoFiscal.COLUNAS_LINHA.map((c) => `'${c}', ${emTexto('l', c)}`).join(', ')}) ORDER BY l.ordem)
                   FROM fiscal_linhas l WHERE l.documento_id = d.id), '[]') AS linhas
  FROM fiscal_documentos d`;

/**
 * O SQL que protege os documentos fiscais: lê-os como o resumo os quer (dominio/facturacao/ConteudoFiscal.js), fecha-os e
 * guarda o resultado das verificações (fiscal_verificacoes). Responsabilidade única: só ler e gravar.
 */
export class ConsultasIntegridadeFiscal {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta por outro módulo. */
  static de(cliente) { return new ConsultasIntegridadeFiscal(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  /** O documento acabado de gravar, tal como ficou na base, com as linhas. */
  documento(id, escolaId) { return this.#um(`${SQL_DOCUMENTO} WHERE d.id = $1 AND d.escola_id = $2`, [id, escolaId]); }

  /** O resumo do documento anterior da mesma série; null se este for o primeiro. */
  async resumoAnterior(id, escolaId) {
    return (await this.#um(`SELECT a.resumo FROM fiscal_documentos d JOIN fiscal_documentos a ON a.serie_id = d.serie_id AND a.sequencia = d.sequencia - 1
                            WHERE d.id = $1 AND d.escola_id = $2`, [id, escolaId]))?.resumo ?? null;
  }

  fechar(id, escolaId, { resumo, anterior }) {
    return actualizar(this.#executor, 'fiscal_documentos', { id, escolaId }, { resumo_anterior: anterior, resumo });
  }

  // ------------------------------------------------------------------ Verificar

  /** As séries da escola e o maior número gravado em cada uma, vistos no mesmo instante. */
  series(escolaId) {
    return this.#q(`SELECT s.id, s.codigo, s.primeiro, s.proximo, (SELECT max(d.sequencia) FROM fiscal_documentos d WHERE d.serie_id = s.id) AS maior
                    FROM fiscal_series s WHERE s.escola_id = $1 ORDER BY s.registada_em, s.id`, [escolaId]);
  }

  /** Uma parte dos documentos de uma série, por ordem: os que vêm depois de um número, até outro. */
  documentosDaSerie(escolaId, serieId, { depoisDe, ate, limite }) {
    return this.#q(`${SQL_DOCUMENTO} WHERE d.escola_id = $1 AND d.serie_id = $2 AND d.sequencia > $3 AND d.sequencia <= $4 ORDER BY d.sequencia LIMIT $5`,
      [escolaId, serieId, depoisDe, ate, limite]);
  }

  /** Até onde a última verificação sem problemas conferiu cada série, e com que resumo. */
  async ultimasPontas(escolaId) {
    return (await this.#um('SELECT pontas FROM fiscal_verificacoes WHERE escola_id = $1 AND integra ORDER BY verificada_em DESC LIMIT 1', [escolaId]))?.pontas ?? [];
  }

  gravarVerificacao(escolaId, { documentos, problemas, totalProblemas, pontas }) {
    return inserir(this.#executor, 'fiscal_verificacoes', { escola_id: escolaId, documentos, total_problemas: totalProblemas,
      problemas: JSON.stringify(problemas), pontas: JSON.stringify(pontas) });
  }

  /**
   * As escolas com séries ou já verificadas, mesmo que alguém tenha apagado tudo. Só no contexto da plataforma.
   * @param {Date|null} [semVerificacaoDesde] deixa de fora as que já foram verificadas desde então
   */
  escolasAVerificar(semVerificacaoDesde = null) {
    return this.#q(`SELECT e.id, e.codigo FROM escolas e WHERE (EXISTS (SELECT 1 FROM fiscal_series s WHERE s.escola_id = e.id)
                      OR EXISTS (SELECT 1 FROM fiscal_verificacoes v WHERE v.escola_id = e.id))
                      AND NOT EXISTS (SELECT 1 FROM fiscal_verificacoes v WHERE v.escola_id = e.id AND v.verificada_em >= $1::timestamptz) ORDER BY e.codigo`, [semVerificacaoDesde]);
  }
}

/** Repositório da integridade fiscal: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioIntegridadeFiscal extends RepositorioBase {
  #consultas = new ConsultasIntegridadeFiscal((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
