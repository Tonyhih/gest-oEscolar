import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

const SQL_RUBRICA = `
  SELECT r.*, al.designacao AS ano_lectivo,
         CASE WHEN r.classe_id IS NULL THEN 'Todas as classes'
              ELSE (SELECT cc.designacao FROM classes c JOIN classes_catalogo cc ON cc.codigo = c.codigo WHERE c.id = r.classe_id) END AS classe
  FROM rubricas r JOIN anos_lectivos al ON al.id = r.ano_lectivo_id`;

/** As notas de crédito que devolvem dinheiro: as que a AGT não rejeitou, menos as que só abatem um mês adiantado que já tem a sua factura. */
const NOTAS = `SELECT n.id, n.escola_id, n.data, n.total, f.pagamento_id FROM fiscal_documentos n JOIN fiscal_documentos f ON f.id = n.referencia_documento_id
  WHERE n.tipo = 'NC' AND n.estado NOT IN ('rejeitado', 'anulado') AND n.mes IS NULL AND NOT n.formacao`;

/**
 * O que entrou e saiu, cada coisa no seu dia. Um pagamento conta no dia em que se recebeu, e uma nota de crédito no dia dela, a
 * abater. Um pagamento anulado sem nota não conta, como sempre; com notas, conta no dia dele pelo que elas devolvem, e o mês em que
 * se recebeu fica como estava.
 */
const MOVIMENTOS = `(
  SELECT p.escola_id, p.metodo, p.data_pagamento AS dia, 1 AS recibos, p.valor_total AS valor FROM pagamentos p WHERE p.estado = 'valido'
  UNION ALL
  SELECT p.escola_id, p.metodo, p.data_pagamento, 1, (SELECT sum(n.total) FROM (${NOTAS}) n WHERE n.pagamento_id = p.id) FROM pagamentos p
  WHERE p.estado = 'anulado' AND EXISTS (SELECT 1 FROM (${NOTAS}) n WHERE n.pagamento_id = p.id)
  UNION ALL
  SELECT p.escola_id, p.metodo, n.data, 0, -n.total FROM (${NOTAS}) n JOIN pagamentos p ON p.id = n.pagamento_id)`;

/** O mesmo, por cobrança. A multa é uma linha à parte nas facturas (LinhaFiscal). */
const VALORES_DA_NOTA = `sum(l.liquido + l.imposto) AS valor, coalesce(sum(l.liquido + l.imposto) FILTER (WHERE l.codigo LIKE '%-MULTA'), 0) AS multa`;
const MOVIMENTOS_POR_COBRANCA = `(
  SELECT p.escola_id, p.data_pagamento AS dia, i.cobranca_id, i.valor + i.multa AS valor, i.multa FROM pagamento_itens i JOIN pagamentos p ON p.id = i.pagamento_id WHERE p.estado = 'valido'
  UNION ALL
  SELECT p.escola_id, p.data_pagamento, l.cobranca_id, ${VALORES_DA_NOTA} FROM (${NOTAS}) n JOIN pagamentos p ON p.id = n.pagamento_id AND p.estado = 'anulado'
  JOIN fiscal_linhas l ON l.documento_id = n.id GROUP BY p.escola_id, p.data_pagamento, l.cobranca_id
  UNION ALL
  SELECT m.escola_id, m.data, m.cobranca_id, -m.valor, -m.multa FROM (SELECT n.escola_id, n.data, l.cobranca_id, ${VALORES_DA_NOTA} FROM (${NOTAS}) n
    JOIN fiscal_linhas l ON l.documento_id = n.id GROUP BY n.escola_id, n.data, l.cobranca_id) m)`;

/**
 * O SQL da tesouraria (Fase 3): o preçário (rubricas), os devedores, o resumo e o relatório do mês e o recibo.
 * As cobranças e os pagamentos com estados estão em RepositorioFinancas. Responsabilidade única: só ler e gravar.
 */
export class ConsultasTesouraria {
  #q;

