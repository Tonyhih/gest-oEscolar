import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { criarContexto, A, PALAVRA_PASSE, turmaDe } from './contexto.js';
import { definirDestinoEventos } from '../../src/util/eventosSeguranca.js';

// Revisão de segurança, etapa 12: limite geral (por sessão ou IP) e limite das rotas caras (por utilizador).
let linhas = [];
let repor;
beforeAll(() => { repor = definirDestinoEventos((l) => linhas.push(l)); });
afterAll(() => repor());
const eventos = () => linhas.map((l) => JSON.parse(l).seguranca);

describe('Limite geral de pedidos', { timeout: 60000 }, () => {
  let ctx;
  const LIMITE = 5;
  beforeAll(async () => { ctx = await criarContexto({ limiteGeral: { limite: LIMITE, janelaMs: 60000 } }); });

  const entrar = async (email) => (await ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse: PALAVRA_PASSE })).body.token;
  const eu = (token) => ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${token}`);

  it('conta por sessão: passado o limite, 429 e evento; outra sessão do mesmo IP continua a funcionar', async () => {
    const t1 = await entrar(A.director);
    const t2 = await entrar(A.secretaria);
    for (let i = 0; i < LIMITE; i += 1) expect((await eu(t1)).status).toBe(200);
    linhas = [];
    const r = await eu(t1);
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ codigo: 'LIMITE' });
    expect(eventos()).toEqual(['limite_geral']);
    expect((await eu(t2)).status).toBe(200);
  });

  it('a verificação de saúde do Render nunca é limitada', async () => {
    for (let i = 0; i < LIMITE + 3; i += 1) expect((await ctx.anonimo().get('/api/v1/saude')).status).toBe(200);
  });

  it('sem login conta por IP', async () => {
    // As duas entradas do primeiro teste já contaram para este IP
    let ultimo;
    for (let i = 0; i < LIMITE; i += 1) ultimo = await ctx.anonimo().get('/api/v1/rota-que-nao-existe');
    expect(ultimo.status).toBe(429);
  });
});

describe('Limite das rotas caras (PDF e importação)', { timeout: 60000 }, () => {
  let ctx;
  const LIMITE = 2;
  beforeAll(async () => { ctx = await criarContexto({ limiteCaros: { limite: LIMITE, janelaMs: 60000 } }); });

  it('por utilizador: passado o limite, 429 com mensagem clara e evento; outro utilizador não é afectado', async () => {
    for (let i = 0; i < LIMITE; i += 1) expect((await ctx.como(A.director).get('/utilizadores/credenciais/pdf')).status).toBe(200);
    linhas = [];
    const r = await ctx.como(A.director).get('/utilizadores/credenciais/pdf');
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ codigo: 'LIMITE_DOCUMENTOS', mensagem: expect.stringMatching(/Demasiados documentos/) });
    expect(eventos()).toEqual(['limite_documentos']);
    // Uma nova sessão do mesmo utilizador não reinicia a contagem
    const novoToken = (await ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(A.director), palavraPasse: PALAVRA_PASSE })).body.token;
    expect((await ctx.anonimo().get('/api/v1/utilizadores/credenciais/pdf').set('Authorization', `Bearer ${novoToken}`)).status).toBe(429);
    expect((await ctx.como(A.subPedagogico).get('/acompanhamento/aproveitamento/pdf')).status).toBe(200);
  });

  it('a mesma rota em JSON (navegação normal) não conta; em PDF ou CSV conta', async () => {
    const turmaId = await turmaDe(ctx, 'LDA-101', '7');
    for (let i = 0; i < LIMITE + 2; i += 1) expect((await ctx.como(A.secretaria).get(`/turmas/${turmaId}/pautas/final`)).status).toBe(200);
    for (let i = 0; i < LIMITE; i += 1) expect((await ctx.como(A.secretaria).get(`/turmas/${turmaId}/pautas/final?formato=csv`)).status).toBe(200);
    expect((await ctx.como(A.secretaria).get(`/turmas/${turmaId}/pautas/final?formato=pdf`)).status).toBe(429);
  });
});
