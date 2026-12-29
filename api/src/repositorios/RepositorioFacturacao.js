import { RepositorioBase } from './RepositorioBase.js';
import { provinciaOficial } from '../dominio/angola.js';
import { actualizar, inserir } from '../util/sql.js';
import { ConsultasChavesFiscais } from './RepositorioChavesFiscais.js';
import { ConsultasEnviosFiscais } from './RepositorioEnviosFiscais.js';
import { ConsultasComunicacaoFiscal } from './RepositorioComunicacaoFiscal.js';

/** As regras da escola (dominio/facturacao/RegrasFiscais.js), que se lêem e se gravam com os outros dados fiscais. */
const REGRAS = ['multa_iva', 'adiantados', 'cabinda_taxa_bens', 'cabinda_servicos', 'papel_data', 'recusa_comprador', 'restauracao_condicoes'];

// As rubricas que ainda podem ir para uma factura: as activas do ano lectivo activo e, de qualquer ano, as que têm
// cobranças por pagar (uma dívida antiga factura-se quando for paga)
const SQL_EM_USO = `((r.activa AND al.activo) OR EXISTS (
  SELECT 1 FROM cobrancas c WHERE c.escola_id = r.escola_id AND c.rubrica_id = r.id AND c.estado = 'pendente'))`;

/**
 * O SQL da facturação electrónica: o interruptor da escola (escolas.facturacao_electronica), os dados fiscais
 * (fiscal_escolas), os estabelecimentos (fiscal_estabelecimentos), o IVA das rubricas e as séries (fiscal_series). As mesmas consultas
 * servem fora e dentro de uma transacção. A escola vai sempre como parâmetro, além da RLS. Responsabilidade única: só ler e gravar.
 */