  constructor(q) { this.#q = q; }

  // -------------------------------------------------- Preçário

  rubricas(escolaId, anoId) {
    return this.#q(`${SQL_RUBRICA} WHERE r.escola_id = $1 AND r.ano_lectivo_id = $2 ORDER BY r.tipo DESC, r.nome`, [escolaId, anoId]);
  }

  async rubrica(id) { return (await this.#q(`${SQL_RUBRICA} WHERE r.id = $1`, [id]))[0]; }

  async rubricaDaEscola(id, escolaId) {
    return (await this.#q('SELECT * FROM rubricas WHERE id = $1 AND escola_id = $2', [id, escolaId]))[0];
  }

  async inserirRubrica(escolaId, anoId, r) {
    return (await this.#q(`
    INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, classe_id, meses, dia_vencimento, multa_percentagem)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [escolaId, anoId, r.nome, r.tipo, r.valor, r.classe, r.meses, r.diaVencimento, r.multaPercentagem]))[0].id;
  }

  /** Muda só os campos dados (os outros ficam); as cobranças já geradas mantêm o valor. */
  async actualizarRubrica(id, escolaId, d) {
    await this.#q(`
    UPDATE rubricas SET nome = coalesce($3, nome), valor = coalesce($4, valor), dia_vencimento = coalesce($5, dia_vencimento),
           multa_percentagem = coalesce($6, multa_percentagem), activa = coalesce($7, activa)
    WHERE id = $1 AND escola_id = $2`,
    [id, escolaId, d.nome ?? null, d.valor ?? null, d.diaVencimento ?? null, d.multaPercentagem ?? null, d.activa ?? null]);
  }

  // -------------------------------------------------- Dívidas e resumo

  /** Alunos com cobranças vencidas e por pagar, do maior valor para o menor, com o encarregado principal. */
  devedores(escolaId, hoje, turma) {
    return this.#q(`
    SELECT a.id, a.nome, a.numero_processo, ${SQL_DESIGNACAO_TURMA} AS turma, t.id AS turma_id,
           count(*)::int AS cobrancas, sum(x.valor) AS total, min(x.vencimento) AS mais_antiga,
           array_agg(x.descricao ORDER BY x.vencimento) AS descricoes,
           (SELECT json_build_object('nome', e.nome, 'parentesco', ae.parentesco, 'telefone', e.telefone,
                                     'telefoneNormalizado', e.telefone_normalizado)
            FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
            WHERE ae.aluno_id = a.id ORDER BY ae.principal DESC, e.nome LIMIT 1) AS encarregado
    FROM cobrancas x
    JOIN alunos a ON a.id = x.aluno_id
    LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
    LEFT JOIN turmas t ON t.id = m.turma_id
    LEFT JOIN classes c ON c.id = t.classe_id LEFT JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE x.escola_id = $1 AND x.estado = 'pendente' AND x.vencimento < $2 AND ($3::uuid IS NULL OR t.id = $3)
    GROUP BY a.id, a.nome, a.numero_processo, cc.codigo, t.nome, t.id
    ORDER BY sum(x.valor) DESC, a.nome`, [escolaId, hoje, turma ?? null]);
  }

  async designacaoTurma(turmaId, escolaId) {
    return (await this.#q(`SELECT ${SQL_DESIGNACAO_TURMA} AS d FROM turmas t JOIN classes c ON c.id = t.classe_id
                       JOIN classes_catalogo cc ON cc.codigo = c.codigo WHERE t.id = $1 AND t.escola_id = $2`, [turmaId, escolaId]))[0]?.d;
  }

  recebidoPorMetodo(escolaId, mes) {
    return this.#q(`
    SELECT metodo, sum(recibos)::int AS pagamentos, sum(valor) AS total FROM ${MOVIMENTOS} m
    WHERE escola_id = $1 AND to_char(dia, 'YYYY-MM') = $2 GROUP BY metodo ORDER BY metodo`,
    [escolaId, mes]);
  }

  /** As notas de crédito do mês, que o recebido já traz descontadas. */
  async devolvido(escolaId, mes) {
    return (await this.#q(`SELECT count(*)::int AS notas, coalesce(sum(total), 0) AS total FROM (${NOTAS}) n WHERE escola_id = $1 AND to_char(data, 'YYYY-MM') = $2`, [escolaId, mes]))[0];
  }

  async divida(escolaId, hoje) {
    return (await this.#q(`
    SELECT coalesce(sum(valor) FILTER (WHERE vencimento < $2), 0) AS em_atraso, coalesce(sum(valor), 0) AS pendente
    FROM cobrancas WHERE escola_id = $1 AND estado = 'pendente'`, [escolaId, hoje]))[0];
  }

  /** Pagamentos e total de dois meses (o do relatório e o anterior). */
  totaisDosMeses(escolaId, mes, anterior) {
    return this.#q(`
    SELECT to_char(dia, 'YYYY-MM') AS mes, sum(recibos)::int AS pagamentos, coalesce(sum(valor), 0) AS total
    FROM ${MOVIMENTOS} m WHERE escola_id = $1 AND to_char(dia, 'YYYY-MM') IN ($2, $3)
    GROUP BY 1`, [escolaId, mes, anterior]);
  }

  /** Itens pagos no mês, com os devolvidos a abater: a classe vem da matrícula da cobrança (ou da matrícula activa do aluno). */
  itensPagos(escolaId, mes) {
    return this.#q(`
    SELECT coalesce(cc.designacao, cca.designacao, 'Sem turma') AS classe, coalesce(cc.ordem, cca.ordem, 99) AS ordem,
           r.nome AS rubrica, r.tipo, i.valor, i.multa
    FROM ${MOVIMENTOS_POR_COBRANCA} i
    JOIN cobrancas x ON x.id = i.cobranca_id
    JOIN rubricas r ON r.id = x.rubrica_id
    LEFT JOIN matriculas mx ON mx.id = x.matricula_id LEFT JOIN turmas tx ON tx.id = mx.turma_id
    LEFT JOIN classes cx ON cx.id = tx.classe_id LEFT JOIN classes_catalogo cc ON cc.codigo = cx.codigo
    LEFT JOIN matriculas ma ON ma.aluno_id = x.aluno_id AND ma.estado = 'activa' LEFT JOIN turmas ta ON ta.id = ma.turma_id
    LEFT JOIN classes ca ON ca.id = ta.classe_id LEFT JOIN classes_catalogo cca ON cca.codigo = ca.codigo
    WHERE i.escola_id = $1 AND to_char(i.dia, 'YYYY-MM') = $2`, [escolaId, mes]);
  }

  /** Os recibos anulados sem nota de crédito: os outros contam no mês dela. */
  async anulados(escolaId, mes) {
    return (await this.#q(`
    SELECT count(*)::int AS n, coalesce(sum(valor_total), 0) AS total FROM pagamentos p
    WHERE escola_id = $1 AND estado = 'anulado' AND to_char(data_pagamento, 'YYYY-MM') = $2 AND NOT EXISTS (SELECT 1 FROM (${NOTAS}) n WHERE n.pagamento_id = p.id)`, [escolaId, mes]))[0];
  }

  async alunosEmDivida(escolaId, hoje) {
    return (await this.#q(`
    SELECT count(DISTINCT aluno_id)::int AS n FROM cobrancas WHERE escola_id = $1 AND estado = 'pendente' AND vencimento < $2`,
    [escolaId, hoje]))[0].n;
  }

  // -------------------------------------------------- Recibo

  async pagamento(pagamentoId, escolaId) {
    return (await this.#q(`
    SELECT p.*, us.nome AS registado_por_nome, a.nome AS aluno_nome, a.numero_processo,
           (e.facturacao_electronica AND EXISTS (SELECT 1 FROM fiscal_series s WHERE s.escola_id = p.escola_id AND NOT s.formacao)) AS escola_factura
    FROM pagamentos p JOIN utilizadores us ON us.id = p.registado_por JOIN alunos a ON a.id = p.aluno_id JOIN escolas e ON e.id = p.escola_id
    WHERE p.id = $1 AND p.escola_id = $2`, [pagamentoId, escolaId]))[0];
  }

  itensDoPagamento(pagamentoId) {
    return this.#q(`
    SELECT c.descricao, i.valor, i.multa FROM pagamento_itens i JOIN cobrancas c ON c.id = i.cobranca_id
    WHERE i.pagamento_id = $1 ORDER BY c.vencimento`, [pagamentoId]);
  }

  /** A turma da matrícula mais recente (não anulada) do aluno. */
  async turmaDoAluno(alunoId) {
    return (await this.#q(`
    SELECT ${SQL_DESIGNACAO_TURMA} AS turma FROM matriculas m JOIN turmas t ON t.id = m.turma_id
    JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE m.aluno_id = $1 AND m.estado <> 'anulada' ORDER BY m.criado_em DESC LIMIT 1`, [alunoId]))[0]?.turma;
  }

  async encarregadoPrincipal(alunoId) {
    return (await this.#q(`
    SELECT e.nome FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
    WHERE ae.aluno_id = $1 ORDER BY ae.principal DESC LIMIT 1`, [alunoId]))[0]?.nome;
  }
}

/** Repositório da tesouraria (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioTesouraria extends RepositorioBase {
  #consultas = new ConsultasTesouraria((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
