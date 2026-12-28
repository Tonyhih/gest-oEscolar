import { RepositorioBase } from './RepositorioBase.js';
import { ConsultasChavesFiscais, NAO_ESTA_EM } from './RepositorioChavesFiscais.js';
import { ConsultasComunicacaoFiscal } from './RepositorioComunicacaoFiscal.js';
import { ConsultasIntegridadeFiscal } from './RepositorioIntegridadeFiscal.js';

const DAQUI_A = (p) => `clock_timestamp() + ${p} * interval '1 second'`;
const POR_ENVIAR = `d.estado = 'por_enviar' AND NOT d.formacao AND NOT EXISTS (SELECT 1 FROM fiscal_envio_documentos x WHERE x.documento_id = d.id AND x.resultado IS NULL)`;
/** Uma paragem da série dele ou da escola toda (a do programa, que pára todas as escolas, vê-se à parte). */
const PARADO = `EXISTS (SELECT 1 FROM fiscal_paragens p WHERE p.fim IS NULL AND p.escola_id = d.escola_id AND p.nif = d.emissor_nif AND p.ambiente = d.ambiente
                          AND (p.serie_id IS NULL OR p.serie_id = d.serie_id))`;
const PROGRAMA_PARADO = (ambiente) => `EXISTS (SELECT 1 FROM fiscal_paragens p WHERE p.fim IS NULL AND p.motivo = 'programa' AND p.ambiente = ${ambiente})`;
/** A AGT já aceitou um documento assinado com ela. */
const CHAVE_PROVADA = (chave) => `EXISTS (SELECT 1 FROM fiscal_envios c WHERE c.chave_id = ${chave} AND c.validos > 0)`;
const LIVRE = `v.terminado_em IS NULL AND v.proxima_em <= clock_timestamp() AND (v.reservado_ate IS NULL OR v.reservado_ate <= clock_timestamp())`;