export class ConsultasFacturacao {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta por outro módulo. */
  static de(cliente) { return new ConsultasFacturacao(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** Para util/sql (inserir, actualizar), que pedem um executor com query(). */
  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  async ligada(escolaId) {
    return (await this.#um('SELECT facturacao_electronica AS ligada FROM escolas WHERE id = $1', [escolaId]))?.ligada === true;
  }

  /** Se a escola fica em Cabinda, onde os bens têm uma taxa de IVA própria. */
  async emCabinda(escolaId) {
    return provinciaOficial((await this.#um('SELECT provincia FROM escolas WHERE id = $1', [escolaId]))?.provincia) === 'Cabinda';
  }

  /** Os dados fiscais da escola. Dentro de uma transacção: bloquear para os mudar; fixar para ninguém os mudar até ao fim. */
  dadosFiscais(escolaId, { bloquear = false, fixar = false } = {}) {
    return this.#um(`SELECT nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em, modo, ambiente, ${REGRAS.join(', ')}
                     FROM fiscal_escolas WHERE escola_id = $1${bloquear ? ' FOR UPDATE' : fixar ? ' FOR SHARE' : ''}`, [escolaId]);
  }

  /** Cria ou substitui os dados fiscais da escola. O ambiente fica como estava. */
  gravarDadosFiscais(escolaId, d, utilizadorId) {
    return this.#q(`
      INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em, modo, actualizado_por, ${REGRAS.join(', ')})
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, ${REGRAS.map((_, i) => `$${i + 10}`).join(', ')})
      ON CONFLICT (escola_id) DO UPDATE SET nif = EXCLUDED.nif, nome_fiscal = EXCLUDED.nome_fiscal, morada_fiscal = EXCLUDED.morada_fiscal,
        regime_iva = EXCLUDED.regime_iva, codigo_actividade = EXCLUDED.codigo_actividade, adesao_agt_em = EXCLUDED.adesao_agt_em,
        ${REGRAS.map((c) => `${c} = EXCLUDED.${c}`).join(', ')},
        modo = EXCLUDED.modo, actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()`,
    [escolaId, d.nif, d.nome_fiscal, d.morada_fiscal, d.regime_iva, d.codigo_actividade, d.adesao_agt_em, d.modo, utilizadorId, ...REGRAS.map((c) => d[c])]);
  }

  /** A chave com que a escola assina neste NIF e ambiente, sem a chave: só o que a identifica. null se ainda não a guardou. */
  chaveEmVigor(escolaId, { nif, ambiente }) {
    return this.#um(`SELECT c.impressao_digital, c.inicio, u.nome AS registada_por FROM fiscal_chaves c LEFT JOIN utilizadores u ON u.id = c.registada_por
                     WHERE c.escola_id = $1 AND c.nif = $2 AND c.ambiente = $3 AND c.fim IS NULL`, [escolaId, nif, ambiente]);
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

  /** As rubricas em uso na escola, das mais recentes para as mais antigas; as propinas primeiro. */
  rubricasEmUso(escolaId) {
    return this.#q(`
      SELECT r.id, r.nome, r.tipo, r.valor, r.tipo_operacao, r.tratamento_iva, al.designacao AS ano_lectivo, cc.designacao AS classe
      FROM rubricas r JOIN anos_lectivos al ON al.id = r.ano_lectivo_id
      LEFT JOIN classes cl ON cl.id = r.classe_id LEFT JOIN classes_catalogo cc ON cc.codigo = cl.codigo
      WHERE r.escola_id = $1 AND ${SQL_EM_USO}
      ORDER BY al.designacao DESC, r.tipo DESC, r.nome, cc.ordem, r.id`, [escolaId]);
  }

  /** Quantas rubricas em uso ainda não têm o tipo de operação e o IVA. */
  async rubricasPorConfirmar(escolaId) {
    return (await this.#um(`SELECT count(*)::int AS n FROM rubricas r JOIN anos_lectivos al ON al.id = r.ano_lectivo_id
                            WHERE r.escola_id = $1 AND r.tipo_operacao IS NULL AND ${SQL_EM_USO}`, [escolaId])).n;
  }

  /** As rubricas pedidas que são da escola, bloqueadas (sempre pela mesma ordem, para duas gravações não se travarem). */
  rubricasParaAlterar(ids, escolaId) {
    return this.#q(`SELECT id, nome, tipo_operacao, tratamento_iva FROM rubricas
                    WHERE id = ANY($1::uuid[]) AND escola_id = $2 ORDER BY id FOR UPDATE`, [ids, escolaId]);
  }

  gravarFiscalidadeRubrica(id, escolaId, linha) {
    return actualizar(this.#executor, 'rubricas', { id, escolaId }, linha);
  }

  /** @returns {Promise<{ id: string }|null>} null se já houver uma série por estrear para o mesmo uso, ou o código já for deste NIF */
  registarSerie(escolaId, linha, utilizadorId) {
    return this.#um(`
      INSERT INTO fiscal_series (escola_id, estabelecimento_id, nif, ambiente, tipo, ano, contingencia, formacao, codigo, primeiro, ultimo,
        proximo, estado, resposta_agt, registada_por, recuperacao)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $10, 'A', $12, $13, $14)
      ON CONFLICT DO NOTHING RETURNING id`,
    [escolaId, linha.estabelecimento_id, linha.nif, linha.ambiente, linha.tipo, linha.ano, linha.contingencia, linha.formacao, linha.codigo,
      linha.primeiro, linha.ultimo, linha.resposta_agt === null ? null : JSON.stringify(linha.resposta_agt), utilizadorId, linha.recuperacao ?? false]);
  }

  /** A série de que saem os números deste uso: a que está em utilização ou, se não houver, a que está por estrear. null se não houver nenhuma. */
  serieAberta(escolaId, uso) { return this.#serieAberta(escolaId, uso, ''); }

  /**
   * A mesma, bloqueada até ao fim da transacção: quem chegar a seguir espera e lê o número que esta deixar. Se entretanto
   * saiu o último número dela e se fechou, a base responde que não há nenhuma, e à segunda pergunta dá a seguinte.
   */
  async serieParaEmitir(escolaId, uso) {
    return (await this.#serieAberta(escolaId, uso, ' FOR UPDATE')) ?? this.#serieAberta(escolaId, uso, ' FOR UPDATE');
  }

  #serieAberta(escolaId, { nif, ambiente, estabelecimentoId, tipo, ano, contingencia, formacao, recuperacao = false }, bloqueio) {
    return this.#um(`
      SELECT id, estabelecimento_id, tipo, ano, contingencia, formacao, recuperacao, codigo, primeiro, ultimo, proximo, estado, ultima_emissao_em
      FROM fiscal_series
      WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND estabelecimento_id = $4 AND tipo = $5 AND ano = $6 AND contingencia = $7
        AND formacao = $8 AND recuperacao = $9 AND estado <> 'F' ORDER BY estado DESC LIMIT 1${bloqueio}`,
    [escolaId, nif, ambiente, estabelecimentoId, tipo, ano, contingencia, formacao, recuperacao]);
  }

  gravarUsoSerie(id, escolaId, uso) { return actualizar(this.#executor, 'fiscal_series', { id, escolaId }, uso); }

  /** A última verificação das facturas da escola (VerificarFacturas), ou null se ainda não houve nenhuma. */
  ultimaVerificacao(escolaId) {
    return this.#um(`SELECT verificada_em, documentos, integra, total_problemas, problemas FROM fiscal_verificacoes
                     WHERE escola_id = $1 ORDER BY verificada_em DESC LIMIT 1`, [escolaId]);
  }

  /** Se a escola pode emitir agora, e desde quando a AGT não responde. */
  get comunicacao() { return new ConsultasComunicacaoFiscal(this.#q); }

  /** Uma diferença com a AGT que o director ainda não tratou, bloqueada. com_nota: a factura já tem uma nota de crédito que conta, e que não é só o abate de um mês adiantado. */
  diferenca(id, escolaId) {
    return this.#um(`SELECT x.id, x.tipo, x.numero, EXISTS (SELECT 1 FROM fiscal_documentos n WHERE n.referencia_documento_id = x.documento_id AND n.mes IS NULL
                                                              AND n.estado NOT IN ('rejeitado', 'anulado')) AS com_nota
                     FROM fiscal_diferencas x WHERE x.id = $1 AND x.escola_id = $2 AND x.vista_em IS NULL FOR UPDATE OF x`, [id, escolaId]);
  }

  /** O director já viu uma diferença com a AGT: deixa de contar como por resolver. */
  marcarDiferencaVista(id, escolaId, utilizadorId) {
    return this.#q('UPDATE fiscal_diferencas SET vista_em = clock_timestamp(), vista_por = $3 WHERE id = $1 AND escola_id = $2', [id, escolaId, utilizadorId]);
  }

  /** Porque é que o encarregado recusou a factura e, com a decisão, fecha o caso. */
  tratarRecusa(id, escolaId, { motivo, decisao, prova }, utilizadorId) {
    return this.#q(`UPDATE fiscal_diferencas SET recusa_motivo = $3, recusa_decisao = $4, recusa_prova = $5, vista_em = CASE WHEN $4::text IS NOT NULL THEN clock_timestamp() END,
                      vista_por = CASE WHEN $4::text IS NOT NULL THEN $6::uuid END WHERE id = $1 AND escola_id = $2`, [id, escolaId, motivo, decisao, prova, utilizadorId]);
  }

  /** A hora do servidor da base de dados neste instante (now() daria a do início da transacção, antes de esperar pela série). */
  async agora() { return (await this.#um('SELECT clock_timestamp() AS agora')).agora; }
}

/** Repositório da facturação electrónica: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioFacturacao extends RepositorioBase {
  #consultas = new ConsultasFacturacao((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasFacturacao, eventos: any, outras: { chaves: ConsultasChavesFiscais, envios: ConsultasEnviosFiscais, cliente: any }) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(ConsultasFacturacao.de(cliente), eventos,
      { chaves: ConsultasChavesFiscais.de(cliente), envios: ConsultasEnviosFiscais.de(cliente), cliente }));
  }
}
