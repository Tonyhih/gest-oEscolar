import { RepositorioBase } from './RepositorioBase.js';
import { ConsultasChavesFiscais } from './RepositorioChavesFiscais.js';
import { ConsultasFacturacao } from './RepositorioFacturacao.js';
import { ConsultasReposicoesFiscais } from './RepositorioReposicoesFiscais.js';

/** Quantos dias para trás se recuperam se o enviador tiver estado parado. */
const ATRASO_DIAS = 7;

/** O SQL da comparação diária com a AGT (fiscal_conferencias, fiscal_diferencas). Responsabilidade única: só ler e gravar. */
export class ConsultasConferenciaFiscal {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta. */
  static de(cliente) { return new ConsultasConferenciaFiscal(async (sql, p) => (await cliente.query(sql, p)).rows); }

  /**
   * Os dias por comparar: de cada escola, desde a primeira factura dela, os que já passaram a cada volta. Só no contexto da plataforma.
   * @param {string[]} ambientes @param {string} hoje aaaa-mm-dd @param {number[]} voltas quantos dias depois @param {number} limite
   * @returns {Promise<{ id: string, codigo: string, nif: string, ambiente: string, dia: string, volta: number }[]>}
   */
  porConferir(ambientes, hoje, voltas, limite) {
    return this.#q(`
      SELECT e.id, e.codigo, f.nif, f.ambiente, to_char(x.dia, 'YYYY-MM-DD') AS dia, v.volta
      FROM fiscal_escolas f JOIN escolas e ON e.id = f.escola_id
      JOIN LATERAL (SELECT min(d.data) AS primeira FROM fiscal_documentos d WHERE d.escola_id = e.id AND d.emissor_nif = f.nif AND d.ambiente = f.ambiente AND NOT d.formacao) p ON p.primeira IS NOT NULL
      CROSS JOIN unnest($3::int[]) AS v(volta)
      CROSS JOIN LATERAL (SELECT ($2::date - v.volta - n) AS dia FROM generate_series(0, ${ATRASO_DIAS - 1}) AS n) x
      WHERE e.facturacao_electronica AND f.ambiente = ANY($1) AND x.dia >= p.primeira
        AND NOT EXISTS (SELECT 1 FROM fiscal_conferencias c WHERE c.escola_id = e.id AND c.nif = f.nif AND c.ambiente = f.ambiente AND c.dia = x.dia AND c.volta = v.volta)
        AND NOT EXISTS (SELECT 1 FROM fiscal_reposicoes r WHERE r.escola_id = e.id AND r.terminada_em IS NULL)
      ORDER BY v.volta, x.dia, e.codigo LIMIT $4`, [ambientes, hoje, voltas, limite]);
  }

  /** As nossas de um dia. */
  doDia(escolaId, { nif, ambiente, dia }) {
    return this.#q(`SELECT id, numero, estado, total::text AS total FROM fiscal_documentos
                    WHERE escola_id = $1 AND emissor_nif = $2 AND ambiente = $3 AND data = $4 AND NOT formacao ORDER BY emitido_em, id`, [escolaId, nif, ambiente, dia]);
  }

  /** De que séries nossas são estes números que não temos, e se algum ainda está para sair daqui. @param {string[]} codigos */
  proximos(escolaId, { nif, ambiente }, codigos) {
    return this.#q(`SELECT codigo, proximo FROM fiscal_series WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND codigo = ANY($4::text[]) AND estado <> 'F'`, [escolaId, nif, ambiente, codigos]);
  }

  /** Guarda as diferenças de um dia: as novas entram, as que já lá estavam ficam, e as que deixaram de se ver resolvem-se. @returns {Promise<number>} quantas são novas */
  async guardarDiferencas(escolaId, { nif, ambiente, dia }, diferencas) {
    await this.#q(`UPDATE fiscal_diferencas SET resolvida_em = clock_timestamp()
                   WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND dia = $4 AND resolvida_em IS NULL AND tipo || ' ' || numero <> ALL($5::text[])`,
    [escolaId, nif, ambiente, dia, diferencas.map((d) => `${d.tipo} ${d.numero}`)]);
    let novas = 0;
    for (const d of diferencas) {
      novas += (await this.#q(`INSERT INTO fiscal_diferencas (escola_id, nif, ambiente, tipo, numero, documento_id, dia, total_agt) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                               ON CONFLICT (escola_id, nif, ambiente, tipo, numero) WHERE resolvida_em IS NULL DO NOTHING RETURNING id`,
      [escolaId, nif, ambiente, d.tipo, d.numero, d.documentoId, dia, d.totalAgt])).length;
    }
    return novas;
  }

  registar(escolaId, { nif, ambiente, dia, volta, naAgt, aqui, diferencas }) {
    return this.#q(`INSERT INTO fiscal_conferencias (escola_id, nif, ambiente, dia, volta, na_agt, aqui, diferencas) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
      [escolaId, nif, ambiente, dia, volta, naAgt, aqui, diferencas]);
  }

  // ------------------------------------------------------------------ Ensaio

  /**
   * O que a AGT verdadeira teria de um NIF em ensaio, para a simulada o dizer depois de reiniciar. Só no contexto da plataforma.
   */
  aceitesDoNif(nif, { de, ate }) {
    return this.#q(`SELECT numero, tipo, to_char(data, 'YYYY-MM-DD') AS data, total::float8 AS total FROM fiscal_documentos
                    WHERE emissor_nif = $1 AND ambiente = 'simulado' AND NOT formacao AND estado IN ('valido', 'anulado') AND data BETWEEN $2 AND $3 ORDER BY emitido_em, id`, [nif, de, ate]);
  }

  seriesDoNif(nif) {
    return this.#q(`SELECT s.codigo, s.tipo, s.ano, s.contingencia OR s.recuperacao AS contingencia, e.codigo_agt AS estabelecimento, s.proximo - 1 AS ultimo
                    FROM fiscal_series s JOIN fiscal_estabelecimentos e ON e.id = s.estabelecimento_id
                    WHERE s.nif = $1 AND s.ambiente = 'simulado' AND NOT s.formacao ORDER BY s.registada_em, s.id`, [nif]);
  }
}

/** Repositório da conferência diária: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioConferenciaFiscal extends RepositorioBase {
  #consultas = new ConsultasConferenciaFiscal((sql, p) => this.todos(sql, p));
  #chaves = new ConsultasChavesFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
  get chaves() { return this.#chaves; }

  /**
   * @template T
   * @param {(uow: { conferencia: ConsultasConferenciaFiscal, reposicoes: ConsultasReposicoesFiscais, facturacao: ConsultasFacturacao }) => Promise<T>} fn
   */
  emTransaccao(fn) {
    return this.transaccao((cliente) => fn({ conferencia: ConsultasConferenciaFiscal.de(cliente), reposicoes: ConsultasReposicoesFiscais.de(cliente), facturacao: ConsultasFacturacao.de(cliente) }));
  }
}
