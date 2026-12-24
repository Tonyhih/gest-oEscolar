import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { criarContexto, A, ADMIN, PALAVRA_PASSE } from './contexto.js';
import { MAX_FALHAS } from '../../src/dominio/autenticacao/index.js';

// «Acesso restrito»: a redefinição da palavra-passe dos directores só abre depois de o administrador confirmar
// outra vez a sua palavra-passe (a mesma com que entra na app)
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;
const entrarComo = async (ctx, email) => (await request(ctx.app).post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse: PALAVRA_PASSE, perfil: email === ADMIN ? 'plataforma' : undefined })).body.token;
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

  it('fechado, a palavra-passe dos directores é recusada pela API', async () => {
    expect((await ctx.como(ADMIN).get('/plataforma/acesso-restrito')).body).toMatchObject({ aberto: false, ate: null });
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({});
    expect(r.status).toBe(403);
    expect(r.body.codigo).toBe('ACESSO_RESTRITO');
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${lda}/director/palavra-passe/nota`)).status).toBe(403);
    expect((await ctx.como(ADMIN).patch('/plataforma/acesso-restrito/pedido-obrigatorio').send({ pedidoAssinadoObrigatorio: true })).status).toBe(403);
  });

  it('com a palavra-passe errada não abre; com a certa abre nesta sessão', async () => {
    const errada = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: 'Errada#2026' });
    expect(errada.status).toBe(422);
    expect(errada.body.codigo).toBe('PALAVRA_PASSE_ERRADA');
    expect((await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({})).status).toBe(400);
    const certa = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: PALAVRA_PASSE });
    expect(certa.status).toBe(200);
    expect(certa.body.aberto).toBe(true);
    expect(new Date(certa.body.ate).getTime()).toBeGreaterThan(Date.now() + 10 * 60 * 1000);
    expect((await ctx.como(ADMIN).post(`/plataforma/escolas/${lda}/director/palavra-passe`).send({})).status).toBe(200);
  });

  it('noutra sessão continua fechado até confirmar a palavra-passe; «Fechar o acesso» fecha', async () => {
    const outra = comToken(ctx, await entrarComo(ctx, ADMIN));
    expect((await outra.get('/plataforma/acesso-restrito')).body.aberto).toBe(false);
    expect((await outra.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
    expect((await outra.post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: PALAVRA_PASSE })).status).toBe(200);
    expect((await outra.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(200);
    expect((await outra.post('/plataforma/acesso-restrito/sair').send({})).status).toBe(200);
    expect((await outra.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
  });

  it('o acesso fecha quando o tempo acaba', async () => {
    const s = comToken(ctx, await entrarComo(ctx, ADMIN));
    await s.post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: PALAVRA_PASSE });
    expect((await s.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(200);
    await ctx.um(`UPDATE acessos_restritos SET ate = now() - interval '1 minute'`);
    expect((await s.get(`/plataforma/escolas/${lda}/director/pedidos`)).status).toBe(403);
  });

  it('fica na auditoria do administrador; a redefinição também na da escola', async () => {
    const accoes = (await ctx.como(ADMIN).get('/plataforma/auditoria').query({ entidade: 'acesso_restrito', limite: 100 })).body.dados.map((a) => a.accao);
    expect(accoes).toContain('abrir_acesso_restrito');
    expect(accoes).toContain('acesso_restrito_recusado');
    const redef = await ctx.um(`SELECT escola_id FROM auditoria WHERE accao = 'redefinir_palavra_passe_director' LIMIT 1`);
    expect(redef.escola_id).toBe(lda);
    const plataforma = (await ctx.como(ADMIN).get('/plataforma/auditoria').query({ escola: lda, limite: 100 })).body.dados.map((a) => a.accao);
    expect(plataforma).toContain('redefinir_palavra_passe_director');
    // A palavra-passe nunca vai para a auditoria
    const tudo = await ctx.todos(`SELECT antes, depois FROM auditoria WHERE entidade = 'acesso_restrito'`);
    expect(JSON.stringify(tudo)).not.toContain(PALAVRA_PASSE);
  });

  it('só o administrador da plataforma', async () => {
    // (a palavra-passe do director desta escola foi redefinida acima: usa-se a secretaria)
    expect((await ctx.como(A.secretaria).get('/plataforma/acesso-restrito')).status).toBe(403);
    expect((await ctx.como(A.secretaria).post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: PALAVRA_PASSE })).status).toBe(403);
  });
});

describe('Bloqueio depois de muitas tentativas erradas', { timeout: 60000 }, () => {
  it('bloqueia a entrada no acesso restrito, mesmo com a palavra-passe certa', async () => {
    const ctx = await criarContexto();
    for (let i = 0; i < MAX_FALHAS; i += 1) await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: 'Errada#2026' });
    const r = await ctx.como(ADMIN).post('/plataforma/acesso-restrito/entrar').send({ palavraPasse: PALAVRA_PASSE });
    expect(r.status).toBe(429);
  });
});
