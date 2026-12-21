import { camel } from '../util/sql.js';
import { naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { registar } from '../repositorios/RepositorioAuditoria.js';
import { anoActivo } from '../aplicacao/estrutura/partilhado.js';
import { SQL_DESIGNACAO_TURMA } from '../repositorios/sqlPartilhado.js';
import { casosDeUsoFinancas } from '../aplicacao/financas/index.js';
import { ApresentadorFinancas } from '../vistas/financas/ApresentadorFinancas.js';
import { dadosEscola } from '../aplicacao/cabecalho/index.js';
import * as pdf from '../pdf/gerador.js';
import { Dinheiro } from '../dominio/partilhado/Dinheiro.js';

// Pagamentos e propinas (RF57–RF62). Valores em Kwanzas; cobranças e pagamentos nunca se apagam.

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const hoje = () => new Date().toISOString().slice(0, 10);
// Os valores vêm do numeric(12,2) (texto no pg, número no PGlite); as contas em Kz fazem-se com o Dinheiro, em cêntimos.

// ======================================================================
// Preçário (rubricas)
// ======================================================================

const SQL_RUBRICA = `
  SELECT r.*, al.designacao AS ano_lectivo,
         CASE WHEN r.classe_id IS NULL THEN 'Todas as classes'
              ELSE (SELECT cc.designacao FROM classes c JOIN classes_catalogo cc ON cc.codigo = c.codigo WHERE c.id = r.classe_id) END AS classe
  FROM rubricas r JOIN anos_lectivos al ON al.id = r.ano_lectivo_id`;

export async function listarRubricas(bd, u, { anoLectivo }) {
  const ano = anoLectivo ?? (await anoActivo(bd, u.escolaId)).id;
  const { rows } = await bd.query(`${SQL_RUBRICA} WHERE r.escola_id = $1 AND r.ano_lectivo_id = $2 ORDER BY r.tipo DESC, r.nome`, [u.escolaId, ano]);
  return camel(rows);
}

export async function criarRubrica(bd, u, d) {
  const ano = d.anoLectivo ?? (await anoActivo(bd, u.escolaId)).id;
  if (d.tipo === 'propina' && !d.meses?.length) throw regra('Indique os meses da propina.');
  const { rows } = await bd.query(`
    INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, classe_id, meses, dia_vencimento, multa_percentagem)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
  [u.escolaId, ano, d.nome, d.tipo, d.valor, d.classe ?? null, d.tipo === 'propina' ? d.meses : null,
    d.diaVencimento ?? 10, d.multaPercentagem ?? 0]);
  await registar(bd, u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'criar_rubrica', depois: d });
  return camel((await bd.query(`${SQL_RUBRICA} WHERE r.id = $1`, [rows[0].id])).rows[0]);
}

/** Muda a rubrica para as cobranças futuras; as já geradas mantêm o valor. */
export async function actualizarRubrica(bd, u, id, d) {
  const antes = (await bd.query('SELECT * FROM rubricas WHERE id = $1 AND escola_id = $2', [id, u.escolaId])).rows[0];
  if (!antes) throw naoEncontrado('Rubrica');
  await bd.query(`
    UPDATE rubricas SET nome = coalesce($3, nome), valor = coalesce($4, valor), dia_vencimento = coalesce($5, dia_vencimento),
           multa_percentagem = coalesce($6, multa_percentagem), activa = coalesce($7, activa)
    WHERE id = $1 AND escola_id = $2`,
  [id, u.escolaId, d.nome ?? null, d.valor ?? null, d.diaVencimento ?? null, d.multaPercentagem ?? null, d.activa ?? null]);
  await registar(bd, u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'actualizar_rubrica', antes: camel(antes), depois: d });
  return camel((await bd.query(`${SQL_RUBRICA} WHERE r.id = $1`, [id])).rows[0]);
}

// As propinas, as cobranças, a ficha do aluno e os pagamentos estão em src/aplicacao/financas (fase 4, com
// os estados no domínio). A ficha continua aqui para o portal, que a monta dentro do seu próprio serviço.

/** A ficha financeira do aluno (cobranças, pagamentos e totais), no JSON da API. */
export async function fichaFinanceira(bd, u, alunoId) {
  return ApresentadorFinancas.ficha(await casosDeUsoFinancas(bd).obterFicha.executar(u, { alunoId }));
}

// ======================================================================
// Dívidas e resumo
// ======================================================================

/**
 * Resume as descrições das cobranças em atraso, agrupando os meses da mesma rubrica:
 * 'Propina 7.ª classe – Setembro 2026, Propina 7.ª classe – Outubro 2026, Declaração'
 *   → 'Propina 7.ª classe: Set, Out 2026; Declaração'
 */
export function resumirDescricoes(descricoes) {
  const grupos = new Map();
  for (const d of descricoes) {
    const m = /^(.*) – (\p{L}+) (\d{4})$/u.exec(d);
    const chave = m ? m[1] : d;
    if (!grupos.has(chave)) grupos.set(chave, []);
    if (m) grupos.get(chave).push({ mes: m[2].slice(0, 3), ano: m[3] });
  }
  return [...grupos].map(([nome, meses]) => {
    if (!meses.length) return nome;
    const anos = [...new Set(meses.map((x) => x.ano))];
    const lista = anos.length === 1 ? `${meses.map((x) => x.mes).join(', ')} ${anos[0]}` : meses.map((x) => `${x.mes} ${x.ano}`).join(', ');
    return `${nome}: ${lista}`;
  }).join('; ');
}

/**
 * Alunos com cobranças vencidas e por pagar, do maior valor para o menor, com o encarregado principal
 * (nome e telefone) para a secretaria ligar ou mandar uma mensagem.
 */
export async function dividas(bd, u, { turma }) {
  const { rows } = await bd.query(`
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
    ORDER BY sum(x.valor) DESC, a.nome`, [u.escolaId, hoje(), turma ?? null]);
  return rows.map((r) => ({ ...camel(r), encarregado: r.encarregado, descricoes: resumirDescricoes(r.descricoes), total: Dinheiro.kwanzas(r.total).kwanzas }));
}

/** Lista de devedores em PDF (toda a escola ou uma turma), com o encarregado e o telefone. */
export async function dividasPdf(bd, u, { turma }) {
  const linhas = await dividas(bd, u, { turma });
  const nomeTurma = turma
    ? (await bd.query(`SELECT ${SQL_DESIGNACAO_TURMA} AS d FROM turmas t JOIN classes c ON c.id = t.classe_id
                       JOIN classes_catalogo cc ON cc.codigo = c.codigo WHERE t.id = $1 AND t.escola_id = $2`, [turma, u.escolaId])).rows[0]?.d
    : null;
  if (turma && !nomeTurma) throw naoEncontrado('Turma');
  await registar(bd, u, { entidade: 'financas', accao: 'exportar_devedores' });
  return pdf.listaDevedores({ escola: await dadosEscola(bd, u.escolaId), hoje: hoje(), turma: nomeTurma, linhas });
}

/** Recebido num mês (por método) e totais em dívida. */
export async function resumo(bd, u, { mes }) {
  const m = mes ?? hoje().slice(0, 7);
  const recebido = (await bd.query(`
    SELECT metodo, count(*)::int AS pagamentos, sum(valor_total) AS total FROM pagamentos
    WHERE escola_id = $1 AND estado = 'valido' AND to_char(data_pagamento, 'YYYY-MM') = $2 GROUP BY metodo ORDER BY metodo`,
  [u.escolaId, m])).rows.map((r) => ({ ...r, total: Dinheiro.kwanzas(r.total).kwanzas }));
  const divida = (await bd.query(`
    SELECT coalesce(sum(valor) FILTER (WHERE vencimento < $2), 0) AS em_atraso, coalesce(sum(valor), 0) AS pendente
    FROM cobrancas WHERE escola_id = $1 AND estado = 'pendente'`, [u.escolaId, hoje()])).rows[0];
  return {
    mes: m, recebido, totalRecebido: Dinheiro.somarKwanzas(recebido.map((r) => r.total)).kwanzas,
    emAtraso: Dinheiro.kwanzas(divida.em_atraso).kwanzas, pendente: Dinheiro.kwanzas(divida.pendente).kwanzas,
  };
}

/** O mês anterior de 'aaaa-mm'. */
export function mesAnterior(m) {
  const [a, n] = m.split('-').map(Number);
  return n === 1 ? `${a - 1}-12` : `${a}-${String(n - 1).padStart(2, '0')}`;
}

/**
 * Relatório financeiro de um mês: recebido por método, por classe e por rubrica, comparado com o mês anterior,
 * recibos anulados e o que está em dívida (à data de hoje).
 */
export async function relatorio(bd, u, { mes }) {
  const m = mes ?? hoje().slice(0, 7);
  const anterior = mesAnterior(m);
  const base = await resumo(bd, u, { mes: m });
  const totais = (await bd.query(`
    SELECT to_char(data_pagamento, 'YYYY-MM') AS mes, count(*)::int AS pagamentos, coalesce(sum(valor_total), 0) AS total
    FROM pagamentos WHERE escola_id = $1 AND estado = 'valido' AND to_char(data_pagamento, 'YYYY-MM') IN ($2, $3)
    GROUP BY 1`, [u.escolaId, m, anterior])).rows;
  const doMes = (k) => totais.find((r) => r.mes === k);
  // Itens pagos no mês: a classe vem da matrícula da cobrança (ou da matrícula activa do aluno)
  const itens = (await bd.query(`
    SELECT coalesce(cc.designacao, cca.designacao, 'Sem turma') AS classe, coalesce(cc.ordem, cca.ordem, 99) AS ordem,
           r.nome AS rubrica, r.tipo, (i.valor + i.multa) AS valor, i.multa
    FROM pagamento_itens i
    JOIN pagamentos p ON p.id = i.pagamento_id
    JOIN cobrancas x ON x.id = i.cobranca_id
    JOIN rubricas r ON r.id = x.rubrica_id
    LEFT JOIN matriculas mx ON mx.id = x.matricula_id LEFT JOIN turmas tx ON tx.id = mx.turma_id
    LEFT JOIN classes cx ON cx.id = tx.classe_id LEFT JOIN classes_catalogo cc ON cc.codigo = cx.codigo
    LEFT JOIN matriculas ma ON ma.aluno_id = x.aluno_id AND ma.estado = 'activa' LEFT JOIN turmas ta ON ta.id = ma.turma_id
    LEFT JOIN classes ca ON ca.id = ta.classe_id LEFT JOIN classes_catalogo cca ON cca.codigo = ca.codigo
    WHERE p.escola_id = $1 AND p.estado = 'valido' AND to_char(p.data_pagamento, 'YYYY-MM') = $2`, [u.escolaId, m])).rows;
  const agrupar = (chave, ordem) => {
    const mapa = new Map();
    for (const r of itens) {
      const k = r[chave];
      if (!mapa.has(k)) mapa.set(k, { nome: k, ordem: ordem ? r[ordem] : 0, total: Dinheiro.ZERO });
      mapa.get(k).total = mapa.get(k).total.mais(Dinheiro.kwanzas(r.valor));
    }
    return [...mapa.values()].sort((a, b) => (ordem ? a.ordem - b.ordem : b.total.centimos - a.total.centimos) || a.nome.localeCompare(b.nome, 'pt'))
      .map(({ ordem: _o, ...x }) => ({ ...x, total: x.total.kwanzas }));
  };
  const anulados = (await bd.query(`
    SELECT count(*)::int AS n, coalesce(sum(valor_total), 0) AS total FROM pagamentos
    WHERE escola_id = $1 AND estado = 'anulado' AND to_char(data_pagamento, 'YYYY-MM') = $2`, [u.escolaId, m])).rows[0];
  const alunosEmDivida = (await bd.query(`
    SELECT count(DISTINCT aluno_id)::int AS n FROM cobrancas WHERE escola_id = $1 AND estado = 'pendente' AND vencimento < $2`,
  [u.escolaId, hoje()])).rows[0].n;
  const totalMes = Dinheiro.kwanzas(doMes(m)?.total ?? 0).kwanzas;
  const totalAnterior = Dinheiro.kwanzas(doMes(anterior)?.total ?? 0).kwanzas;
  return {
    mes: m, mesAnterior: anterior,
    totalRecebido: totalMes, pagamentos: doMes(m)?.pagamentos ?? 0,
    anterior: { totalRecebido: totalAnterior, pagamentos: doMes(anterior)?.pagamentos ?? 0 },
    variacao: totalAnterior ? Math.round(((totalMes - totalAnterior) / totalAnterior) * 100) : null,
    porMetodo: base.recebido, porClasse: agrupar('classe', 'ordem'), porRubrica: agrupar('rubrica'),
    multas: Dinheiro.somarKwanzas(itens.map((r) => r.multa)).kwanzas,
    anulados: { recibos: anulados.n, total: Dinheiro.kwanzas(anulados.total).kwanzas },
    emAtraso: base.emAtraso, pendente: base.pendente, alunosEmDivida,
  };
}

/** Relatório financeiro do mês em PDF, para a direcção. */
export async function relatorioPdf(bd, u, { mes }) {
  const r = await relatorio(bd, u, { mes });
  await registar(bd, u, { entidade: 'financas', accao: 'exportar_relatorio_mensal', depois: { mes: r.mes } });
  return pdf.relatorioFinanceiro({ escola: await dadosEscola(bd, u.escolaId), hoje: hoje(), nomeMes: nomeMes(r.mes), nomeMesAnterior: nomeMes(r.mesAnterior), ...r });
}

/** 'aaaa-mm' → 'Março de 2027'. */
export function nomeMes(m) {
  const [a, n] = m.split('-').map(Number);
  return `${MESES[n - 1]} de ${a}`;
}

// ======================================================================
// Recibo
// ======================================================================

/** Dados do recibo. O encarregado e o aluno só vêem os recibos dos seus alunos. */
export async function dadosRecibo(bd, u, pagamentoId, alunosPermitidos) {
  const p = (await bd.query(`
    SELECT p.*, us.nome AS registado_por_nome, a.nome AS aluno_nome, a.numero_processo
    FROM pagamentos p JOIN utilizadores us ON us.id = p.registado_por JOIN alunos a ON a.id = p.aluno_id
    WHERE p.id = $1 AND p.escola_id = $2`, [pagamentoId, u.escolaId])).rows[0];
  if (!p) throw naoEncontrado('Pagamento');
  if (alunosPermitidos && !alunosPermitidos.includes(p.aluno_id)) throw naoEncontrado('Pagamento');
  if (u.perfil === 'professor' || u.perfil === 'coordenador') throw proibido();
  const itens = (await bd.query(`
    SELECT c.descricao, i.valor, i.multa FROM pagamento_itens i JOIN cobrancas c ON c.id = i.cobranca_id
    WHERE i.pagamento_id = $1 ORDER BY c.vencimento`, [pagamentoId])).rows.map((i) => ({ ...i, valor: Dinheiro.kwanzas(i.valor).kwanzas, multa: Dinheiro.kwanzas(i.multa).kwanzas }));
  const turma = (await bd.query(`
    SELECT ${SQL_DESIGNACAO_TURMA} AS turma FROM matriculas m JOIN turmas t ON t.id = m.turma_id
    JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE m.aluno_id = $1 AND m.estado <> 'anulada' ORDER BY m.criado_em DESC LIMIT 1`, [p.aluno_id])).rows[0];
  const ee = (await bd.query(`
    SELECT e.nome FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
    WHERE ae.aluno_id = $1 ORDER BY ae.principal DESC LIMIT 1`, [p.aluno_id])).rows[0];
  return {
    numeroTexto: `${p.numero}/${p.ano}`, data: String(p.data_pagamento).slice(0, 10), metodo: p.metodo, referencia: p.referencia,
    valorTotal: Dinheiro.kwanzas(p.valor_total).kwanzas, anulado: p.estado === 'anulado', anuladoMotivo: p.anulado_motivo,
    registadoPor: p.registado_por_nome, aluno: { nome: p.aluno_nome, numeroProcesso: p.numero_processo, turma: turma?.turma ?? null },
    pagador: ee?.nome ?? p.aluno_nome, itens,
  };
}
