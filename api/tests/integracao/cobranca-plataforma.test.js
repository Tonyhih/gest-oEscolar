import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, comAcessoRestrito, A, ADMIN } from './contexto.js';

// Página «Cobrança e palavras-passe» do administrador da plataforma: preço por aluno, notas de cobrança,
// pago ou não pago, e a obrigatoriedade do pedido assinado na redefinição da palavra-passe do director
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;
const matriculados = async (ctx, id) => Number((await ctx.um(`
  SELECT count(*) AS n FROM matriculas m JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
  WHERE m.escola_id = $1 AND al.activo AND m.estado = 'activa'`, [id])).n);
const binario = (req) => req.buffer(true).parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const PDF_PEDIDO = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

describe('Preço por aluno e alunos matriculados', () => {
  let ctx;
  let lda;
  beforeAll(async () => {
    ctx = await criarContexto();
    lda = await escolaId(ctx, 'LDA-101');
  });

  it('começa sem preço e conta os alunos matriculados no ano lectivo activo de cada escola', async () => {
    const r = await ctx.como(ADMIN).get('/plataforma/cobranca');
    expect(r.status).toBe(200);
    expect(r.body.precoPlataforma).toBe(0);
    const e = r.body.escolas.find((x) => x.id === lda);
    expect(e.alunosMatriculados).toBe(await matriculados(ctx, lda));
    expect(e.alunosMatriculados).toBeGreaterThan(0);
    expect(e).toMatchObject({ precoProprio: null, precoAluno: 0, valor: 0, porPagar: 0, ultimaNota: null });
    expect(e.anoLectivo).toMatch(/^\d{4}\/\d{4}$/);
  });

  it('o preço da plataforma aplica-se às escolas sem preço próprio; o próprio sobrepõe-se e pode ser retirado', async () => {
    expect((await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: 1500 })).body.precoAluno).toBe(1500);
    let e = (await ctx.como(ADMIN).get('/plataforma/cobranca')).body.escolas.find((x) => x.id === lda);
    expect(e).toMatchObject({ precoProprio: null, precoAluno: 1500, valor: e.alunosMatriculados * 1500 });

    expect((await ctx.como(ADMIN).put(`/plataforma/escolas/${lda}/preco-aluno`).send({ precoAluno: 1250.5 })).status).toBe(200);
    e = (await ctx.como(ADMIN).get('/plataforma/cobranca')).body.escolas.find((x) => x.id === lda);
    expect(e).toMatchObject({ precoProprio: 1250.5, precoAluno: 1250.5 });

    expect((await ctx.como(ADMIN).put(`/plataforma/escolas/${lda}/preco-aluno`).send({ precoAluno: null })).status).toBe(200);
    e = (await ctx.como(ADMIN).get('/plataforma/cobranca')).body.escolas.find((x) => x.id === lda);
    expect(e).toMatchObject({ precoProprio: null, precoAluno: 1500 });
  });

  it('recusa preços inválidos e campos a mais', async () => {
    expect((await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: -1 })).status).toBe(400);
    expect((await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: 10.555 })).status).toBe(400);
    expect((await ctx.como(ADMIN).patch('/plataforma/definicoes').send({})).status).toBe(400);
    expect((await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: 10, pedidoAssinadoObrigatorio: true })).status).toBe(400);
    expect((await ctx.como(ADMIN).put(`/plataforma/escolas/${lda}/preco-aluno`).send({ precoAluno: 100, escola: 'x' })).status).toBe(400);
    expect((await ctx.como(ADMIN).put('/plataforma/escolas/00000000-0000-4000-8000-000000000000/preco-aluno').send({ precoAluno: 100 })).status).toBe(404);
  });

  it('só o administrador da plataforma vê e muda a cobrança', async () => {
    expect((await ctx.como(A.director).get('/plataforma/cobranca')).status).toBe(403);
    expect((await ctx.como(A.director).get('/plataforma/definicoes')).status).toBe(403);
    expect((await ctx.como(A.director).patch('/plataforma/definicoes').send({ precoAluno: 1 })).status).toBe(403);
    expect((await ctx.como(A.director).put(`/plataforma/escolas/${lda}/preco-aluno`).send({ precoAluno: 1 })).status).toBe(403);
    expect((await ctx.como(A.director).post(`/plataforma/escolas/${lda}/notas-cobranca`).send({ referencia: 'Teste' })).status).toBe(403);
    expect((await ctx.como(A.director).get('/plataforma/notas-cobranca')).status).toBe(403);
  });
});

