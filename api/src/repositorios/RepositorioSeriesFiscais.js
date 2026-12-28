import { RepositorioBase } from './RepositorioBase.js';
import { ConsultasChavesFiscais } from './RepositorioChavesFiscais.js';
import { ConsultasFacturacao } from './RepositorioFacturacao.js';
import { ConsultasReposicoesFiscais } from './RepositorioReposicoesFiscais.js';

const DAQUI_A = (p) => `clock_timestamp() + ${p} * interval '1 second'`;
const USO = 'id, estabelecimento_id AS "estabelecimentoId", tipo, ano, contingencia, recuperacao';

/** O SQL dos pedidos de séries à AGT (fiscal_pedidos_series) e das séries que se abrem e fecham com eles. Responsabilidade única: só ler e gravar. */
export class ConsultasSeriesFiscais {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta. */
  static de(cliente) { return new ConsultasSeriesFiscais(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /**
   * As escolas a que podem faltar séries: as que já facturam pelo PJschool e as que acabaram de pedir as primeiras. Só no contexto
   * da plataforma.
   * @param {string[]} ambientes os que têm ligação
   */
  escolasAConferir(ambientes) {
    return this.#q(`SELECT e.id, e.codigo FROM escolas e JOIN fiscal_escolas f ON f.escola_id = e.id
                    WHERE e.facturacao_electronica AND f.ambiente = ANY($1)
                      AND (EXISTS (SELECT 1 FROM fiscal_series s WHERE s.escola_id = e.id AND NOT s.formacao)
                           OR EXISTS (SELECT 1 FROM fiscal_pedidos_series p WHERE p.escola_id = e.id AND p.terminado_em IS NULL)) ORDER BY e.codigo`, [ambientes]);
  }

  /**
   * As séries de outras escolas com o mesmo NIF: nas listas da AGT vêm todas juntas. Só no contexto da plataforma.
   * @returns {Promise<string[]>}
   */
  async deOutrasEscolas(escolaId, { nif, ambiente }) {
    return (await this.#q('SELECT codigo FROM fiscal_series WHERE nif = $1 AND ambiente = $2 AND escola_id <> $3', [nif, ambiente, escolaId])).map((s) => s.codigo);
  }

  /** Os estabelecimentos em uso que já têm o código da AGT, fixos até ao fim da transacção. @returns {Promise<string[]>} */
  async estabelecimentos(escolaId) {
    return (await this.#q(`SELECT id FROM fiscal_estabelecimentos WHERE escola_id = $1 AND activo AND codigo_agt IS NOT NULL ORDER BY criado_em, id FOR SHARE`, [escolaId])).map((e) => e.id);
  }

  /** As séries por fechar, menos as de formação. */
  abertas(escolaId, { nif, ambiente }) {
    return this.#q(`SELECT id, estabelecimento_id, tipo, ano, contingencia, formacao, recuperacao, codigo, primeiro, ultimo, proximo, estado, ultima_emissao_em
                    FROM fiscal_series WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND estado <> 'F' AND NOT formacao ORDER BY registada_em, id`, [escolaId, nif, ambiente]);
  }

  /** Fecha as séries dos anos anteriores a este. @returns {Promise<{ codigo: string }[]>} */
  fecharAnteriores(escolaId, ano) {
    return this.#q(`UPDATE fiscal_series SET estado = 'F' WHERE escola_id = $1 AND ano < $2 AND estado <> 'F' RETURNING codigo`, [escolaId, ano]);
  }

  pendentes(escolaId) {
    return this.#q(`SELECT ${USO}, nif, ambiente FROM fiscal_pedidos_series WHERE escola_id = $1 AND terminado_em IS NULL FOR UPDATE`, [escolaId]);
  }

  /** @returns {Promise<boolean>} false se já houver um igual por acabar */
  async pedir(escolaId, { nif, ambiente, estabelecimentoId, tipo, ano, contingencia, recuperacao }, utilizadorId = null) {
    return (await this.#q(`INSERT INTO fiscal_pedidos_series (escola_id, nif, ambiente, estabelecimento_id, tipo, ano, contingencia, recuperacao, pedido_por)
                           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING RETURNING id`,
    [escolaId, nif, ambiente, estabelecimentoId, tipo, ano, contingencia, recuperacao, utilizadorId])).length > 0;
  }

  /** Os que já não são precisos: a série apareceu, ou o estabelecimento deixou de se usar. */
  desistir(ids, escolaId) {
    return this.#q(`UPDATE fiscal_pedidos_series SET terminado_em = clock_timestamp(), proxima_em = NULL WHERE id = ANY($1::uuid[]) AND escola_id = $2`, [ids, escolaId]);
  }

  /** O director manda pedir já os que a AGT recusou. */
  apressar(escolaId) {
    return this.#q(`UPDATE fiscal_pedidos_series SET proxima_em = clock_timestamp() WHERE escola_id = $1 AND terminado_em IS NULL AND erros IS NOT NULL`, [escolaId]);
  }

  /** O próximo pedido que está na hora, só para quem o levou durante algum tempo; as normais primeiro. null se não houver. */
  reservar(escolaId, segundos) {
    return this.#um(`UPDATE fiscal_pedidos_series u SET proxima_em = ${DAQUI_A('$2')}, tentativas = tentativas + 1
      WHERE u.id = (SELECT p.id FROM fiscal_pedidos_series p WHERE p.escola_id = $1 AND p.terminado_em IS NULL AND p.proxima_em <= clock_timestamp()
                    ORDER BY p.ano, p.recuperacao, p.contingencia, p.tipo <> 'FR', p.tipo, p.id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING ${USO}, nif, ambiente, submissao, tentativas, (SELECT e.codigo_agt FROM fiscal_estabelecimentos e WHERE e.id = u.estabelecimento_id) AS estabelecimento`, [escolaId, segundos]);
  }

  /** O pedido, bloqueado, se ainda estiver por acabar e for a mesma submissão. */
  porAcabar(id, escolaId, submissao) {
    return this.#um('SELECT id FROM fiscal_pedidos_series WHERE id = $1 AND escola_id = $2 AND submissao = $3 AND terminado_em IS NULL FOR UPDATE', [id, escolaId, submissao]);
  }

  conceder(id, escolaId, serieId) {
    return this.#q(`UPDATE fiscal_pedidos_series SET terminado_em = clock_timestamp(), proxima_em = NULL, serie_id = $3, erros = NULL, ultima_falha = NULL
                    WHERE id = $1 AND escola_id = $2`, [id, escolaId, serieId]);
  }

  /** Sem resposta: repete-se o mesmo. */
  adiar(id, escolaId, { segundos, falha }) {
    return this.#q(`UPDATE fiscal_pedidos_series SET proxima_em = ${DAQUI_A('$3')}, ultima_falha = $4
                    WHERE id = $1 AND escola_id = $2 AND terminado_em IS NULL`, [id, escolaId, segundos, falha]);
  }

  /** Recusado: o próximo é outro pedido. */
  recusar(id, escolaId, { segundos, erros }) {
    return this.#q(`UPDATE fiscal_pedidos_series SET proxima_em = ${DAQUI_A('$3')}, erros = $4, ultima_falha = NULL, submissao = gen_random_uuid(), tentativas = 0
                    WHERE id = $1 AND escola_id = $2 AND terminado_em IS NULL`, [id, escolaId, segundos, JSON.stringify(erros)]);
  }
}

/** Repositório dos pedidos de séries: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioSeriesFiscais extends RepositorioBase {
  #consultas = new ConsultasSeriesFiscais((sql, p) => this.todos(sql, p));
  #chaves = new ConsultasChavesFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
  get chaves() { return this.#chaves; }

  /**
   * @template T
   * @param {(uow: { series: ConsultasSeriesFiscais, facturacao: ConsultasFacturacao, reposicoes: ConsultasReposicoesFiscais }, eventos: any) => Promise<T>} fn
   */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn({ series: ConsultasSeriesFiscais.de(cliente), facturacao: ConsultasFacturacao.de(cliente),
      reposicoes: ConsultasReposicoesFiscais.de(cliente) }, eventos));
  }
}
