import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, alunoPorNome, CAL, mesLectivo } from './contexto.js';
import { trimestreCorrente } from '../../src/aplicacao/acompanhamento/index.js';
import { mesAnterior, nomeMes, resumirDescricoes } from '../../src/dominio/financas/index.js';

// Ferramentas da direcção: acompanhamento pedagógico da escola (lançamento, aproveitamento e risco),
// devedores com contacto, relatório financeiro do mês e pedidos de documentos à secretaria.
// 7.ª A (Escola A): MT iguais nos 3 trimestres — MAT: Graça 14, Hélder 12, Isabel 12, Joaquim 9, Luzia 12.
let ctx, t7, graca, joaquim;
const lerPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const hoje = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
  [graca, joaquim] = await Promise.all(['Graça Lukeny', 'Joaquim Muteka'].map((n) => alunoPorNome(ctx, n)));
});

describe('Acompanhamento pedagógico da escola', () => {
  it('o trimestre em curso pela data; fora das datas, o último aberto', () => {
    const ts = [
      { numero: 1, inicio: '2026-09-01', fim: '2026-12-18', aberto: true },
      { numero: 2, inicio: '2027-01-04', fim: '2027-04-02', aberto: false },
      { numero: 3, inicio: '2027-04-12', fim: '2027-07-16', aberto: false },
    ];
    expect(trimestreCorrente(ts, '2027-02-10')).toBe(2);
    expect(trimestreCorrente(ts, '2026-12-28')).toBe(1);
    expect(trimestreCorrente(ts, '2027-08-01')).toBe(1);
  });

  it('só a direcção pedagógica', async () => {
    for (const e of [A.director, A.subPedagogico]) expect((await ctx.como(e).get('/acompanhamento')).status).toBe(200);
    for (const e of [A.subAdministrativo, A.secretaria, A.adao]) expect((await ctx.como(e).get('/acompanhamento')).status).toBe(403);
  });

  it('lançamento de cada turma e disciplina, com o professor, o telefone e o prazo', async () => {
    const r = await ctx.como(A.subPedagogico).get('/acompanhamento?trimestre=1');
    expect(r.body.trimestre).toBe(1);
    const l = r.body.lancamento;
    expect(l).toMatchObject({ prazo: CAL.trimestres[0][1], aberto: true, turmasPublicadas: 0 });
    const mat7 = l.linhas.find((x) => x.turma.id === t7 && x.disciplina.sigla === 'MAT');
    expect(mat7).toMatchObject({ alunos: 5, comMedia: 5, emFalta: 0, publicado: false,
      professor: { nome: expect.stringMatching(/Adão/), telefoneNormalizado: '244923100102' } });
    // A Iniciação (avaliação descritiva) não entra no lançamento de notas
    expect(l.linhas.some((x) => x.turma.designacao.startsWith('Iniciação'))).toBe(false);
    // Quem falta lançar conta
    await ctx.bd.query(`UPDATE notas SET mac = NULL WHERE matricula_id = $1 AND trimestre = 1
                        AND disciplina_id = (SELECT id FROM disciplinas WHERE sigla = 'MAT' AND escola_id = (SELECT escola_id FROM turmas WHERE id = $2))`,
    [graca.matricula, t7]);
    const r2 = await ctx.como(A.subPedagogico).get('/acompanhamento?trimestre=1');
    expect(r2.body.lancamento.linhas.find((x) => x.turma.id === t7 && x.disciplina.sigla === 'MAT')).toMatchObject({ comMedia: 4, emFalta: 1 });
    expect(r2.body.lancamento.disciplinasEmAtraso).toBeGreaterThanOrEqual(1);
    await ctx.bd.query(`UPDATE notas SET mac = 14 WHERE matricula_id = $1 AND trimestre = 1 AND mac IS NULL`, [graca.matricula]);
  });

  it('aproveitamento por classe e disciplina, e as disciplinas mais fracas', async () => {
    const r = await ctx.como(A.director).get('/acompanhamento?trimestre=2');
    const a = r.body.aproveitamento;
    const setima = a.classes.find((k) => k.codigo === '7');
    expect(setima).toMatchObject({ designacao: '7.ª classe', turmas: 1 });
    expect(setima.disciplinas.find((d) => d.sigla === 'MAT')).toMatchObject({ avaliados: 5, positivas: 4, percentagem: 80, media: 11.8 });
    expect(a.escola.avaliados).toBeGreaterThan(0);
    expect(a.maisFracas.length).toBeGreaterThan(0);
    expect(a.maisFracas[0].percentagem).toBeLessThanOrEqual(a.maisFracas.at(-1).percentagem);
  });

  it('os alunos em risco de todas as turmas são os mesmos do painel de cada director de turma', async () => {
    const r = await ctx.como(A.subPedagogico).get('/acompanhamento?trimestre=1');
    const daEscola = r.body.emRisco.filter((x) => x.turma.id === t7).map((x) => x.aluno.nome).sort();
    const doDT = (await ctx.como(A.adao).get(`/turmas/${t7}/direccao?trimestre=1`)).body.emRisco.map((x) => x.aluno.nome).sort();
    expect(daEscola).toEqual(doDT);
    expect(daEscola).toContain('Joaquim Muteka');
    expect(r.body.emRisco.find((x) => x.aluno.id === joaquim.id).motivos.join(' ')).toMatch(/disciplina-chave/);
  });

  it('cada escola só vê as suas turmas; relatório de aproveitamento em PDF', async () => {
    const b = await ctx.como(B.director).get('/acompanhamento');
    expect(b.body.lancamento.linhas.some((x) => x.turma.id === t7)).toBe(false);
    const p = await lerPdf(ctx.como(A.subPedagogico).get('/acompanhamento/aproveitamento/pdf?trimestre=1'));
    expect(p.status).toBe(200);
    expect(p.headers['content-type']).toBe('application/pdf');
    expect(p.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('Finanças: devedores e relatório do mês', () => {
  let propina, classe7;
  beforeAll(async () => {
    classe7 = (await ctx.um('SELECT classe_id FROM turmas WHERE id = $1', [t7])).classe_id;
    propina = (await ctx.como(A.subAdministrativo).post('/financas/rubricas').send({
      nome: 'Propina 7.ª classe', tipo: 'propina', valor: 5000, classe: classe7, meses: [CAL.mes(0).numero, CAL.mes(1).numero], diaVencimento: 10,
    })).body;
    await ctx.como(A.subAdministrativo).post(`/financas/rubricas/${propina.id}/gerar`);
    const cobrancas = (await ctx.como(A.secretaria).get(`/alunos/${graca.id}/financas`)).body.cobrancas;
    const [set, out] = [0, 1].map((k) => cobrancas.find((c) => c.descricao.endsWith(mesLectivo(k))));
    // O 1.º mês pago hoje em numerário; o 2.º pago no mês anterior por transferência
    const anterior = `${mesAnterior(hoje.slice(0, 7))}-05`;
    await ctx.como(A.secretaria).post(`/alunos/${graca.id}/pagamentos`).send({ cobrancas: [set.id], metodo: 'numerario', dataPagamento: hoje });
    await ctx.como(A.secretaria).post(`/alunos/${graca.id}/pagamentos`).send({ cobrancas: [out.id], metodo: 'transferencia', dataPagamento: anterior });
  });

  it('a lista de devedores traz o encarregado com o telefone, e sai em PDF', async () => {
    const r = await ctx.como(A.subAdministrativo).get(`/financas/dividas?turma=${t7}`);
    expect(r.status).toBe(200);
    const j = r.body.find((x) => x.nome === 'Joaquim Muteka');
    expect(j).toMatchObject({ cobrancas: 2, total: 10000, descricoes: resumirDescricoes([0, 1].map((k) => `Propina 7.ª classe – ${mesLectivo(k)}`)) });
    expect(j.encarregado).toMatchObject({ nome: expect.any(String), telefone: expect.any(String), telefoneNormalizado: expect.stringMatching(/^2449\d{8}$/) });
    expect(r.body.some((x) => x.nome === 'Graça Lukeny')).toBe(false);
    const p = await lerPdf(ctx.como(A.secretaria).get(`/financas/dividas/pdf?turma=${t7}`));
    expect(p.status).toBe(200);
    expect(p.body.subarray(0, 5).toString()).toBe('%PDF-');
    const outra = await turmaDe(ctx, 'HBO-201', '10');
    expect((await ctx.como(A.secretaria).get(`/financas/dividas/pdf?turma=${outra}`)).status).toBe(404);
  });

  it('relatório do mês: por método, por classe e por rubrica, comparado com o mês anterior', async () => {
    const r = await ctx.como(A.subAdministrativo).get('/financas/relatorio');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      mes: hoje.slice(0, 7), totalRecebido: 5000, pagamentos: 1,
      anterior: { totalRecebido: 5000, pagamentos: 1 }, variacao: 0,
      porMetodo: [expect.objectContaining({ metodo: 'numerario', total: 5000 })],
      porClasse: [{ nome: '7.ª classe', total: 5000 }],
      porRubrica: [{ nome: 'Propina 7.ª classe', total: 5000 }],
      anulados: { recibos: 0, total: 0 },
    });
    expect(r.body.alunosEmDivida).toBeGreaterThan(0);
    expect(nomeMes('2027-03')).toBe('Março de 2027');
    expect(resumirDescricoes(['Propina 7.ª classe – Dezembro 2026', 'Propina 7.ª classe – Janeiro 2027', 'Declaração']))
      .toBe('Propina 7.ª classe: Dez 2026, Jan 2027; Declaração');
    expect(mesAnterior('2027-01')).toBe('2026-12');
    const p = await lerPdf(ctx.como(A.director).get('/financas/relatorio/pdf?mes=2026-09'));
    expect(p.status).toBe(200);
    expect(p.headers['content-disposition']).toMatch(/relatorio-financeiro-2026-09\.pdf/);
    expect((await ctx.como(A.subPedagogico).get('/financas/relatorio')).status).toBe(403);
  });
});

describe('Pedidos de documentos', () => {
  let pedido;
  it('a secretaria regista um pedido; aparece na fila e no Início', async () => {
    const r = await ctx.como(A.secretaria).post('/pedidos-documentos').send({
      aluno: graca.id, tipo: 'declaracao_notas', descricao: 'Para a bolsa de estudo', requerente: 'Mãe da aluna', telefone: '923 456 789', prazo: '2026-12-20',
    });
    expect(r.status).toBe(201);
    pedido = r.body;
    expect(pedido).toMatchObject({ estado: 'pendente', tipoNome: 'Declaração com notas', prazo: '2026-12-20', aluno: { nome: 'Graça Lukeny' }, turma: '7.ª A' });
    const lista = await ctx.como(A.subAdministrativo).get('/pedidos-documentos');
    expect(lista.body.pedidos.map((x) => x.id)).toContain(pedido.id);
    expect(lista.body.contagem).toMatchObject({ pendente: 1, pronto: 0 });
    const inicio = await ctx.como(A.subAdministrativo).get('/inicio/escola');
    expect(inicio.body.pendencias.pedidosDocumentos).toEqual({ pendentes: 1, prontos: 0 });
  });

  it('pendente → pronto → entregue; não volta atrás depois de entregue', async () => {
    const pronto = await ctx.como(A.secretaria).patch(`/pedidos-documentos/${pedido.id}`).send({ estado: 'pronto' });
    expect(pronto.body).toMatchObject({ estado: 'pronto', prontoEm: expect.any(String) });
    expect((await ctx.como(A.secretaria).patch(`/pedidos-documentos/${pedido.id}`).send({ estado: 'cancelado' })).status).toBe(422);
    const entregue = await ctx.como(A.secretaria).patch(`/pedidos-documentos/${pedido.id}`).send({ estado: 'entregue' });
    expect(entregue.body).toMatchObject({ estado: 'entregue', entregueEm: expect.any(String) });
    expect((await ctx.como(A.secretaria).patch(`/pedidos-documentos/${pedido.id}`).send({ estado: 'pendente' })).status).toBe(422);
    expect((await ctx.como(A.secretaria).get('/pedidos-documentos')).body.pedidos.map((x) => x.id)).not.toContain(pedido.id);
    expect((await ctx.como(A.secretaria).get('/pedidos-documentos?estado=entregue')).body.pedidos.map((x) => x.id)).toContain(pedido.id);
    const audit = await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE entidade = 'pedido_documento' AND entidade_id = $1`, [pedido.id]);
    expect(audit.n).toBe(3);
  });

  it('«outro» precisa de descrição; aluno de outra escola 404; o professor e a outra escola não vêem', async () => {
    expect((await ctx.como(A.secretaria).post('/pedidos-documentos').send({ aluno: graca.id, tipo: 'outro' })).status).toBe(422);
    const deB = (await ctx.um(`SELECT a.id FROM alunos a JOIN escolas e ON e.id = a.escola_id WHERE e.codigo = 'HBO-201' LIMIT 1`)).id;
    expect((await ctx.como(A.secretaria).post('/pedidos-documentos').send({ aluno: deB, tipo: 'certificado' })).status).toBe(404);
    expect((await ctx.como(A.adao).get('/pedidos-documentos')).status).toBe(403);
    expect((await ctx.como(B.secretaria).get('/pedidos-documentos?estado=todos')).body.pedidos).toHaveLength(0);
    expect((await ctx.como(B.secretaria).patch(`/pedidos-documentos/${pedido.id}`).send({ estado: 'pronto' })).status).toBe(404);
  });
});
