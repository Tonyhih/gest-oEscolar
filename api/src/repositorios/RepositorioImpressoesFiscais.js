import { RepositorioBase } from './RepositorioBase.js';

/**
 * O SQL das impressões das facturas (fiscal_impressoes): o que o papel mostra além da factura, quantas vezes já saiu e o
 * registo de cada uma. A escola vai sempre como parâmetro, além da RLS. Responsabilidade única: só ler e gravar.
 */
export class ConsultasImpressoesFiscais {
  #q;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q) { this.#q = q; }

  /** Sobre o cliente de uma transacção. */
  static de(cliente) { return new ConsultasImpressoesFiscais(async (sql, p) => (await cliente.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  /** O estado do documento e o que se imprime com ele: o aluno, o recibo e o estabelecimento (numa nota de crédito, os da factura). null se não for desta escola. */
  factura(id, escolaId) {
    return this.#um(`
      SELECT d.numero, d.tipo, d.estado, d.ambiente, p.aluno_id, a.nome AS aluno_nome, a.numero_processo, p.numero AS recibo_numero, p.ano AS recibo_ano,
             p.metodo, p.referencia, to_char(p.data_pagamento, 'YYYY-MM-DD') AS data_pagamento, e.nome AS estabelecimento_nome, e.morada AS estabelecimento_morada
      FROM fiscal_documentos d LEFT JOIN fiscal_documentos r ON r.id = d.referencia_documento_id
      JOIN pagamentos p ON p.id = coalesce(d.pagamento_id, r.pagamento_id) JOIN alunos a ON a.id = p.aluno_id
      JOIN fiscal_estabelecimentos e ON e.id = d.estabelecimento_id
      WHERE d.id = $1 AND d.escola_id = $2`, [id, escolaId]);
  }

  /** Quantas vezes já se imprimiu e os complementos com que saiu o original (null se ainda não saiu). */
  anteriores(id, escolaId) {
    return this.#um(`SELECT count(*)::int AS impressas, (SELECT o.complementos FROM fiscal_impressoes o WHERE o.documento_id = $1 AND o.escola_id = $2 AND o.ordem = 1) AS complementos
                     FROM fiscal_impressoes WHERE documento_id = $1 AND escola_id = $2`, [id, escolaId]);
  }

  /** @returns {Promise<boolean>} false se outro pedido ficou entretanto com esta ordem */
  async registar(escolaId, { documentoId, ordem, formato, complementos }, utilizadorId) {
    return Boolean(await this.#um(`INSERT INTO fiscal_impressoes (escola_id, documento_id, ordem, formato, complementos, impresso_por)
      VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (documento_id, ordem) DO NOTHING RETURNING id`,
    [escolaId, documentoId, ordem, formato, ordem === 1 ? JSON.stringify(complementos) : null, utilizadorId]));
  }
}

/** Repositório das impressões: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioImpressoesFiscais extends RepositorioBase {
  #consultas = new ConsultasImpressoesFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasImpressoesFiscais, eventos: any) => Promise<any>} fn */
  emTransaccao(fn) { return this.transaccao((cliente, eventos) => fn(ConsultasImpressoesFiscais.de(cliente), eventos)); }
}
