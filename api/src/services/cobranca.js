// Página «Cobrança» do administrador da plataforma: o preço que cada escola paga por aluno
// matriculado, as notas de cobrança (geradas com os números do dia) e o registo de paga ou não paga, e o
// preço por aluno da plataforma. A palavra-passe dos directores está em acessoRestrito.js.
import { naoEncontrado, regra } from '../middleware/erros.js';
import { paginar } from '../util/sql.js';
import { registar } from './auditoria.js';
import { dadosEscola } from './documentos.js';
import * as pdf from '../pdf/gerador.js';
import { Dinheiro } from '../dominio/partilhado/Dinheiro.js';

const hoje = () => new Date().toISOString().slice(0, 10);
/** Cópia, na auditoria de cada escola, da mudança do preço por aluno da plataforma. */
export const ACCAO_COPIA_PRECO = 'preco_aluno_plataforma';
// O PostgreSQL devolve numeric como texto (no pg); os testes (PGlite) já o convertem em número. Um valor em
// falta fica null; as contas fazem-se com o Dinheiro, em cêntimos.
const kz = (v) => Dinheiro.opcional(v)?.kwanzas ?? null;

/** Número da nota de cobrança: «NC 7/2026». */
export const numeroTexto = ({ numero, ano }) => `NC ${numero}/${ano}`;

// ---------------------------------------------------------------- Definições

/** Preço por aluno da plataforma e se o pedido assinado do director é obrigatório na redefinição. */
export async function definicoes(bd) {
  const { rows: [d] } = await bd.query(`
    SELECT d.preco_aluno, d.pedido_assinado_obrigatorio, d.actualizado_em, u.nome AS actualizado_por
    FROM plataforma_definicoes d LEFT JOIN utilizadores u ON u.id = d.actualizado_por`);
  return {
    precoAluno: kz(d?.preco_aluno ?? 0),
    pedidoAssinadoObrigatorio: Boolean(d?.pedido_assinado_obrigatorio),
    actualizadoEm: d?.actualizado_em ?? null,
    actualizadoPor: d?.actualizado_por ?? null,
  };
}

/** Muda o preço por aluno da plataforma e/ou a obrigatoriedade do pedido assinado. */
export async function actualizarDefinicoes(bd, u, { precoAluno, pedidoAssinadoObrigatorio }) {
  return bd.transaccao(async (c) => {
    const antes = await definicoes(c);
    await c.query(`
      UPDATE plataforma_definicoes SET
        preco_aluno = coalesce($1, preco_aluno),
        pedido_assinado_obrigatorio = coalesce($2, pedido_assinado_obrigatorio),
        actualizado_por = $3, actualizado_em = now()`,
    [precoAluno ?? null, pedidoAssinadoObrigatorio ?? null, u.id]);
    const depois = await definicoes(c);
    await registar(c, u, {
      entidade: 'plataforma', accao: 'actualizar_definicoes',
      antes: { precoAluno: antes.precoAluno, pedidoAssinadoObrigatorio: antes.pedidoAssinadoObrigatorio },
      depois: { precoAluno: depois.precoAluno, pedidoAssinadoObrigatorio: depois.pedidoAssinadoObrigatorio },
    });
    // As escolas que pagam o preço da plataforma vêem a mudança na sua auditoria (a do administrador mostra
    // só o registo acima: estas cópias ficam de fora dela)
    if (antes.precoAluno !== depois.precoAluno) {
      const { rows: escolas } = await c.query(
        'SELECT e.id FROM escolas e WHERE NOT EXISTS (SELECT 1 FROM cobranca_escolas ce WHERE ce.escola_id = e.id)');
      for (const e of escolas) {
        await registar(c, { id: u.id, escolaId: e.id }, {
          entidade: 'escola', entidadeId: e.id, accao: ACCAO_COPIA_PRECO,
          antes: { precoAluno: antes.precoAluno }, depois: { precoAluno: depois.precoAluno },
        });
      }
    }
    return depois;
  });
}

// ---------------------------------------------------------------- Escolas

// Alunos com matrícula activa no ano lectivo activo da escola
const SQL_MATRICULADOS = `
  (SELECT count(*)::int FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
    WHERE m.escola_id = e.id AND al.escola_id = e.id AND al.activo AND m.estado = 'activa')`;

