import { RepositorioBase } from './RepositorioBase.js';
import { inserir } from '../util/sql.js';
import { ConsultasIntegridadeFiscal } from './RepositorioIntegridadeFiscal.js';

// Um documento parado só se assina de novo se a chave com que foi assinado já não valer (a AGT só aceita a última)
const POR_ASSINAR = `(d.estado = 'por_assinar' OR (d.estado = 'parado' AND EXISTS (SELECT 1 FROM fiscal_chaves v WHERE v.id = d.chave_id AND v.fim IS NOT NULL)))`;
const CHAVE_DO_DOCUMENTO = 'c.escola_id = d.escola_id AND c.nif = d.emissor_nif AND c.ambiente = d.ambiente AND c.fim IS NULL';
const CHAVE_EXISTE = `EXISTS (SELECT 1 FROM fiscal_chaves c WHERE ${CHAVE_DO_DOCUMENTO})`;

/** Um documento, só pela escola e pelo número: para deixar de fora os que se sabe que foram alterados. */
export const marcaDoDocumento = (escolaId, numero) => `${escolaId} ${numero}`;
export const NAO_ESTA_EM = (p) => `(d.escola_id::text || ' ' || d.numero) <> ALL(${p}::text[])`;

/**
 * O SQL das chaves das escolas (fiscal_chaves, sempre cifradas) e da assinatura dos documentos. Os documentos de formação não
 * se assinam: não vão para a AGT. Responsabilidade única: só ler e gravar.
 */
