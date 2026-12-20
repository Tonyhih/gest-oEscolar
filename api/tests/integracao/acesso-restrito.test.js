import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { criarContexto, A, ADMIN, PALAVRA_PASSE, CODIGO_ACESSO } from './contexto.js';
import { MAX_FALHAS } from '../../src/services/tentativas.js';

// «Acesso restrito»: a redefinição da palavra-passe dos directores só abre com o código de acesso da plataforma
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;
const entrarComo = async (ctx, email) => (await request(ctx.app).post('/api/v1/auth/login').send({ email, palavraPasse: PALAVRA_PASSE })).body.token;
const comToken = (ctx, token) => ({
  get: (c) => request(ctx.app).get(`/api/v1${c}`).set('Authorization', `Bearer ${token}`),
  post: (c) => request(ctx.app).post(`/api/v1${c}`).set('Authorization', `Bearer ${token}`),
});

describe('Acesso restrito', { timeout: 30000 }, () => {
  let ctx;
  let lda;
  beforeAll(async () => {
    ctx = await criarContexto();
    lda = await escolaId(ctx, 'LDA-101');
  });

  it('sem código criado, a palavra-passe dos directores está fechada', async () => {
    expect((await ctx.como(ADMIN).get('/plataforma/acesso-restrito')).body).toMatchObject({ codigoDefinido: false, aberto: false });
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({});
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('ACESSO_RESTRITO');
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${lda}/director/palavra-passe/nota`)).status).toBe(403);
    expect((await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ codigo: 'qualquer' })).status).toBe(422);
  });

  it('o código cria-se com a palavra-passe do administrador e guarda-se só como hash', async () => {
    const errada = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/codigo').send({ palavraPasse: 'Errada#2026', codigo: CODIGO_ACESSO });
    expect(errada.status).toBe(422);
    expect((await ctx.como(ADMIN).post('/plataforma/acesso-restrito/codigo').send({ palavraPasse: PALAVRA_PASSE, codigo: '123' })).status).toBe(400);
    const r = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/codigo').send({ palavraPasse: PALAVRA_PASSE, codigo: CODIGO_ACESSO });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ codigoDefinido: true, aberto: true });
    const d = await ctx.um('SELECT codigo_acesso_hash FROM plataforma_definicoes');
    expect(d.codigo_acesso_hash).not.toContain(CODIGO_ACESSO);
    expect(d.codigo_acesso_hash).toMatch(/^\$2/);
  });

  it('com o acesso aberto nesta sessão, redefine; noutra sessão continua fechado até escrever o código', async () => {
    expect((await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({})).status).toBe(200);
    const outra = comToken(ctx, await entrarComo(ctx, ADMIN));
    expect((await outra.get('/plataforma/acesso-restrito')).body).toMatchObject({ codigoDefinido: true, aberto: false });
    expect((await outra.post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({})).status).toBe(403);
    const errado = await outra.post('/plataforma/acesso-restrito/entrar').send({ codigo: 'Errado#2026' });
    expect(errado.status).toBe(422);
    expect(errado.body.codigo).toBe('CODIGO_ERRADO');
    const certo = await outra.post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO });
    expect(certo.status).toBe(200);
    expect(certo.body.aberto).toBe(true);
    expect((await outra.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(200);
    // Sair fecha o acesso nessa sessão
    expect((await outra.post('/plataforma/acesso-restrito/sair').send({})).status).toBe(200);
    expect((await outra.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
  });

  it('o acesso fecha quando o tempo acaba', async () => {
    const s = comToken(ctx, await entrarComo(ctx, ADMIN));
    await s.post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO });
    await ctx.um(`UPDATE acessos_restritos SET ate = now() - interval '1 minute'`);
    expect((await s.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
    await s.post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO });
  });

  it('mudar o código fecha os acessos abertos com o código antigo', async () => {
    const s = comToken(ctx, await entrarComo(ctx, ADMIN));
    await s.post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO });
    expect((await s.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(200);
    const novo = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/codigo').send({ palavraPasse: PALAVRA_PASSE, codigo: 'NovoCodigo#1' });
    expect(novo.status).toBe(200);
    expect((await s.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
    expect((await s.post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO })).status).toBe(422);
    expect((await s.post('/plataforma/acesso-restrito/entrar').send({ codigo: 'NovoCodigo#1' })).status).toBe(200);
  });

  it('fica na auditoria do administrador: criar, mudar, abrir e código errado', async () => {
    const accoes = (await ctx.como(ADMIN).get('/plataforma/auditoria').query({ entidade: 'acesso_restrito', limite: 100 })).body.dados.map((a) => a.accao);
    for (const a of ['criar_codigo_acesso', 'mudar_codigo_acesso', 'abrir_acesso_restrito', 'codigo_acesso_errado']) expect(accoes).toContain(a);
    // A redefinição continua na auditoria do administrador e na da escola
    const redef = await ctx.um(`SELECT escola_id FROM auditoria WHERE accao = 'redefinir_palavra_passe_director' LIMIT 1`);
    expect(redef.escola_id).toBe(lda);
    const plataforma = (await ctx.como(ADMIN).get('/plataforma/auditoria').query({ escola: lda, limite: 100 })).body.dados.map((a) => a.accao);
    expect(plataforma).toContain('redefinir_palavra_passe_director');
  });

  it('só o administrador da plataforma', async () => {
    // (a palavra-passe do director desta escola foi redefinida acima: usa-se a secretaria)
    expect((await ctx.como(A.secretaria).get('/plataforma/acesso-restrito')).status).toBe(403);
    expect((await ctx.como(A.secretaria).post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO })).status).toBe(403);
  });
});

describe('Bloqueio depois de muitos códigos errados', { timeout: 60000 }, () => {
  it('bloqueia a entrada no acesso restrito, mesmo com o código certo', async () => {
    const ctx = await criarContexto();
    await ctx.como(ADMIN).post('/plataforma/acesso-restrito/codigo').send({ palavraPasse: PALAVRA_PASSE, codigo: CODIGO_ACESSO });
    for (let i = 0; i < MAX_FALHAS; i += 1) await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ codigo: 'Errado#2026' });
    const r = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ codigo: CODIGO_ACESSO });
    expect(r.status).toBe(429);
  });
});