/**
 * Para cada escola: alunos matriculados no ano lectivo activo, o preço por aluno (o próprio ou o da
 * plataforma), o valor a cobrar hoje, a última nota de cobrança e o que está por pagar.
 */
export async function resumoEscolas(bd) {
  const geral = await definicoes(bd);
  const { rows } = await bd.query(`
    SELECT e.id, e.nome, e.codigo, e.estado,
           (SELECT designacao FROM anos_lectivos al WHERE al.escola_id = e.id AND al.activo LIMIT 1) AS ano_lectivo,
           ${SQL_MATRICULADOS} AS alunos_matriculados,
           ce.preco_aluno AS preco_proprio,
           (SELECT coalesce(sum(n.total), 0) FROM notas_cobranca n WHERE n.escola_id = e.id AND n.estado = 'por_pagar') AS por_pagar,
           (SELECT count(*)::int FROM notas_cobranca n WHERE n.escola_id = e.id AND n.estado = 'por_pagar') AS notas_por_pagar,
           (SELECT row_to_json(x) FROM (
              SELECT n.id, n.numero, n.ano, n.estado, n.total, n.emitida_em FROM notas_cobranca n
              WHERE n.escola_id = e.id ORDER BY n.emitida_em DESC LIMIT 1) x) AS ultima_nota
    FROM escolas e LEFT JOIN cobranca_escolas ce ON ce.escola_id = e.id
    ORDER BY e.nome`);
  const escolas = rows.map((r) => {
    const precoAluno = r.preco_proprio === null ? geral.precoAluno : kz(r.preco_proprio);
    const ultima = r.ultima_nota && (typeof r.ultima_nota === 'string' ? JSON.parse(r.ultima_nota) : r.ultima_nota);
    return {
      id: r.id, nome: r.nome, codigo: r.codigo, estado: r.estado, anoLectivo: r.ano_lectivo ?? null,
      alunosMatriculados: r.alunos_matriculados,
      precoProprio: kz(r.preco_proprio), precoAluno,
      valor: Dinheiro.kwanzas(precoAluno).vezes(r.alunos_matriculados).kwanzas,
      porPagar: kz(r.por_pagar), notasPorPagar: r.notas_por_pagar,
      ultimaNota: ultima ? { id: ultima.id, numeroTexto: numeroTexto(ultima), estado: ultima.estado, total: kz(ultima.total), emitidaEm: ultima.emitida_em } : null,
    };
  });
  const total = (campo) => Dinheiro.somarKwanzas(escolas.map((e) => e[campo])).kwanzas;
  return {
    precoPlataforma: geral.precoAluno,
    escolas,
    totais: { alunosMatriculados: escolas.reduce((s, e) => s + e.alunosMatriculados, 0), valor: total('valor'), porPagar: total('porPagar') },
  };
}

/** Preço por aluno próprio da escola; null volta a usar o preço da plataforma. */
export async function definirPrecoEscola(bd, u, escolaId, { precoAluno }) {
  return bd.transaccao(async (c) => {
    if (!(await c.query('SELECT 1 FROM escolas WHERE id = $1', [escolaId])).rows[0]) throw naoEncontrado('Escola');
    const antes = (await c.query('SELECT preco_aluno FROM cobranca_escolas WHERE escola_id = $1', [escolaId])).rows[0];
    if (precoAluno === null) {
      await c.query('DELETE FROM cobranca_escolas WHERE escola_id = $1', [escolaId]);
    } else {
      await c.query(`
        INSERT INTO cobranca_escolas (escola_id, preco_aluno, actualizado_por) VALUES ($1, $2, $3)
        ON CONFLICT (escola_id) DO UPDATE SET preco_aluno = EXCLUDED.preco_aluno, actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()`,
      [escolaId, precoAluno, u.id]);
    }
    // Na auditoria da escola; a do administrador mostra tudo o que ele faz, em todas as escolas
    await registar(c, { id: u.id, escolaId }, {
      entidade: 'escola', entidadeId: escolaId, accao: 'definir_preco_aluno',
      antes: { precoAluno: kz(antes?.preco_aluno ?? null) }, depois: { precoAluno },
    });
    return { escolaId, precoProprio: precoAluno };
  });
}

// ---------------------------------------------------------------- Notas de cobrança