export class ConsultasChavesFiscais {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta por outro módulo. */
  static de(cliente) { return new ConsultasChavesFiscais(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  // ------------------------------------------------------------------ Guardar

  /** A impressão digital da chave que vale para este NIF e ambiente, ou null. */
  emVigor(escolaId, { nif, ambiente }) {
    return this.#um('SELECT id, impressao_digital FROM fiscal_chaves WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND fim IS NULL', [escolaId, nif, ambiente]);
  }

  /** Espera por quem estiver a assinar ou a enviar com ela e termina-a. */
  terminar(id, escolaId) { return this.#q('UPDATE fiscal_chaves SET fim = clock_timestamp() WHERE id = $1 AND escola_id = $2', [id, escolaId]); }

  /** @returns {Promise<any>} */
  guardar(escolaId, linha, utilizadorId) { return inserir(this.#executor, 'fiscal_chaves', { escola_id: escolaId, ...linha, registada_por: utilizadorId }); }

  /**
   * Tira da fila o que está assinado com uma chave que terminou, para se assinar com a nova. Devolve quantos. O que já entrou
   * num envio não se toca: a AGT pode tê-lo recebido com esta assinatura.
   */
  async pararAssinadosCom(chaveId, escolaId) {
    return (await this.#q(`UPDATE fiscal_documentos d SET estado = 'parado' WHERE d.chave_id = $1 AND d.escola_id = $2 AND d.estado = 'por_enviar'
                             AND NOT EXISTS (SELECT 1 FROM fiscal_envio_documentos e WHERE e.documento_id = d.id AND e.resultado IS NULL) RETURNING d.id`, [chaveId, escolaId])).length;
  }

  /** A chave que vale para este NIF e ambiente, fixa até ao fim da transacção: ninguém a troca a meio. */
  fixarEmVigor(escolaId, { nif, ambiente }) {
    return this.#um(`SELECT id, nif, ambiente, publica, impressao_digital, cofre, chave_envolvida, vetor, marca, cifrado
                     FROM fiscal_chaves WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND fim IS NULL FOR SHARE`, [escolaId, nif, ambiente]);
  }

  /**
   * As chaves em vigor da escola, fixas até ao fim da transacção. Pede-se antes de reservar documentos: quem troca a chave também
   * começa por ela, e pela ordem contrária ficavam os dois à espera um do outro. À segunda apanha a chave nova, se a troca
   * acabou enquanto se esperava.
   */
  async fixarTodas(escolaId) {
    const fixar = () => this.#q('SELECT id FROM fiscal_chaves WHERE escola_id = $1 AND fim IS NULL ORDER BY id FOR SHARE', [escolaId]);
    await fixar();
    return fixar();
  }

  /** Uma chave que já assinou, fixa até ao fim da transacção, e se ainda vale. */
  async fixar(id, escolaId) {
    return { emVigor: (await this.#um('SELECT fim FROM fiscal_chaves WHERE id = $1 AND escola_id = $2 FOR SHARE', [id, escolaId])).fim === null };
  }

  // ------------------------------------------------------------------ Assinar

  /**
   * As escolas com documentos para assinar já. Só no contexto da plataforma.
   * @param {string[]} [excepto] documentos a deixar de fora (marcaDoDocumento)
   */
  escolasPorAssinar(excepto = []) {
    return this.#q(`SELECT DISTINCT d.escola_id AS id, e.codigo FROM fiscal_documentos d JOIN escolas e ON e.id = d.escola_id
                    WHERE NOT d.formacao AND ${POR_ASSINAR} AND (d.ambiente = 'simulado' OR ${CHAVE_EXISTE}) AND ${NAO_ESTA_EM('$1')} ORDER BY e.codigo`, [excepto]);
  }

  /** Os NIF com documentos de ensaio por assinar que ainda não têm chave de ensaio. */
  async nifsSemChaveDeEnsaio(escolaId) {
    return (await this.#q(`SELECT DISTINCT d.emissor_nif AS nif FROM fiscal_documentos d WHERE d.escola_id = $1 AND d.ambiente = 'simulado' AND NOT d.formacao
                             AND ${POR_ASSINAR} AND NOT ${CHAVE_EXISTE}`, [escolaId])).map((r) => r.nif);
  }

  /** Uma chave de ensaio, se entretanto ninguém criou outra. */
  guardarDeEnsaio(escolaId, linha) {
    const dados = { escola_id: escolaId, ...linha, ambiente: 'simulado' };
    const nomes = Object.keys(dados);
    return this.#q(`INSERT INTO fiscal_chaves (${nomes.join(', ')}) VALUES (${nomes.map((_, i) => `$${i + 1}`).join(', ')}) ON CONFLICT DO NOTHING`, Object.values(dados));
  }

  /**
   * Os documentos por assinar que têm chave, os mais antigos primeiro, reservados até ao fim da transacção: outro processo
   * passa aos seguintes. As chaves também ficam fixas, para ninguém as trocar a meio.
   */
  porAssinar(escolaId, limite, excepto = []) {
    return this.#q(`SELECT d.id, d.estado, c.id AS chave_id FROM fiscal_documentos d JOIN fiscal_chaves c ON ${CHAVE_DO_DOCUMENTO}
                    WHERE d.escola_id = $1 AND NOT d.formacao AND ${POR_ASSINAR} AND ${NAO_ESTA_EM('$3')}
                    ORDER BY d.emitido_em, d.id LIMIT $2 FOR UPDATE OF d SKIP LOCKED FOR SHARE OF c`, [escolaId, limite, excepto]);
  }

  /** Quantos esperam por uma chave que a escola ainda não guardou. */
  async semChave(escolaId) {
    return (await this.#um(`SELECT count(*)::int AS n FROM fiscal_documentos d WHERE d.escola_id = $1 AND NOT d.formacao AND ${POR_ASSINAR}
                              AND NOT ${CHAVE_EXISTE}`, [escolaId])).n;
  }

  /** Uma chave cifrada, com o que é preciso para o cofre a abrir. */
  chave(id, escolaId) {
    return this.#um(`SELECT id, nif, ambiente, publica, impressao_digital, cofre, chave_envolvida, vetor, marca, cifrado
                     FROM fiscal_chaves WHERE id = $1 AND escola_id = $2`, [id, escolaId]);
  }

  // ------------------------------------------------------------------ Ensaio

  /**
   * As chaves públicas de um NIF, em todas as escolas, e quais valem agora: o que a AGT verdadeira teria dele. É para a
   * simulada conferir as assinaturas, por isso deixa as de produção de fora. Só no contexto da plataforma.
   * @returns {Promise<{ publica: string, vale: boolean }[]>}
   */
  publicasDoNif(nif) { return this.#q(`SELECT publica, fim IS NULL AS vale FROM fiscal_chaves WHERE nif = $1 AND ambiente <> 'producao' ORDER BY inicio DESC`, [nif]); }

  gravarAssinatura(id, escolaId, { chaveId, assinatura, estado }) {
    return this.#q(`UPDATE fiscal_documentos SET chave_id = $3, assinatura = $4, estado = $5, assinado_em = clock_timestamp()
                    WHERE id = $1 AND escola_id = $2`, [id, escolaId, chaveId, assinatura, estado]);
  }
}

/** Repositório das chaves e das assinaturas: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioChavesFiscais extends RepositorioBase {
  #consultas = new ConsultasChavesFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: { chaves: ConsultasChavesFiscais, documentos: ConsultasIntegridadeFiscal }) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente) => fn({ chaves: ConsultasChavesFiscais.de(cliente), documentos: ConsultasIntegridadeFiscal.de(cliente) }));
  }
}
