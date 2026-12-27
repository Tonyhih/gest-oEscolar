import { RepositorioBase } from './RepositorioBase.js';
import { inserir } from '../util/sql.js';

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
          AND s.ano = $4 AND s.tipo = 'FR' AND s.estado <> 'F' AND NOT s.contingencia AND NOT s.formacao)
      ORDER BY e.criado_em, e.id${fixar ? ' FOR SHARE OF e' : ''}`, [escolaId, nif, ambiente, ano]);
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
   * com NIF, vêm o NIF e o nome dessa factura.
   */
  clienteDoAluno(alunoId, escolaId) {
    return this.#um(`
      SELECT coalesce(f.nome, e.nome, a.nome) AS nome, a.morada, f.nif, e.id AS encarregado_id
      FROM alunos a
      LEFT JOIN LATERAL (SELECT x.id, x.nome FROM aluno_encarregados ae JOIN encarregados x ON x.id = ae.encarregado_id
                         WHERE ae.aluno_id = a.id ORDER BY ae.principal DESC, x.nome, x.id LIMIT 1) e ON true
      LEFT JOIN fiscal_clientes f ON f.encarregado_id = e.id
      WHERE a.id = $1 AND a.escola_id = $2`, [alunoId, escolaId]);
  }

  guardarNifDoCliente(escolaId, { encarregadoId, nif, nome }, utilizadorId) {
    return inserir(this.#executor, 'fiscal_clientes', { escola_id: escolaId, encarregado_id: encarregadoId, nif, nome, registado_por: utilizadorId });
  }

  /**
   * Grava o documento e as linhas, na série que lhe deu o número.
   * @param {string} escolaId
   * @param {import('../dominio/facturacao/index.js').DocumentoFiscal} documento
   * @param {{ serieId: string, sequencia: number, ambiente: string, momento: Date, pagamentoId: string, utilizadorId: string, versaoPrograma: string }} ligacoes
   */
  async gravar(escolaId, documento, { serieId, sequencia, ambiente, momento, pagamentoId, utilizadorId, versaoPrograma }) {
    const { id } = await inserir(this.#executor, 'fiscal_documentos', { escola_id: escolaId, serie_id: serieId, sequencia, ambiente, emitido_em: momento,
      pagamento_id: pagamentoId, emitido_por: utilizadorId, versao_programa: versaoPrograma, ...documento.paraLinha() });
    for (const [i, linha] of documento.linhas.entries()) {
      await inserir(this.#executor, 'fiscal_linhas', { escola_id: escolaId, documento_id: id, ordem: i + 1, ...linha.paraLinha() });
    }
    return id;
  }

  /** Guarda que o pagamento ficou sem factura, porquê, e o que foi indicado para quando se puder facturar. */
  guardarPorFacturar(escolaId, { pagamentoId, motivos, estabelecimentoId, nif }) {
    return inserir(this.#executor, 'fiscal_por_facturar', { escola_id: escolaId, pagamento_id: pagamentoId, motivos, estabelecimento_id: estabelecimentoId, nif });
  }

  /** O documento que conta para um pagamento (nem rejeitado nem anulado), ou null. */
  documentoDoPagamento(pagamentoId, escolaId) {
    return this.#um(`SELECT id, numero FROM fiscal_documentos
                     WHERE pagamento_id = $1 AND escola_id = $2 AND estado NOT IN ('rejeitado', 'anulado')`, [pagamentoId, escolaId]);
  }
}

/** Repositório dos documentos fiscais: exige o ContextoEscola e a ligação nesse contexto (RepositorioBase). */
export class RepositorioDocumentosFiscais extends RepositorioBase {
  #consultas = new ConsultasDocumentosFiscais((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