describe('Notas de cobrança', () => {
  let ctx;
  let lda;
  let hbo;
  let n1;
  beforeAll(async () => {
    ctx = await criarContexto();
    lda = await escolaId(ctx, 'LDA-101');
    hbo = await escolaId(ctx, 'HBO-201');
  });

  it('sem preço por aluno não gera a nota', async () => {
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/notas-cobranca`).send({ referencia: 'Ano lectivo' });
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/preço por aluno/);
  });

  it('gera a nota com os alunos e o preço do dia, numerada por ano', async () => {
    await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: 1000 });
    const alunos = await matriculados(ctx, lda);
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/notas-cobranca`)
      .send({ referencia: 'Dezembro de 2026', observacao: 'Pagamento por transferência.' });
    expect(r.status).toBe(201);
    n1 = r.body;
    const ano = new Date().getUTCFullYear();
    expect(n1).toMatchObject({
      escolaId: lda, numero: 1, ano, numeroTexto: `NC 1/${ano}`, referencia: 'Dezembro de 2026',
      alunos, precoAluno: 1000, total: alunos * 1000, estado: 'por_pagar', pagoEm: null,
      observacao: 'Pagamento por transferência.', emitidaPor: expect.any(String),
    });
    const n2 = await ctx.como(ADMIN).post(`/plataforma/escolas/${hbo}/notas-cobranca`).send({ referencia: 'Dezembro de 2026' });
    expect(n2.status).toBe(201);
    expect(n2.body.numero).toBe(2);
  });

  it('mudar o preço depois não altera a nota já gerada', async () => {
    await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: 2000 });
    const { body } = await ctx.como(ADMIN).get('/plataforma/notas-cobranca').query({ escola: lda });
    expect(body.notas).toHaveLength(1);
    expect(body.notas[0]).toMatchObject({ id: n1.id, precoAluno: 1000, total: n1.total });
  });

  it('a nota aparece no resumo da escola como por pagar', async () => {
    const { body } = await ctx.como(ADMIN).get('/plataforma/cobranca');
    const e = body.escolas.find((x) => x.id === lda);
    expect(e.porPagar).toBe(n1.total);
    expect(e.notasPorPagar).toBe(1);
    expect(e.ultimaNota).toMatchObject({ id: n1.id, numeroTexto: n1.numeroTexto, estado: 'por_pagar' });
  });

  it('descarrega a nota em PDF', async () => {
    const r = await binario(ctx.como(ADMIN).get(`/plataforma/notas-cobranca/${n1.id}/pdf`));
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/application\/pdf/);
    expect(r.body.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('regista como paga e volta a pôr por pagar, com auditoria', async () => {
    const paga = await ctx.como(ADMIN).patch(`/plataforma/notas-cobranca/${n1.id}/pagamento`).send({ paga: true, data: '2026-01-15' });
    expect(paga.status).toBe(200);
    expect(paga.body).toMatchObject({ estado: 'paga', pagoEm: '2026-01-15', pagamentoRegistadoPor: expect.any(String) });

    let lista = (await ctx.como(ADMIN).get('/plataforma/notas-cobranca').query({ estado: 'paga' })).body;
    expect(lista.notas.map((x) => x.id)).toEqual([n1.id]);
    expect(lista.totais.pago).toBe(n1.total);
    const pdf = await binario(ctx.como(ADMIN).get(`/plataforma/notas-cobranca/${n1.id}/pdf`));
    expect(pdf.status).toBe(200);

    const porPagar = await ctx.como(ADMIN).patch(`/plataforma/notas-cobranca/${n1.id}/pagamento`).send({ paga: false });
    expect(porPagar.body).toMatchObject({ estado: 'por_pagar', pagoEm: null });
    lista = (await ctx.como(ADMIN).get('/plataforma/notas-cobranca').query({ estado: 'por_pagar' })).body;
    expect(lista.notas.map((x) => x.id)).toContain(n1.id);

    const acoes = (await ctx.todos(`SELECT accao FROM auditoria WHERE entidade_id = $1 ORDER BY id`, [n1.id])).map((x) => x.accao);
    expect(acoes).toEqual(['emitir_nota_cobranca', 'nota_cobranca_paga', 'nota_cobranca_por_pagar']);
  });

  it('a data do pagamento não pode ser depois de hoje', async () => {
    const r = await ctx.como(ADMIN).patch(`/plataforma/notas-cobranca/${n1.id}/pagamento`).send({ paga: true, data: '2999-01-01' });
    expect(r.status).toBe(422);
  });

  it('escola sem alunos matriculados não tem nota', async () => {
    await ctx.um('UPDATE anos_lectivos SET activo = false WHERE escola_id = $1', [hbo]);
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${hbo}/notas-cobranca`).send({ referencia: 'Janeiro de 2027' });
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/alunos matriculados/);
  });

  it('nota inexistente e referência vazia', async () => {
    expect((await ctx.como(ADMIN).patch('/plataforma/notas-cobranca/00000000-0000-4000-8000-000000000000/pagamento').send({ paga: true })).status).toBe(404);
    expect((await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/notas-cobranca`).send({ referencia: '' })).status).toBe(400);
  });

  it('a escola não vê as notas de cobrança nem as definições da plataforma (RLS)', async () => {
    const { ContextoEscola } = await import('../../src/infra/contexto-escola.js');
    const { comContexto } = await import('../../src/infra/ligacao.js');
    const contar = (sql) => comContexto(ctx.bdApp, ContextoEscola.daEscola(hbo), async (l) => Number((await l.query(sql)).rows[0].n));
    expect(await contar('SELECT count(*) AS n FROM notas_cobranca WHERE escola_id <> (SELECT escola_do_pedido())')).toBe(0);
    expect(await contar('SELECT count(*) AS n FROM plataforma_definicoes')).toBe(0);
  });
});

