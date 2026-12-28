import { RepositorioBase } from './RepositorioBase.js';
import { naoEncontrado } from '../middleware/erros.js';
import { Cobranca, Pagamento } from '../dominio/financas/index.js';

/**
 * Leitura e escrita das cobranças e dos pagamentos (fase 4 da arquitectura-alvo). Os valores entram e saem
 * em Kz (numeric(12,2)); o domínio trabalha em cêntimos (Dinheiro). As mudanças de estado fazem-se numa
 * unidade de trabalho (emTransaccao), com as linhas bloqueadas enquanto se decide.
 */
export class RepositorioFinancas extends RepositorioBase {
  async aluno(alunoId) {
    const a = await this.um('SELECT id, nome, numero_processo FROM alunos WHERE id = $1 AND escola_id = $2', [alunoId, this.escolaId]);
    if (!a) throw naoEncontrado('Aluno');
    return a;
  }

  /** A rubrica, com a designação do ano lectivo (para o calendário das propinas). */
  async rubrica(id) {
    const r = await this.um(`SELECT r.*, al.designacao FROM rubricas r JOIN anos_lectivos al ON al.id = r.ano_lectivo_id
                             WHERE r.id = $1 AND r.escola_id = $2`, [id, this.escolaId]);
    if (!r) throw naoEncontrado('Rubrica');
    return r;
  }

  async inicioPrimeiroTrimestre(anoLectivoId) {
    return (await this.um('SELECT inicio FROM trimestres WHERE ano_lectivo_id = $1 AND numero = 1', [anoLectivoId]))?.inicio ?? null;
  }

  async matriculaActivaDoAluno(alunoId) {
    return (await this.um(`SELECT id FROM matriculas WHERE aluno_id = $1 AND estado = 'activa' ORDER BY criado_em DESC LIMIT 1`,
      [alunoId]))?.id ?? null;
  }