const SQL_NOTA = `
  SELECT n.*, e.nome AS escola, e.codigo AS escola_codigo, ue.nome AS emitida_por_nome, up.nome AS pagamento_registado_por_nome
  FROM notas_cobranca n
  JOIN escolas e ON e.id = n.escola_id
  LEFT JOIN utilizadores ue ON ue.id = n.emitida_por
  LEFT JOIN utilizadores up ON up.id = n.pagamento_registado_por`;

const nota = (r) => ({
  id: r.id, escolaId: r.escola_id, escola: r.escola, escolaCodigo: r.escola_codigo,
  numero: r.numero, ano: r.ano, numeroTexto: numeroTexto(r),
  referencia: r.referencia, anoLectivo: r.ano_lectivo, alunos: r.alunos, precoAluno: kz(r.preco_aluno), total: kz(r.total),
  observacao: r.observacao, estado: r.estado, pagoEm: r.pago_em ? String(r.pago_em).slice(0, 10) : null,
  pagamentoRegistadoPor: r.pagamento_registado_por_nome ?? null, pagamentoRegistadoEm: r.pagamento_registado_em,
  emitidaPor: r.emitida_por_nome ?? null, emitidaEm: r.emitida_em,
});

/**
 * Gera a nota de cobrança da escola com os alunos matriculados hoje no ano lectivo activo e o preço por
 * aluno de hoje. A nota guarda estes números: mudar depois o preço ou as matrículas não a altera.
 */
export async function emitirNota(bd, u, escolaId, { referencia, observacao }) {
  return bd.transaccao(async (c) => {
    // A linha das definições fica bloqueada até ao fim: a numeração não se repete
    const { rows: [geral] } = await c.query('SELECT preco_aluno FROM plataforma_definicoes FOR UPDATE');
    const { rows: [e] } = await c.query(`
      SELECT e.id, e.nome, ce.preco_aluno AS preco_proprio,
             (SELECT designacao FROM anos_lectivos al WHERE al.escola_id = e.id AND al.activo LIMIT 1) AS ano_lectivo,
             ${SQL_MATRICULADOS} AS alunos
      FROM escolas e LEFT JOIN cobranca_escolas ce ON ce.escola_id = e.id WHERE e.id = $1`, [escolaId]);
    if (!e) throw naoEncontrado('Escola');
    const precoAluno = kz(e.preco_proprio ?? geral.preco_aluno);
    if (!(precoAluno > 0)) throw regra('Defina o preço por aluno (da plataforma ou desta escola) antes de gerar a nota de cobrança.');
    if (!e.alunos) throw regra('Esta escola não tem alunos matriculados no ano lectivo activo: não há nada a cobrar.');

    const ano = Number(hoje().slice(0, 4));
    const { rows: [{ n }] } = await c.query('SELECT coalesce(max(numero), 0) + 1 AS n FROM notas_cobranca WHERE ano = $1', [ano]);
    const { rows: [criada] } = await c.query(`
      INSERT INTO notas_cobranca (escola_id, ano, numero, referencia, ano_lectivo, alunos, preco_aluno, total, observacao, emitida_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, round($6::int * $7::numeric, 2), $8, $9) RETURNING id`,
    [escolaId, ano, Number(n), referencia, e.ano_lectivo ?? null, e.alunos, precoAluno, observacao || null, u.id]);
    const r = await obterNota(c, criada.id);
    await registar(c, { id: u.id, escolaId }, {
      entidade: 'nota_cobranca', entidadeId: r.id, accao: 'emitir_nota_cobranca',
      depois: { escola: e.nome, numero: r.numeroTexto, referencia: r.referencia, anoLectivo: r.anoLectivo, alunos: r.alunos, precoAluno: r.precoAluno, total: r.total },
    });
    return r;
  });
}

export async function obterNota(bd, id) {
  const { rows: [r] } = await bd.query(`${SQL_NOTA} WHERE n.id = $1`, [id]);
  if (!r) throw naoEncontrado('Nota de cobrança');
  return nota(r);
}

