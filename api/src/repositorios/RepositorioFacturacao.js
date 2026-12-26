import { RepositorioBase } from './RepositorioBase.js';
import { actualizar, inserir } from '../util/sql.js';

/**
 * O SQL da facturação electrónica: o interruptor da escola (escolas.facturacao_electronica), os dados fiscais
 * (fiscal_escolas) e os estabelecimentos (fiscal_estabelecimentos). As mesmas consultas servem fora e dentro de uma
 * transacção. A escola vai sempre como parâmetro, além da RLS. Responsabilidade única: só ler e gravar.
 */
export class ConsultasFacturacao {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** Para util/sql (inserir, actualizar), que pedem um executor com query(). */
  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  async ligada(escolaId) {
    return (await this.#um('SELECT facturacao_electronica AS ligada FROM escolas WHERE id = $1', [escolaId]))?.ligada === true;
  }

  dadosFiscais(escolaId, { bloquear = false } = {}) {
    return this.#um(`SELECT nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em, modo, ambiente
                     FROM fiscal_escolas WHERE escola_id = $1${bloquear ? ' FOR UPDATE' : ''}`, [escolaId]);
  }

  /** Cria ou substitui os dados fiscais da escola. O ambiente fica como estava. */
  gravarDadosFiscais(escolaId, d, utilizadorId) {
    return this.#q(`
      INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em, modo, actualizado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (escola_id) DO UPDATE SET nif = EXCLUDED.nif, nome_fiscal = EXCLUDED.nome_fiscal, morada_fiscal = EXCLUDED.morada_fiscal,
        regime_iva = EXCLUDED.regime_iva, codigo_actividade = EXCLUDED.codigo_actividade, adesao_agt_em = EXCLUDED.adesao_agt_em,
        modo = EXCLUDED.modo, actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()`,
    [escolaId, d.nif, d.nome_fiscal, d.morada_fiscal, d.regime_iva, d.codigo_actividade, d.adesao_agt_em, d.modo, utilizadorId]);
  }

  /** Os estabelecimentos da escola: os activos primeiro. */
  estabelecimentos(escolaId) {
    return this.#q(`SELECT id, codigo_agt, nome, morada, activo FROM fiscal_estabelecimentos
                    WHERE escola_id = $1 ORDER BY activo DESC, criado_em, nome`, [escolaId]);
  }

  estabelecimento(id, escolaId) {
    return this.#um(`SELECT id, codigo_agt, nome, morada, activo FROM fiscal_estabelecimentos
                     WHERE id = $1 AND escola_id = $2 FOR UPDATE`, [id, escolaId]);
  }

  /** Outro estabelecimento da escola com o mesmo nome ou o mesmo código da AGT (null se não houver). */
  estabelecimentoRepetido(escolaId, { nome, codigo_agt: codigoAgt }, excepto = null) {
    return this.#um(`SELECT nome, codigo_agt FROM fiscal_estabelecimentos
                     WHERE escola_id = $1 AND (lower(nome) = lower($2) OR codigo_agt = $3) AND ($4::uuid IS NULL OR id <> $4) LIMIT 1`,
    [escolaId, nome, codigoAgt, excepto]);
  }

  criarEstabelecimento(escolaId, linha, utilizadorId) {
    return inserir(this.#executor, 'fiscal_estabelecimentos', { escola_id: escolaId, ...linha, actualizado_por: utilizadorId });
  }

  actualizarEstabelecimento(id, escolaId, linha, utilizadorId) {
    return actualizar(this.#executor, 'fiscal_estabelecimentos', { id, escolaId },
      { ...linha, actualizado_por: utilizadorId, actualizado_em: new Date() });
  }
}

/** Repositório da facturação electrónica: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioFacturacao extends RepositorioBase {
  #consultas = new ConsultasFacturacao((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasFacturacao, eventos: any) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasFacturacao(async (sql, p) => (await cliente.query(sql, p)).rows), eventos));
  }
}