  async inserirCobranca({ alunoId, matriculaId, rubricaId, descricao, valor, vencimento, utilizadorId }) {
    return this.um(`
      INSERT INTO cobrancas (escola_id, aluno_id, matricula_id, rubrica_id, descricao, valor, vencimento, criado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [this.escolaId, alunoId, matriculaId, rubricaId, descricao, valor.kwanzas, vencimento, utilizadorId]);
  }

  /** As cobranças do aluno (todas, de qualquer estado), por vencimento: a linha e o objecto do domínio. */
  async cobrancasDoAluno(alunoId) {
    const linhas = await this.todos(`
      SELECT c.id, c.descricao, c.valor, c.vencimento, c.estado, c.anulada_motivo, c.mes_referencia, r.tipo, r.multa_percentagem
      FROM cobrancas c JOIN rubricas r ON r.id = c.rubrica_id
      WHERE c.aluno_id = $1 AND c.escola_id = $2 ORDER BY c.vencimento, c.descricao`, [alunoId, this.escolaId]);
    return linhas.map((linha) => ({ linha, cobranca: new Cobranca(linha) }));
  }

  /** Os pagamentos do aluno, do mais recente para o mais antigo, com os itens e a factura-recibo ou porque ficou sem ela. */
  pagamentosDoAluno(alunoId) {
    return this.todos(`
      SELECT p.id, p.numero, p.ano, p.valor_total, p.metodo, p.referencia, p.data_pagamento, p.estado, p.anulado_motivo,
             us.nome AS registado_por,
             coalesce((SELECT json_agg(json_build_object('descricao', c.descricao, 'valor', i.valor, 'multa', i.multa) ORDER BY c.vencimento)
                       FROM pagamento_itens i JOIN cobrancas c ON c.id = i.cobranca_id WHERE i.pagamento_id = p.id), '[]') AS itens,
             (SELECT json_agg(x.factura ORDER BY x.primeira DESC, x.emitido_em, x.numero) FROM (
              SELECT DISTINCT ON (f.tipo, f.mes) f.emitido_em, f.numero, f.tipo = 'FR' AND f.mes IS NULL AS primeira,
                     json_strip_nulls(json_build_object('id', f.id, 'numero', f.numero, 'estado', f.estado, 'semValorFiscal', f.ambiente <> 'producao' OR f.formacao,
                       'mes', to_char(f.mes, 'YYYY-MM'), 'total', f.total,
                       'contingencia', CASE WHEN f.contingencia THEN true END,
                       'regista', CASE f.origem WHEN 'M' THEN 'factura em papel, série ' || f.origem_serie || ' n.º ' || f.origem_numero
                                                WHEN 'D' THEN 'factura FR ' || f.origem_serie || '/' || f.origem_numero END,
                       'substitui', (SELECT r.numero FROM fiscal_documentos r WHERE r.id = f.corrige_documento_id),
                       'notasCredito', (SELECT json_agg(json_build_object('id', n.id, 'numero', n.numero, 'natureza', n.natureza, 'estado', n.estado, 'total', n.total, 'mes', to_char(n.mes, 'YYYY-MM')) ORDER BY n.emitido_em, n.id)
                                        FROM fiscal_documentos n WHERE n.referencia_documento_id = f.id))) AS factura
              FROM fiscal_documentos f WHERE f.pagamento_id = p.id ORDER BY f.tipo, f.mes, f.emitido_em DESC) x) AS facturas,
             (SELECT json_build_object('motivos', s.motivos) FROM fiscal_por_facturar s
              WHERE s.pagamento_id = p.id AND NOT EXISTS (SELECT 1 FROM fiscal_documentos f WHERE f.pagamento_id = p.id)
                AND NOT EXISTS (SELECT 1 FROM fiscal_recuperados x WHERE x.pagamento_id = p.id)) AS sem_factura,
             (SELECT x.numero FROM fiscal_recuperados x WHERE x.pagamento_id = p.id) AS factura_recuperada
      FROM pagamentos p JOIN utilizadores us ON us.id = p.registado_por
      WHERE p.aluno_id = $1 AND p.escola_id = $2 ORDER BY p.data_pagamento DESC, p.numero DESC`, [alunoId, this.escolaId]);
  }

  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new UnidadeTrabalhoFinancas(cliente, this.escolaId), eventos));
  }
}

/** As escritas das finanças numa transacção (Unit of Work). `cliente` serve a auditoria e os avisos. */
export class UnidadeTrabalhoFinancas {
  #c;
  #escolaId;

  constructor(cliente, escolaId) {
    this.#c = cliente;
    this.#escolaId = escolaId;
  }

  get cliente() { return this.#c; }

  async #linhas(sql, parametros) { return (await this.#c.query(sql, parametros)).rows; }

  /** As matrículas activas do ano lectivo (e da classe, se indicada) a quem se geram as propinas. */
  matriculasActivas(anoLectivoId, classeId) {
    return this.#linhas(`
      SELECT m.id, m.aluno_id FROM matriculas m JOIN turmas t ON t.id = m.turma_id
      WHERE m.escola_id = $1 AND m.ano_lectivo_id = $2 AND m.estado = 'activa' AND ($3::uuid IS NULL OR t.classe_id = $3)`,
    [this.#escolaId, anoLectivoId, classeId]);
  }

  /** Cria a propina de um mês, se ainda não existir para a matrícula. Diz se a criou. */
  async inserirPropina({ matricula, rubrica, propina, utilizadorId }) {
    const linhas = await this.#linhas(`
      INSERT INTO cobrancas (escola_id, aluno_id, matricula_id, rubrica_id, descricao, mes_referencia, valor, vencimento, criado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (matricula_id, rubrica_id, mes_referencia) WHERE mes_referencia IS NOT NULL DO NOTHING RETURNING id`,
    [this.#escolaId, matricula.aluno_id, matricula.id, rubrica.id, propina.descricao, propina.mesReferencia, rubrica.valor,
      propina.vencimento, utilizadorId]);
    return linhas.length > 0;
  }

  /** As cobranças pedidas que são do aluno, bloqueadas, com a multa da rubrica. */
  async cobrancasDoAluno(ids, alunoId) {
    const linhas = await this.#linhas(`
      SELECT c.id, c.descricao, c.valor, c.vencimento, c.estado, r.multa_percentagem
      FROM cobrancas c JOIN rubricas r ON r.id = c.rubrica_id
      WHERE c.id = ANY($1::uuid[]) AND c.aluno_id = $2 AND c.escola_id = $3 FOR UPDATE OF c`, [ids, alunoId, this.#escolaId]);
    return linhas.map((l) => new Cobranca(l));
  }

  /**
   * Grava um pagamento novo com o número de recibo seguinte da escola no ano (a linha da escola fica
   * bloqueada até ao fim da transacção: não há números repetidos), os itens e as cobranças pagas.
   */
  async gravarPagamento(pagamento, { alunoId, referencia, utilizadorId }) {
    await this.#c.query('SELECT id FROM escolas WHERE id = $1 FOR UPDATE', [this.#escolaId]);
    const [{ n }] = await this.#linhas('SELECT coalesce(max(numero), 0) + 1 AS n FROM pagamentos WHERE escola_id = $1 AND ano = $2',
      [this.#escolaId, pagamento.ano]);
    const [p] = await this.#linhas(`
      INSERT INTO pagamentos (escola_id, aluno_id, numero, ano, valor_total, metodo, referencia, data_pagamento, registado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [this.#escolaId, alunoId, n, pagamento.ano, pagamento.total.kwanzas, pagamento.metodo, referencia ?? null, pagamento.data, utilizadorId]);
    pagamento.id = p.id;
    pagamento.numero = n;
    for (const i of pagamento.itens) {
      await this.#c.query('INSERT INTO pagamento_itens (escola_id, pagamento_id, cobranca_id, valor, multa) VALUES ($1, $2, $3, $4, $5)',
        [this.#escolaId, p.id, i.cobranca.id, i.valor.kwanzas, i.multa.kwanzas]);
      await this.gravarEstadoCobranca(i.cobranca);
    }
    return pagamento;
  }

  /** O pagamento bloqueado: o objecto do domínio (sem os itens) e a linha (para a auditoria e o aviso). */
  async pagamento(id) {
    const [linha] = await this.#linhas('SELECT * FROM pagamentos WHERE id = $1 AND escola_id = $2 FOR UPDATE', [id, this.#escolaId]);
    if (!linha) throw naoEncontrado('Pagamento');
    const pagamento = new Pagamento({ id: linha.id, estado: linha.estado, numero: linha.numero, ano: linha.ano,
      data: linha.data_pagamento, metodo: linha.metodo, itens: [] });
    return { pagamento, linha };
  }

  /** As cobranças pagas por um pagamento, bloqueadas. */
  async cobrancasDoPagamento(pagamentoId) {
    const linhas = await this.#linhas(`
      SELECT c.id, c.descricao, c.valor, c.vencimento, c.estado FROM cobrancas c
      WHERE c.id IN (SELECT cobranca_id FROM pagamento_itens WHERE pagamento_id = $1) FOR UPDATE`, [pagamentoId]);
    return linhas.map((l) => new Cobranca(l));
  }

  gravarAnulacaoPagamento(pagamento, { motivo, utilizadorId }) {
    return this.#c.query('UPDATE pagamentos SET estado = $2, anulado_motivo = $3, anulado_por = $4 WHERE id = $1',
      [pagamento.id, String(pagamento.estado), motivo, utilizadorId]);
  }

  /** A cobrança bloqueada: o objecto do domínio e a linha. */
  async cobranca(id) {
    const [linha] = await this.#linhas('SELECT * FROM cobrancas WHERE id = $1 AND escola_id = $2 FOR UPDATE', [id, this.#escolaId]);
    if (!linha) throw naoEncontrado('Cobrança');
    return { cobranca: new Cobranca(linha), linha };
  }

  gravarEstadoCobranca(cobranca, { motivo } = {}) {
    return motivo === undefined
      ? this.#c.query('UPDATE cobrancas SET estado = $2 WHERE id = $1', [cobranca.id, String(cobranca.estado)])
      : this.#c.query('UPDATE cobrancas SET estado = $2, anulada_motivo = $3 WHERE id = $1', [cobranca.id, String(cobranca.estado), motivo]);
  }
}