/** Notas de cobrança (as mais recentes primeiro), com os totais por pagar e pagos. */
export async function listarNotas(bd, { escola, estado } = {}) {
  const p = [];
  const filtros = [];
  if (escola) { p.push(escola); filtros.push(`n.escola_id = $${p.length}`); }
  if (estado) { p.push(estado); filtros.push(`n.estado = $${p.length}`); }
  const { rows } = await bd.query(`${SQL_NOTA} ${filtros.length ? `WHERE ${filtros.join(' AND ')}` : ''}
    ORDER BY n.emitida_em DESC, n.numero DESC LIMIT 500`, p);
  const notas = rows.map(nota);
  const soma = (est) => Dinheiro.somarKwanzas(notas.filter((x) => x.estado === est).map((x) => x.total)).kwanzas;
  return { notas, totais: { porPagar: soma('por_pagar'), pago: soma('paga') } };
}

/**
 * Regista a nota como paga (com a data do pagamento, hoje por omissão) ou volta a pô-la por pagar
 * (por exemplo, se foi marcada por engano). Fica na auditoria da plataforma.
 */
export async function registarPagamento(bd, u, id, { paga, data }) {
  return bd.transaccao(async (c) => {
    const { rows: [antes] } = await c.query('SELECT id, escola_id, estado, pago_em FROM notas_cobranca WHERE id = $1 FOR UPDATE', [id]);
    if (!antes) throw naoEncontrado('Nota de cobrança');
    const dia = data ?? hoje();
    // Um dia de folga: o navegador (em Angola, UTC+1) já pode estar no dia seguinte ao do servidor (UTC)
    const limite = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    if (paga && dia > limite) throw regra('A data do pagamento não pode ser depois de hoje.');
    await c.query(`
      UPDATE notas_cobranca SET estado = $2, pago_em = $3, pagamento_registado_por = $4, pagamento_registado_em = now()
      WHERE id = $1`, [id, paga ? 'paga' : 'por_pagar', paga ? dia : null, u.id]);
    const r = await obterNota(c, id);
    await registar(c, { id: u.id, escolaId: antes.escola_id }, {
      entidade: 'nota_cobranca', entidadeId: id, accao: paga ? 'nota_cobranca_paga' : 'nota_cobranca_por_pagar',
      antes: { estado: antes.estado, pagoEm: antes.pago_em ? String(antes.pago_em).slice(0, 10) : null },
      depois: { estado: r.estado, pagoEm: r.pagoEm, numero: r.numeroTexto, total: r.total },
    });
    return r;
  });
}

/** A nota de cobrança em PDF, dirigida à escola. */
export async function notaPdf(bd, id) {
  const n = await obterNota(bd, id);
  const escola = await dadosEscola(bd, n.escolaId);
  return { nome: `nota-cobranca-${n.numero}-${n.ano}.pdf`, buffer: await pdf.notaCobranca({ ...n, escola, hoje: hoje() }) };
}

// ---------------------------------------------------------------- Auditoria do administrador

/**
 * Tudo o que os administradores da plataforma fizeram, em todas as escolas e na própria plataforma (o mais
 * recente primeiro). O que fizeram numa escola (palavra-passe e mudança do director, preço por aluno, notas
 * de cobrança, pago ou não pago) também está na auditoria dessa escola, para o director ver.
 */
export function auditoriaPlataforma(bd, { escola, entidade, de, ate, pagina, limite }) {
  const p = [ACCAO_COPIA_PRECO];
  const filtros = [`u.perfil = 'admin_plataforma'`, 'a.accao <> $1'];
  if (escola) { p.push(escola); filtros.push(`a.escola_id = $${p.length}`); }
  if (entidade) { p.push(entidade); filtros.push(`a.entidade = $${p.length}`); }
  if (de) { p.push(de); filtros.push(`a.criado_em >= $${p.length}::date`); }
  if (ate) { p.push(ate); filtros.push(`a.criado_em < $${p.length}::date + 1`); }
  return paginar(bd, `
    SELECT a.id::text, a.criado_em AS data, u.nome AS utilizador, e.nome AS escola,
           a.entidade, a.entidade_id, a.accao, a.antes, a.depois, a.justificacao
    FROM auditoria a JOIN utilizadores u ON u.id = a.utilizador_id LEFT JOIN escolas e ON e.id = a.escola_id
    WHERE ${filtros.join(' AND ')}
    ORDER BY a.criado_em DESC, a.id DESC`, p, { pagina, limite });
}