/** O SQL dos envios à AGT: a fila, os envios, as respostas e as paragens. Responsabilidade única: só ler e gravar. */
export class ConsultasEnviosFiscais {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta. */
  static de(cliente) { return new ConsultasEnviosFiscais(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // ------------------------------------------------------------------ O que há para fazer (só no contexto da plataforma)

  /**
   * De quem há documentos assinados para pôr num envio: um por escola, NIF e ambiente. Enquanto um envio não for entregue não
   * se prepara outro, e com uma chave por provar espera-se pela resposta ao primeiro documento.
   * @param {string[]} ambientes os que têm ligação
   * @param {string[]} [excepto] documentos a deixar de fora (marcaDoDocumento)
   * @returns {Promise<{ escola_id: string, codigo: string, nif: string, ambiente: string }[]>}
   */
  porPreparar(ambientes, excepto = []) {
    return this.#q(`SELECT d.escola_id, e.codigo, d.emissor_nif AS nif, d.ambiente FROM fiscal_documentos d JOIN escolas e ON e.id = d.escola_id
                    WHERE ${POR_ENVIAR} AND d.ambiente = ANY($1) AND ${NAO_ESTA_EM('$2')} AND NOT ${PARADO} AND NOT ${PROGRAMA_PARADO('d.ambiente')}
                      AND NOT EXISTS (SELECT 1 FROM fiscal_envios v WHERE v.escola_id = d.escola_id AND v.nif = d.emissor_nif AND v.ambiente = d.ambiente
                                        AND (v.estado = 'por_entregar' OR (v.estado = 'aceite' AND NOT ${CHAVE_PROVADA('d.chave_id')})))
                    GROUP BY d.escola_id, e.codigo, d.emissor_nif, d.ambiente ORDER BY min(d.emitido_em)`, [ambientes, excepto]);
  }

  /** Os envios a entregar ou a perguntar agora, os mais atrasados primeiro. */
  porTratar(ambientes, limite) {
    return this.#q(`SELECT v.id, v.escola_id, e.codigo FROM fiscal_envios v JOIN escolas e ON e.id = v.escola_id
                    WHERE ${LIVRE} AND v.ambiente = ANY($1) AND NOT (v.estado = 'por_entregar' AND ${PROGRAMA_PARADO('v.ambiente')})
                    ORDER BY v.proxima_em LIMIT $2`, [ambientes, limite]);
  }

  /** As escolas com facturas emitidas há mais de `horas` que ainda não têm resposta da AGT, e em que passo estão. */
  atrasados(horas) {
    return this.#q(`SELECT e.codigo, d.estado, count(*)::int AS documentos, floor(extract(epoch FROM clock_timestamp() - min(d.emitido_em)) / 3600)::int AS horas
                    FROM fiscal_documentos d JOIN escolas e ON e.id = d.escola_id
                    WHERE d.estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado') AND NOT d.formacao AND d.emitido_em < clock_timestamp() - $1 * interval '1 hour'
                    GROUP BY e.codigo, d.estado ORDER BY e.codigo, d.estado`, [horas]);
  }

  // ------------------------------------------------------------------ Preparar

  async chaveProvada(chaveId) { return (await this.#um(`SELECT ${CHAVE_PROVADA('$1')} AS sim`, [chaveId])).sim; }

  async haAceite(escolaId, { nif, ambiente }) {
    return (await this.#um(`SELECT EXISTS (SELECT 1 FROM fiscal_envios WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND estado = 'aceite') AS sim`, [escolaId, nif, ambiente])).sim;
  }

  /** Os documentos do próximo envio, os mais antigos primeiro, reservados até ao fim da transacção. */
  porEnviar(escolaId, { nif, ambiente, chaveId, limite, excepto = [] }) {
    return this.#q(`SELECT d.id, to_char(d.assinado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS assinado_em FROM fiscal_documentos d
                    WHERE d.escola_id = $1 AND d.emissor_nif = $2 AND d.ambiente = $3 AND d.chave_id = $4 AND ${POR_ENVIAR} AND NOT ${PARADO} AND ${NAO_ESTA_EM('$6')}
                    ORDER BY d.emitido_em, d.id LIMIT $5 FOR UPDATE OF d SKIP LOCKED`, [escolaId, nif, ambiente, chaveId, limite, excepto]);
  }

  /** Grava um envio com os seus documentos. Devolve false se outro enviador já tiver um por entregar deste NIF. */
  async criar(escolaId, { id, nif, ambiente, chaveId, corpo, documentos }) {
    const criado = await this.#um(`INSERT INTO fiscal_envios (id, escola_id, nif, ambiente, chave_id, corpo) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (escola_id, nif, ambiente) WHERE estado = 'por_entregar' DO NOTHING RETURNING id`, [id, escolaId, nif, ambiente, chaveId, corpo]);
    if (!criado) return false;
    await this.#q('INSERT INTO fiscal_envio_documentos (escola_id, envio_id, documento_id) SELECT $1, $2, unnest($3::uuid[])', [escolaId, id, documentos]);
    return true;
  }

  // ------------------------------------------------------------------ Entregar e perguntar

  /**
   * Reserva um envio por algum tempo, se ninguém o tiver e estiver na hora, e conta a tentativa. Se quem o reservou cair, ele
   * volta a ficar livre no fim desse tempo.
   */
  reservar(id, escolaId, segundos) {
    return this.#um(`UPDATE fiscal_envios u SET reserva = gen_random_uuid(), reservado_ate = ${DAQUI_A('$3')},
        entregas = entregas + (estado = 'por_entregar')::int, consultas = consultas + (estado = 'aceite')::int
      WHERE u.id = (SELECT v.id FROM fiscal_envios v WHERE v.id = $1 AND v.escola_id = $2 AND ${LIVRE} FOR UPDATE SKIP LOCKED)
      RETURNING id, nif, ambiente, chave_id, corpo, estado, referencia, entregas, consultas, reserva`, [id, escolaId, segundos]);
  }

  /** O envio, bloqueado, se a reserva ainda for esta; null se entretanto outro lhe pegou. */
  bloquear(id, escolaId, reserva) {
    return this.#um(`SELECT id, nif, ambiente, chave_id, estado, referencia, entregas, consultas,
                            extract(epoch FROM clock_timestamp() - criado_em)::int AS idade
                     FROM fiscal_envios WHERE id = $1 AND escola_id = $2 AND reserva = $3 AND terminado_em IS NULL FOR UPDATE`, [id, escolaId, reserva]);
  }

  /** Os documentos do envio que a AGT ainda não decidiu, bloqueados. devolvido: quantas vezes já voltaram para trás. */
  porDecidir(id, escolaId) {
    return this.#q(`SELECT d.id, d.numero, d.tipo, d.natureza, d.referencia_documento_id, d.serie_id, d.estado,
                           (SELECT count(*)::int FROM fiscal_envio_documentos x WHERE x.documento_id = d.id AND x.resultado = 'devolvido') AS devolvido
                    FROM fiscal_envio_documentos e JOIN fiscal_documentos d ON d.id = e.documento_id
                    WHERE e.envio_id = $1 AND e.escola_id = $2 AND e.resultado IS NULL ORDER BY d.emitido_em, d.id FOR UPDATE OF d`, [id, escolaId]);
  }

  aceitar(id, escolaId, { referencia, segundos }) {
    return this.#q(`UPDATE fiscal_envios SET estado = 'aceite', referencia = $3, aceite_em = clock_timestamp(), proxima_em = ${DAQUI_A('$4')},
                      reserva = NULL, reservado_ate = NULL, ultima_falha = NULL WHERE id = $1 AND escola_id = $2`, [id, escolaId, referencia, segundos]);
  }

  /** Larga o envio e marca quando se volta a ele. */
  adiar(id, escolaId, { segundos, falha = null, validos = 0 }) {
    return this.#q(`UPDATE fiscal_envios SET proxima_em = ${DAQUI_A('$3')}, reserva = NULL, reservado_ate = NULL, ultima_falha = $4, validos = validos + $5
                    WHERE id = $1 AND escola_id = $2`, [id, escolaId, segundos, falha, validos]);
  }

  terminar(id, escolaId, { estado, erros = null, falha = null, validos = 0 }) {
    return this.#q(`UPDATE fiscal_envios SET estado = $3, erros = $4, ultima_falha = $5, validos = validos + $6, terminado_em = clock_timestamp(), proxima_em = NULL,
                      reserva = NULL, reservado_ate = NULL WHERE id = $1 AND escola_id = $2`, [id, escolaId, estado, erros && JSON.stringify(erros), falha, validos]);
  }

  /** Outro documento, bloqueado: a factura que uma nota de crédito anula. */
  documento(id, escolaId) {
    return this.#um('SELECT id, numero, estado FROM fiscal_documentos WHERE id = $1 AND escola_id = $2 FOR UPDATE', [id, escolaId]);
  }

  estadoDoDocumento(id, escolaId, estado) { return this.#q('UPDATE fiscal_documentos SET estado = $3 WHERE id = $1 AND escola_id = $2', [id, escolaId, estado]); }

  decidir(envioId, documentoId, escolaId, { resultado, erros = [] }) {
    return this.#q(`UPDATE fiscal_envio_documentos SET resultado = $4, erros = $5, decidido_em = clock_timestamp()
                    WHERE envio_id = $1 AND documento_id = $2 AND escola_id = $3`, [envioId, documentoId, escolaId, resultado, JSON.stringify(erros)]);
  }

  // ------------------------------------------------------------------ Paragens

  /** Pára os envios, se ainda não estiverem parados por esta razão. Devolve se parou agora. */
  async parar(escolaId, { nif, ambiente, motivo, serieId = null, envioId, codigo, descricao }) {
    return (await this.#q(`INSERT INTO fiscal_paragens (escola_id, nif, ambiente, motivo, serie_id, envio_id, codigo, descricao) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                           ON CONFLICT DO NOTHING RETURNING id`, [escolaId, nif, ambiente, motivo, serieId, envioId, codigo, descricao])).length > 0;
  }

  /** A chave foi trocada: o que estava parado por ela já pode seguir. */
  terminarParagensDaChave(escolaId, { nif, ambiente }) {
    return this.#q(`UPDATE fiscal_paragens SET fim = clock_timestamp() WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND motivo = 'chave' AND fim IS NULL`, [escolaId, nif, ambiente]);
  }

  /** Termina todas as paragens da escola. @returns {Promise<{ motivo: string, codigo: string }[]>} */
  terminarParagens(escolaId) {
    return this.#q('UPDATE fiscal_paragens SET fim = clock_timestamp() WHERE escola_id = $1 AND fim IS NULL RETURNING motivo, codigo', [escolaId]);
  }

  /** Os documentos parados, assinados com uma chave que ainda vale. Os outros assinam-se de novo sozinhos. */
  parados(escolaId) {
    return this.#q(`SELECT d.id, d.estado FROM fiscal_documentos d JOIN fiscal_chaves c ON c.id = d.chave_id AND c.fim IS NULL
                    WHERE d.escola_id = $1 AND d.estado = 'parado' FOR UPDATE OF d`, [escolaId]);
  }

  /** Só no contexto da plataforma. */
  escolaDoCodigo(codigo) { return this.#um('SELECT id, codigo FROM escolas WHERE codigo = $1', [codigo]); }
}

/** Repositório dos envios: exige o contexto e a ligação nesse contexto (RepositorioBase). */
export class RepositorioEnviosFiscais extends RepositorioBase {
  #consultas = new ConsultasEnviosFiscais((sql, p) => this.todos(sql, p));
  #chaves = new ConsultasChavesFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
  get chaves() { return this.#chaves; }

  /**
   * As chaves bloqueiam-se sempre antes dos documentos, como em GuardarChave: ao contrário, os dois podiam travar-se.
   * @template T
   * @param {(uow: { envios: ConsultasEnviosFiscais, chaves: ConsultasChavesFiscais, documentos: ConsultasIntegridadeFiscal, comunicacao: ConsultasComunicacaoFiscal }) => Promise<T>} fn
   */
  emTransaccao(fn) {
    return this.transaccao((cliente) => fn({ envios: ConsultasEnviosFiscais.de(cliente), chaves: ConsultasChavesFiscais.de(cliente), documentos: ConsultasIntegridadeFiscal.de(cliente),
      comunicacao: ConsultasComunicacaoFiscal.de(cliente) }));
  }
}
