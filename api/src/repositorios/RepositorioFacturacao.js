import { RepositorioBase } from './RepositorioBase.js';

const ESCOLA = `escola_id, activa, estado, ligacao_id, empresa_nome, estabelecimento_id, estabelecimento_nome, ligada_em, desligada_em,
  lida_ate::text AS lida_ate, lida_em, rubricas_resumo, situacao, falha, conferencia`;
const PEDIDO = 'id, escola_id, pagamento_id, tipo, conteudo, estado, tentativas, ultima_tentativa, proxima_em, falha, falha_codigo, criado_em';
const DOCUMENTO = 'id, pagamento_id, numero, tipo, data::text AS data, total, estado, mes, factura_id, substituido_por';

/**
 * O SQL da ligação à PJ Facturação (RF122): o interruptor e a ligação de cada escola, os pedidos que os pagamentos
 * deixam e os documentos que ela emitiu. Responsabilidade única: só ler e gravar.
 */
export class ConsultasFacturacao {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre uma ligação ou o cliente da transacção de outro módulo: o pedido grava-se com o pagamento. */
  static de(bd) { return new ConsultasFacturacao(async (sql, p) => (await bd.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // -------------------------------------------------- Escolas

  escola(escolaId, { bloquear = false } = {}) {
    return this.#um(`SELECT ${ESCOLA} FROM facturacao_escolas WHERE escola_id = $1${bloquear ? ' FOR UPDATE' : ''}`, [escolaId]);
  }

  async nomeDaEscola(escolaId) { return (await this.#um('SELECT nome FROM escolas WHERE id = $1', [escolaId]))?.nome ?? null; }

  /** O interruptor, que é da administração da plataforma. */
  ligarInterruptor(escolaId, activa) {
    return this.#q(`INSERT INTO facturacao_escolas (escola_id, activa) VALUES ($1, $2)
                    ON CONFLICT (escola_id) DO UPDATE SET activa = excluded.activa`, [escolaId, activa]);
  }

  /** As que têm o interruptor ligado, de entre estas. */
  async activas(escolas) {
    return new Set((await this.#q('SELECT escola_id FROM facturacao_escolas WHERE activa AND escola_id = ANY($1::uuid[])', [escolas])).map((l) => l.escola_id));
  }

  /** Nova ligação. Se a escola voltou a uma que já teve, continua-se a ler as novidades onde se ficou. */
  ligar(escolaId, { ligacaoId, utilizadorId }) {
    return this.#q(`UPDATE facturacao_escolas SET estado = 'ligada', lida_ate = CASE WHEN ligacao_id = $2 THEN lida_ate ELSE 0 END, ligacao_id = $2, ligada_em = now(), ligada_por = $3,
                      desligada_em = NULL, lida_em = NULL, rubricas_resumo = NULL, falha = NULL, conferencia = NULL,
                      estabelecimento_id = CASE WHEN ligacao_id = $2 THEN estabelecimento_id END, estabelecimento_nome = CASE WHEN ligacao_id = $2 THEN estabelecimento_nome END
                    WHERE escola_id = $1`, [escolaId, ligacaoId, utilizadorId]);
  }

  /** @param {'cortada'|'desligada'} estado quem a desligou: a PJ Facturação ou o director */
  desligar(escolaId, estado) { return this.#q('UPDATE facturacao_escolas SET estado = $2, desligada_em = now() WHERE escola_id = $1', [escolaId, estado]); }

  guardarSituacao(escolaId, { empresa, situacao }) {
    return this.#q('UPDATE facturacao_escolas SET empresa_nome = $2, situacao = $3, falha = NULL WHERE escola_id = $1', [escolaId, empresa, JSON.stringify(situacao)]);
  }

  escolherEstabelecimento(escolaId, { id, nome }) {
    return this.#q('UPDATE facturacao_escolas SET estabelecimento_id = $2, estabelecimento_nome = $3 WHERE escola_id = $1', [escolaId, id, nome]);
  }

  guardarFalha(escolaId, falha) { return this.#q('UPDATE facturacao_escolas SET falha = $2 WHERE escola_id = $1', [escolaId, falha]); }
  guardarRubricas(escolaId, resumo) { return this.#q('UPDATE facturacao_escolas SET rubricas_resumo = $2 WHERE escola_id = $1', [escolaId, resumo]); }
  guardarConferencia(escolaId, conferencia) { return this.#q('UPDATE facturacao_escolas SET conferencia = $2 WHERE escola_id = $1', [escolaId, JSON.stringify(conferencia)]); }

  /** Até onde se leram as novidades. Só avança. */
  guardarLeitura(escolaId, ate, quando) {
    return this.#q('UPDATE facturacao_escolas SET lida_ate = greatest(lida_ate, $2::bigint), lida_em = $3 WHERE escola_id = $1', [escolaId, ate, quando]);
  }

  /** Com que o programa trabalha: as escolas ligadas, o próximo pedido de cada uma e quando se perguntou pela última vez. */
  porTratar() {
    return this.#q(`SELECT f.escola_id, f.ligacao_id, f.lida_em, (SELECT min(p.proxima_em) FROM facturacao_pedidos p WHERE p.escola_id = f.escola_id AND p.estado = 'por_enviar'
                      AND (f.estabelecimento_id IS NOT NULL OR p.tipo = 'anulacao')) AS proxima_em
                    FROM facturacao_escolas f WHERE f.activa AND f.estado = 'ligada' ORDER BY f.escola_id`);
  }

  // -------------------------------------------------- O que se factura

  /** As rubricas do ano activo e as mais antigas ainda por pagar ou por facturar. */
  rubricas(escolaId) {
    return this.#q(`
      SELECT r.id, r.nome FROM rubricas r JOIN anos_lectivos al ON al.id = r.ano_lectivo_id
      WHERE r.escola_id = $1 AND ((al.activo AND r.activa) OR EXISTS (SELECT 1 FROM cobrancas c WHERE c.rubrica_id = r.id AND c.estado = 'pendente')
        OR EXISTS (SELECT 1 FROM facturacao_pedidos p JOIN pagamento_itens i ON i.pagamento_id = p.pagamento_id JOIN cobrancas c ON c.id = i.cobranca_id
                   WHERE p.escola_id = $1 AND p.estado = 'por_enviar' AND c.rubrica_id = r.id))
      ORDER BY al.activo DESC, r.criado_em DESC, r.id LIMIT 500`, [escolaId]);
  }

  /** O pagamento com o que lhe pertence, para se fazer o pedido. */
  async pagamento(pagamentoId, escolaId) {
    const p = await this.#um(`
      SELECT p.id, p.metodo, p.data_pagamento::text AS data, u.nome AS registado_por, au.nome AS anulado_por, a.morada, coalesce(e.nome, a.nome) AS cliente
      FROM pagamentos p JOIN utilizadores u ON u.id = p.registado_por JOIN alunos a ON a.id = p.aluno_id
      LEFT JOIN utilizadores au ON au.id = p.anulado_por
      LEFT JOIN LATERAL (SELECT x.nome FROM aluno_encarregados ae JOIN encarregados x ON x.id = ae.encarregado_id
                         WHERE ae.aluno_id = a.id ORDER BY ae.principal DESC, x.nome, x.id LIMIT 1) e ON true
      WHERE p.id = $1 AND p.escola_id = $2`, [pagamentoId, escolaId]);
    if (!p) return null;
    const itens = await this.#q(`SELECT c.rubrica_id, c.mes_referencia::text AS mes, i.valor, i.multa FROM pagamento_itens i JOIN cobrancas c ON c.id = i.cobranca_id
                                 WHERE i.pagamento_id = $1 ORDER BY c.vencimento, c.descricao, c.id`, [pagamentoId]);
    return { ...p, itens };
  }

  // -------------------------------------------------- Pedidos

  pedirFactura(escolaId, pagamentoId, conteudo) { return this.#pedir(escolaId, pagamentoId, 'factura', conteudo, null); }
  /** @param {Date|null} depoisDe não antes disto */
  pedirAnulacao(escolaId, pagamentoId, conteudo, depoisDe) { return this.#pedir(escolaId, pagamentoId, 'anulacao', conteudo, depoisDe); }

  #pedir(escolaId, pagamentoId, tipo, conteudo, depoisDe) {
    return this.#q(`INSERT INTO facturacao_pedidos (escola_id, pagamento_id, tipo, conteudo, proxima_em) VALUES ($1, $2, $3, $4, coalesce($5, now()))
                    ON CONFLICT (escola_id, pagamento_id, tipo) DO NOTHING`, [escolaId, pagamentoId, tipo, JSON.stringify(conteudo), depoisDe]);
  }

  /** O pedido de factura de um pagamento, bloqueado: ninguém lhe pega enquanto se anula. */
  pedidoDeFactura(pagamentoId, escolaId) {
    return this.#um(`SELECT ${PEDIDO} FROM facturacao_pedidos WHERE pagamento_id = $1 AND escola_id = $2 AND tipo = 'factura' FOR UPDATE`, [pagamentoId, escolaId]);
  }

  /**
   * Reserva o pedido seguinte que já é altura de fazer. Fica marcado para mais tarde antes de sair, por isso dois
   * processos nunca fazem o mesmo ao mesmo tempo, e um que caia a meio repete-se.
   */
  reservar(escolaId, { agora, ate, comFacturas }) {
    return this.#um(`
      UPDATE facturacao_pedidos SET tentativas = tentativas + 1, ultima_tentativa = $2, proxima_em = $3
      WHERE id = (SELECT id FROM facturacao_pedidos WHERE escola_id = $1 AND estado = 'por_enviar' AND proxima_em <= $2 AND ($4 OR tipo = 'anulacao')
                  ORDER BY proxima_em, criado_em, id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING ${PEDIDO}`, [escolaId, agora, ate, comFacturas]);
  }

  /** O estabelecimento fica no conteúdo antes da primeira tentativa: daí em diante o pedido é sempre igual. */
  guardarConteudo(id, conteudo) { return this.#q('UPDATE facturacao_pedidos SET conteudo = $2 WHERE id = $1', [id, JSON.stringify(conteudo)]); }

  /** Um pedido retirado entretanto continua retirado. */
  terminar(id) { return this.#q(`UPDATE facturacao_pedidos SET estado = 'feito', terminado_em = now(), falha = NULL, falha_codigo = NULL WHERE id = $1 AND estado = 'por_enviar'`, [id]); }
  retirar(id) { return this.#q(`UPDATE facturacao_pedidos SET estado = 'retirado', terminado_em = now(), falha = NULL, falha_codigo = NULL WHERE id = $1 AND estado = 'por_enviar'`, [id]); }

  falhou(id, { proxima, falha, codigo }) {
    return this.#q(`UPDATE facturacao_pedidos SET proxima_em = $2, falha = $3, falha_codigo = $4 WHERE id = $1 AND estado = 'por_enviar'`, [id, proxima, falha, codigo]);
  }

  /** A PJ Facturação não responde: os outros também não passavam. Nenhum gasta uma tentativa. */
  adiarTodos(escolaId, ate) { return this.#q(`UPDATE facturacao_pedidos SET proxima_em = $2 WHERE escola_id = $1 AND estado = 'por_enviar' AND proxima_em < $2`, [escolaId, ate]); }

  /** Tentar já. Uma anulação que espera para saber se o pedido lá chegou continua a esperar. */
  apressar(escolaId, { agora, caducados }) {
    return this.#q(`UPDATE facturacao_pedidos p SET proxima_em = $2 WHERE p.escola_id = $1 AND p.estado = 'por_enviar' AND p.proxima_em > $2
                      AND (p.ultima_tentativa IS NULL OR p.falha IS NOT NULL)
                      AND NOT EXISTS (SELECT 1 FROM facturacao_pedidos f WHERE p.tipo = 'anulacao' AND f.escola_id = p.escola_id AND f.pagamento_id = p.pagamento_id AND f.tipo = 'factura'
                                      AND f.estado = 'retirado' AND f.ultima_tentativa > $3)`, [escolaId, agora, caducados]);
  }

  /** Volta a pedir a anulação de um pagamento anulado que afinal ainda tem uma factura a valer. */
  reabrirAnulacao(escolaId, pagamentoId, agora) {
    return this.#q(`UPDATE facturacao_pedidos SET estado = 'por_enviar', terminado_em = NULL, tentativas = 0, proxima_em = $3
                    WHERE escola_id = $1 AND pagamento_id = $2 AND tipo = 'anulacao' AND estado = 'feito'`, [escolaId, pagamentoId, agora]);
  }

  /** Uma anulação que esperava pela AGT: já há resposta. */
  apressarAnulacao(escolaId, pagamentoId, agora) {
    return this.#q(`UPDATE facturacao_pedidos SET proxima_em = $3 WHERE escola_id = $1 AND pagamento_id = $2 AND tipo = 'anulacao' AND estado = 'por_enviar'
                      AND falha_codigo = 'DOCUMENTO_POR_DECIDIR' AND proxima_em > $3`, [escolaId, pagamentoId, agora]);
  }

  /** @returns {Promise<{ por_enviar: number, atrasados: number, desde: Date|null }>} */
  contagem(escolaId, antes) {
    return this.#um(`SELECT count(*)::int AS por_enviar, count(*) FILTER (WHERE criado_em <= $2)::int AS atrasados, min(criado_em) AS desde
                     FROM facturacao_pedidos WHERE escola_id = $1 AND estado = 'por_enviar'`, [escolaId, antes]);
  }

  /** Os que esperam, do mais antigo para o mais recente, com o recibo e o aluno. */
  espera(escolaId, limite) {
    return this.#q(`SELECT p.id, p.tipo, p.falha, p.tentativas, p.criado_em, p.pagamento_id, g.numero || '/' || g.ano AS recibo, g.valor_total, a.id AS aluno_id, a.nome AS aluno
                    FROM facturacao_pedidos p JOIN pagamentos g ON g.id = p.pagamento_id JOIN alunos a ON a.id = g.aluno_id
                    WHERE p.escola_id = $1 AND p.estado = 'por_enviar' ORDER BY p.criado_em, p.id LIMIT $2`, [escolaId, limite]);
  }

  // -------------------------------------------------- Documentos

  async guardarDocumentos(escolaId, pagamentoId, documentos) {
    for (const d of documentos) {
      await this.#q(`
        INSERT INTO facturacao_documentos (id, escola_id, pagamento_id, numero, tipo, data, total, estado, mes, factura_id, substituido_por)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (id) DO UPDATE SET numero = excluded.numero, estado = excluded.estado, substituido_por = excluded.substituido_por, actualizado_em = now()
        WHERE facturacao_documentos.escola_id = $2 AND facturacao_documentos.pagamento_id = $3`,
      [d.id, escolaId, pagamentoId, d.numero, d.tipo, d.data, d.total, d.estado, d.mes ?? null, d.factura ?? null, d.substituidoPor ?? null]);
    }
  }

  documentosDoPagamento(pagamentoId, escolaId) {
    return this.#q(`SELECT ${DOCUMENTO} FROM facturacao_documentos WHERE pagamento_id = $1 AND escola_id = $2 ORDER BY data, numero`, [pagamentoId, escolaId]);
  }

  documento(id, escolaId) {
    return this.#um(`SELECT d.id, d.numero, d.tipo, d.estado, p.aluno_id FROM facturacao_documentos d JOIN pagamentos p ON p.id = d.pagamento_id WHERE d.id = $1 AND d.escola_id = $2`, [id, escolaId]);
  }

  documentosDoDia(escolaId, dia) { return this.#q(`SELECT ${DOCUMENTO} FROM facturacao_documentos WHERE escola_id = $1 AND data = $2 ORDER BY numero`, [escolaId, dia]); }

  /** Se o pagamento é desta escola e se está anulado; null se não existe. */
  async anulado(pagamentoId, escolaId) {
    const p = await this.#um('SELECT estado FROM pagamentos WHERE id = $1 AND escola_id = $2', [pagamentoId, escolaId]);
    return p && p.estado === 'anulado';
  }

  /** O que há de cada um destes pagamentos. @returns {Promise<Map<string, { pedidos: any[], documentos: any[] }>>} só os que passaram pela PJ Facturação */
  async dosPagamentos(escolaId, pagamentos) {
    const linhas = await this.#q(`
      SELECT 'pedido' AS que, p.pagamento_id, p.tipo, p.estado, p.falha, NULL::uuid AS id, NULL AS numero, NULL::uuid AS factura, NULL::date AS data FROM facturacao_pedidos p
        WHERE p.escola_id = $1 AND p.pagamento_id = ANY($2::uuid[])
      UNION ALL
      SELECT 'documento', d.pagamento_id, d.tipo, d.estado, NULL, d.id, d.numero, d.factura_id, d.data FROM facturacao_documentos d
        WHERE d.escola_id = $1 AND d.pagamento_id = ANY($2::uuid[]) ORDER BY data, numero`, [escolaId, pagamentos]);
    const mapa = new Map();
    for (const l of linhas) {
      if (!mapa.has(l.pagamento_id)) mapa.set(l.pagamento_id, { pedidos: [], documentos: [] });
      mapa.get(l.pagamento_id)[`${l.que}s`].push(l);
    }
    return mapa;
  }
}

export class RepositorioFacturacao extends RepositorioBase {
  #consultas = new ConsultasFacturacao((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  emTransaccao(fn) { return this.transaccao((cliente, eventos) => fn(ConsultasFacturacao.de(cliente), eventos)); }
}
