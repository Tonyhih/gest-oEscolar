import { RepositorioBase } from './RepositorioBase.js';
import { inserir } from '../util/sql.js';

/** Um documento que conta: a AGT não o rejeitou nem uma nota de crédito o anulou. */
const CONTA = `estado NOT IN ('rejeitado', 'anulado')`;

/**
 * O SQL dos documentos fiscais: quem factura, a quem e o quê, e o documento com as suas linhas (fiscal_documentos,
 * fiscal_linhas, fiscal_clientes), e os pagamentos que ficaram sem factura (fiscal_por_facturar). As mesmas consultas servem fora e dentro da transacção do pagamento. A escola vai
 * sempre como parâmetro, além da RLS. Responsabilidade única: só ler e gravar.
 */
export class ConsultasDocumentosFiscais {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção aberta por outro módulo. */
  static de(cliente) { return new ConsultasDocumentosFiscais(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  get #executor() { return { query: async (sql, p) => ({ rows: await this.#q(sql, p) }) }; }

  /**
   * A escola que já factura pelo PJschool: tem o módulo ligado e alguma série verdadeira, mesmo fechada ou de outro NIF.
   * Uma série não se apaga, por isso não há volta atrás sem desligar o módulo. null: os pagamentos seguem sem factura.
   */
  escolaQueFactura(escolaId) {
    return this.#um(`SELECT e.provincia FROM escolas e WHERE e.id = $1 AND e.facturacao_electronica
                       AND EXISTS (SELECT 1 FROM fiscal_series s WHERE s.escola_id = e.id AND NOT s.formacao)`, [escolaId]);
  }

  /** Os estabelecimentos em uso com uma série normal de FR aberta. Com fixar, ninguém os muda até ao fim da transacção. */
  estabelecimentosParaFacturar(escolaId, { nif, ambiente, ano }, { fixar = false } = {}) {
    return this.#q(`
      SELECT e.id, e.nome FROM fiscal_estabelecimentos e
      WHERE e.escola_id = $1 AND e.activo AND e.codigo_agt IS NOT NULL AND EXISTS (
        SELECT 1 FROM fiscal_series s WHERE s.escola_id = e.escola_id AND s.estabelecimento_id = e.id AND s.nif = $2 AND s.ambiente = $3
          AND s.ano = $4 AND s.tipo = 'FR' AND s.estado <> 'F' AND NOT s.contingencia AND NOT s.formacao AND NOT s.recuperacao)
      ORDER BY e.criado_em, e.id${fixar ? ' FOR SHARE OF e' : ''}`, [escolaId, nif, ambiente, ano]);
  }

  /** Se há uma série aberta para as facturas que já existiam em papel, neste estabelecimento ou em algum. */
  async temSerieParaPapel(escolaId, { nif, ambiente, ano, estabelecimentoId = null }) {
    return (await this.#um(`SELECT EXISTS (SELECT 1 FROM fiscal_series WHERE escola_id = $1 AND nif = $2 AND ambiente = $3 AND ano = $4 AND recuperacao AND estado <> 'F'
                              AND ($5::uuid IS NULL OR estabelecimento_id = $5)) AS sim`, [escolaId, nif, ambiente, ano, estabelecimentoId])).sim;
  }

  /** Se alguma vez se repôs uma cópia da base: só então há facturas que só existem no duplicado do cliente. */
  async jaSeRepos(escolaId) { return (await this.#um('SELECT EXISTS (SELECT 1 FROM fiscal_reposicoes WHERE escola_id = $1) AS sim', [escolaId])).sim; }

  /** O recibo em que já entrou este papel ou este duplicado, ou null. */
  async reciboDaOrigem(escolaId, { origem, serie, numero }) {
    return (await this.#um(`
      SELECT p.numero || '/' || p.ano AS recibo FROM pagamentos p WHERE p.escola_id = $1 AND p.id IN (
        SELECT d.pagamento_id FROM fiscal_documentos d WHERE d.escola_id = $1 AND d.origem = $2 AND lower(d.origem_serie) = lower($3) AND d.origem_numero = $4
        UNION ALL SELECT s.pagamento_id FROM fiscal_por_facturar s WHERE s.escola_id = $1 AND s.origem = $2 AND lower(s.origem_serie) = lower($3) AND s.origem_numero = $4)
      LIMIT 1`, [escolaId, origem, serie, numero]))?.recibo ?? null;
  }

  /** O recibo do pagamento desta factura, se a tivermos, ou null. */
  async reciboDaFactura(escolaId, numero) {
    return (await this.#um(`SELECT p.numero || '/' || p.ano AS recibo FROM fiscal_documentos d JOIN pagamentos p ON p.id = d.pagamento_id
                            WHERE d.escola_id = $1 AND d.numero = $2`, [escolaId, numero]))?.recibo ?? null;
  }

  /** A rubrica de cada cobrança, bloqueada (sempre pela mesma ordem, para dois pagamentos não se travarem). */
  rubricasDasCobrancas(cobrancas, escolaId) {
    return this.#q(`
      SELECT c.id AS cobranca_id, c.mes_referencia, r.id, r.nome, r.tipo_operacao, r.tratamento_iva
      FROM cobrancas c JOIN rubricas r ON r.id = c.rubrica_id
      WHERE c.id = ANY($1::uuid[]) AND c.escola_id = $2 ORDER BY r.id, c.id FOR NO KEY UPDATE OF r`, [cobrancas, escolaId]);
  }

  /** Marca as rubricas que saem numa factura pela primeira vez: daqui em diante mantêm o nome. */
  marcarRubricasFacturadas(ids, escolaId, momento) {
    return this.#q(`UPDATE rubricas SET facturada_em = $3 WHERE id = ANY($1::uuid[]) AND escola_id = $2 AND facturada_em IS NULL`, [ids, escolaId, momento]);
  }

  /**
   * A quem se factura: o encarregado principal ou, sem encarregado, o próprio aluno. Se o encarregado já foi facturado
   * com NIF, vêm o NIF e o nome dessa factura. nif_fixo: algum documento com esse NIF conta, e por isso ele já não muda;
   * nome_actual: o que está hoje na ficha.
   */
  clienteDoAluno(alunoId, escolaId) {
    return this.#um(`
      SELECT coalesce(f.nome, e.nome, a.nome) AS nome, a.morada, f.nif, e.id AS encarregado_id, coalesce(e.nome, a.nome) AS nome_actual,
             EXISTS (SELECT 1 FROM fiscal_documentos d WHERE d.escola_id = $2 AND d.cliente_nif = f.nif AND d.estado <> 'rejeitado') AS nif_fixo
      FROM alunos a
      LEFT JOIN LATERAL (SELECT x.id, x.nome FROM aluno_encarregados ae JOIN encarregados x ON x.id = ae.encarregado_id
                         WHERE ae.aluno_id = a.id ORDER BY ae.principal DESC, x.nome, x.id LIMIT 1) e ON true
      LEFT JOIN fiscal_clientes f ON f.encarregado_id = e.id
      WHERE a.id = $1 AND a.escola_id = $2`, [alunoId, escolaId]);
  }

  guardarNifDoCliente(escolaId, { encarregadoId, nif, nome }, utilizadorId) {
    return inserir(this.#executor, 'fiscal_clientes', { escola_id: escolaId, encarregado_id: encarregadoId, nif, nome, registado_por: utilizadorId });
  }

  /** Tira o NIF guardado de um encarregado. A base só o deixa enquanto nenhum documento com ele contar. */
  esquecerNifDoCliente(encarregadoId, escolaId) {
    return this.#q('DELETE FROM fiscal_clientes WHERE encarregado_id = $1 AND escola_id = $2', [encarregadoId, escolaId]);
  }

  /**
   * Grava o documento e as linhas, na série que lhe deu o número.
   * @param {string} escolaId
   * @param {import('../dominio/facturacao/index.js').DocumentoFiscal} documento
   * @param {{ serieId: string, sequencia: number, ambiente: string, momento: Date, pagamentoId: string|null, corrigeId: string|null, referenciaId: string|null,
   *   adiantamentoId: string|null, utilizadorId: string|null, versaoPrograma: string }} ligacoes
   */
  async gravar(escolaId, documento, { serieId, sequencia, ambiente, momento, pagamentoId, corrigeId, referenciaId, adiantamentoId, utilizadorId, versaoPrograma }) {
    const { id } = await inserir(this.#executor, 'fiscal_documentos', { escola_id: escolaId, serie_id: serieId, sequencia, ambiente, emitido_em: momento,
      pagamento_id: pagamentoId, corrige_documento_id: corrigeId, referencia_documento_id: referenciaId, adiantamento_documento_id: adiantamentoId, natureza: documento.natureza, motivo: documento.motivo,
      emitido_por: utilizadorId, versao_programa: versaoPrograma, ...documento.paraLinha() });
    for (const [i, linha] of documento.linhas.entries()) {
      await inserir(this.#executor, 'fiscal_linhas', { escola_id: escolaId, documento_id: id, ordem: i + 1, ...linha.paraLinha() });
    }
    return id;
  }

  /** Guarda que o pagamento ficou sem factura, porquê, e o que foi indicado para quando se puder facturar. */
  guardarPorFacturar(escolaId, { pagamentoId, motivos, estabelecimentoId, nif, origem = null }) {
    return inserir(this.#executor, 'fiscal_por_facturar', { escola_id: escolaId, pagamento_id: pagamentoId, motivos, estabelecimento_id: estabelecimentoId, nif,
      ...(origem?.paraLinha() ?? {}) });
  }

  // ------------------------------------------------------------------ Corrigir e anular

  /** As facturas de um pagamento que contam (nem rejeitadas nem anuladas), bloqueadas, sempre pela mesma ordem. */
  async documentosDoPagamento(pagamentoId, escolaId) {
    await this.#q(`SELECT id FROM fiscal_documentos WHERE pagamento_id = $1 AND escola_id = $2 AND ${CONTA} ORDER BY emitido_em, id FOR UPDATE`, [pagamentoId, escolaId]);
    // Outra pergunta, depois do bloqueio: a de cima não via a factura de um mês que outro pedido emitiu enquanto ela esperava
    return this.facturasDoPagamento(pagamentoId, escolaId);
  }

  /** As mesmas, só para ver. */
  facturasDoPagamento(pagamentoId, escolaId) {
    return this.#q(`SELECT id, numero, estado, ambiente FROM fiscal_documentos WHERE pagamento_id = $1 AND escola_id = $2 AND ${CONTA} ORDER BY emitido_em, id`, [pagamentoId, escolaId]);
  }

  /**
   * Segura o pagamento de uma factura, antes de a bloquear a ela: é a ordem de quem o anula, e ao contrário os dois travavam-se
   * (a factura nova de um mês também aponta para o pagamento).
   */
  segurarPagamentoDaFactura(facturaId, escolaId) {
    return this.#q(`SELECT p.id FROM pagamentos p WHERE p.escola_id = $2 AND p.id = (SELECT pagamento_id FROM fiscal_documentos WHERE id = $1 AND escola_id = $2) FOR SHARE`, [facturaId, escolaId]);
  }

  /** Os meses de uma factura de adiantamento que já tiveram factura, mesmo rejeitada pela AGT. @returns {Promise<string[]>} */
  async mesesFacturados(facturaId, escolaId) {
    return (await this.#q(`SELECT DISTINCT to_char(mes, 'YYYY-MM-DD') AS mes FROM fiscal_documentos WHERE adiantamento_documento_id = $1 AND escola_id = $2`, [facturaId, escolaId])).map((l) => l.mes);
  }

  /** De cada cobrança, o primeiro dia do mês a que diz respeito (null se não for de um mês). @returns {Promise<{ id: string, mes: string|null }[]>} */
  mesesDasCobrancas(ids, escolaId) {
    return this.#q(`SELECT id, to_char(mes_referencia, 'YYYY-MM-01') AS mes FROM cobrancas WHERE id = ANY($1::uuid[]) AND escola_id = $2`, [ids, escolaId]);
  }

  /**
   * Um documento, bloqueado, com o que é preciso para o corrigir: de que pagamento e aluno é (numa nota de crédito, os da
   * factura).
   */
  paraCorrigir(id, escolaId) {
    return this.#um(`
      SELECT d.id, d.numero, d.tipo, d.estado, d.ambiente, d.estabelecimento_id, d.referencia_documento_id, d.adiantamento_documento_id, d.natureza, d.motivo,
             p.id AS pagamento_id, p.aluno_id, p.estado AS pagamento_estado
      FROM fiscal_documentos d LEFT JOIN fiscal_documentos r ON r.id = d.referencia_documento_id
      JOIN pagamentos p ON p.id = coalesce(d.pagamento_id, r.pagamento_id)
      WHERE d.id = $1 AND d.escola_id = $2 FOR UPDATE OF d`, [id, escolaId]);
  }

  /**
   * O número do documento que já está no lugar deste, ou null. É uma pergunta à parte, feita depois do bloqueio: dentro dele a
   * base responderia com o que via antes de esperar, e dois pedidos ao mesmo tempo julgavam os dois que não havia nenhum.
   */
  async substitutoDe(id, escolaId) {
    return (await this.#um('SELECT numero FROM fiscal_documentos WHERE corrige_documento_id = $1 AND escola_id = $2', [id, escolaId]))?.numero ?? null;
  }

  /** As notas de crédito de uma factura que contam, da mais antiga para a mais recente. @returns {Promise<{ id: string }[]>} */
  notasDaFactura(facturaId, escolaId) {
    return this.#q(`SELECT id FROM fiscal_documentos WHERE referencia_documento_id = $1 AND escola_id = $2 AND ${CONTA}
                    ORDER BY emitido_em, id`, [facturaId, escolaId]);
  }

  /**
   * O que ficou guardado de um pagamento que se registou sem factura, ou null se não estiver por facturar: nunca esteve, ou já
   * tem alguma factura (uma rejeitada substitui-se, não se emite outra).
   */
  porFacturar(pagamentoId, escolaId) {
    return this.#um(`
      SELECT s.motivos, s.estabelecimento_id, s.nif, s.origem, s.origem_serie, s.origem_numero, to_char(s.origem_data, 'YYYY-MM-DD') AS origem_data, s.origem_autorizacao
      FROM fiscal_por_facturar s WHERE s.pagamento_id = $1 AND s.escola_id = $2
        AND NOT EXISTS (SELECT 1 FROM fiscal_documentos d WHERE d.pagamento_id = s.pagamento_id)
        AND NOT EXISTS (SELECT 1 FROM fiscal_recuperados x WHERE x.pagamento_id = s.pagamento_id)`, [pagamentoId, escolaId]);
  }

  /** Um pagamento e o que ele pagou, bloqueado, para lhe fazer a factura. */
  pagamentoComItens(id, escolaId) {
    return this.#um(`
      SELECT p.id, p.aluno_id, p.estado, p.numero, p.ano, to_char(p.data_pagamento, 'YYYY-MM-DD') AS data, p.metodo,
             (SELECT json_agg(json_build_object('id', c.id, 'descricao', c.descricao, 'vencimento', to_char(c.vencimento, 'YYYY-MM-DD'), 'estado', c.estado,
                                                'valor', i.valor::text, 'multa', i.multa::text))
              FROM pagamento_itens i JOIN cobrancas c ON c.id = i.cobranca_id WHERE i.pagamento_id = p.id) AS itens
      FROM pagamentos p WHERE p.id = $1 AND p.escola_id = $2 FOR UPDATE OF p`, [id, escolaId]);
  }
}

/** Repositório dos documentos fiscais: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioDocumentosFiscais extends RepositorioBase {
  #consultas = new ConsultasDocumentosFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