describe('Pedido assinado obrigatório na redefinição da palavra-passe do director', () => {
  let ctx;
  let lda;
  beforeAll(async () => {
    ctx = await comAcessoRestrito(await criarContexto());
    lda = await escolaId(ctx, 'LDA-101');
  });

  it('por omissão é opcional; quando o administrador o torna obrigatório (no acesso restrito), sem anexo é recusado', async () => {
    expect((await ctx.como(ADMIN).get('/plataforma/definicoes')).body.pedidoAssinadoObrigatorio).toBe(false);
    // Já não se muda nas definições da cobrança
    expect((await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ pedidoAssinadoObrigatorio: true })).status).toBe(400);
    const d = await ctx.como(ADMIN).patch('/plataforma/acesso-restrito/pedido-obrigatorio').send({ pedidoAssinadoObrigatorio: true });
    expect(d.status).toBe(200);
    expect((await ctx.como(ADMIN).get('/plataforma/definicoes')).body.pedidoAssinadoObrigatorio).toBe(true);

    const sem = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({});
    expect(sem.status).toBe(422);
    expect(sem.body.mensagem).toMatch(/obrigatório/);

    const com = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`)
      .send({ pedido: { ficheiro: `data:application/pdf;base64,${PDF_PEDIDO.toString('base64')}`, nome: 'pedido.pdf' } });
    expect(com.status).toBe(200);
    expect(com.body.pedido).not.toBeNull();
  });

  it('volta a opcional', async () => {
    await ctx.como(ADMIN).patch('/plataforma/acesso-restrito/pedido-obrigatorio').send({ pedidoAssinadoObrigatorio: false });
    expect((await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({})).status).toBe(200);
    const aud = await ctx.todos(`SELECT accao FROM auditoria WHERE accao = 'actualizar_definicoes'`);
    expect(aud.length).toBe(2);
  });
});

describe('Auditoria do administrador e do director da escola', () => {
  let ctx;
  let lda;
  let nota;
  beforeAll(async () => {
    ctx = await comAcessoRestrito(await criarContexto());
    lda = await escolaId(ctx, 'LDA-101');
    await ctx.como(ADMIN).patch('/plataforma/definicoes').send({ precoAluno: 900 });
    await ctx.como(ADMIN).put(`/plataforma/escolas/${lda}/preco-aluno`).send({ precoAluno: 1100 });
    nota = (await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/notas-cobranca`).send({ referencia: 'Dezembro de 2026' })).body;
    await ctx.como(ADMIN).patch(`/plataforma/notas-cobranca/${nota.id}/pagamento`).send({ paga: true });
    await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({});
  });

  it('o administrador vê na sua auditoria tudo o que fez, com a escola', async () => {
    const r = await ctx.como(ADMIN).get('/plataforma/auditoria').query({ limite: 100 });
    expect(r.status).toBe(200);
    const accoes = r.body.dados.map((a) => a.accao);
    for (const a of ['actualizar_definicoes', 'definir_preco_aluno', 'emitir_nota_cobranca', 'nota_cobranca_paga', 'redefinir_palavra_passe_director']) {
      expect(accoes).toContain(a);
    }
    // As cópias da mudança do preço da plataforma ficam só nas escolas
    expect(accoes).not.toContain('preco_aluno_plataforma');
    const emitida = r.body.dados.find((a) => a.accao === 'emitir_nota_cobranca');
    expect(emitida).toMatchObject({ escola: expect.any(String), entidadeId: nota.id });
    expect(emitida.depois).toMatchObject({ alunos: nota.alunos, precoAluno: 1100, total: nota.total });
    const filtrado = await ctx.como(ADMIN).get('/plataforma/auditoria').query({ escola: lda, entidade: 'nota_cobranca' });
    expect(filtrado.body.dados.map((a) => a.accao).sort()).toEqual(['emitir_nota_cobranca', 'nota_cobranca_paga']);
  });

  it('o director da escola vê o preço, a nota, o pagamento e a palavra-passe na auditoria da escola', async () => {
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({});
    const entrada = await ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(A.director), palavraPasse: r.body.palavraPasseProvisoria });
    const troca = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${entrada.body.token}`)
      .send({ actual: r.body.palavraPasseProvisoria, nova: 'DirectorNovo#2026' });
    expect(troca.status).toBe(200);
    const aud = await ctx.anonimo().get('/api/v1/auditoria').query({ limite: 100 }).set('Authorization', `Bearer ${troca.body.token}`);
    expect(aud.status).toBe(200);
    const accoes = aud.body.dados.map((a) => a.accao);
    for (const a of ['preco_aluno_plataforma', 'definir_preco_aluno', 'emitir_nota_cobranca', 'nota_cobranca_paga', 'redefinir_palavra_passe_director']) {
      expect(accoes).toContain(a);
    }
    expect(aud.body.dados.find((a) => a.accao === 'emitir_nota_cobranca').utilizador).toBe('Administração da plataforma');
    const so = await ctx.anonimo().get('/api/v1/auditoria').query({ entidade: 'nota_cobranca' }).set('Authorization', `Bearer ${troca.body.token}`);
    expect(so.status).toBe(200);
    expect(so.body.dados.map((a) => a.accao).sort()).toEqual(['emitir_nota_cobranca', 'nota_cobranca_paga']);
  });

  it('a outra escola não vê os registos desta', async () => {
    const hbo = await escolaId(ctx, 'HBO-201');
    const n = await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE escola_id = $1 AND accao IN ('emitir_nota_cobranca', 'nota_cobranca_paga')`, [hbo]);
    expect(n.n).toBe(0);
  });

  it('só o administrador da plataforma vê a auditoria da plataforma', async () => {
    expect((await ctx.como(A.secretaria).get('/plataforma/auditoria')).status).toBe(403);
  });
});
