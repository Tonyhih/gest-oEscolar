import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// Credenciais novas para quem já tem conta: o código novo passa logo a ser a palavra-passe provisória,
// a palavra-passe anterior e a folha anterior deixam de servir e as sessões abertas terminam.
let ctx;
const entrar = async (email, palavraPasse, perfil) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });
const trocar = (token, actual, nova) => ctx.anonimo().post('/api/v1/auth/palavra-passe')
  .set('Authorization', `Bearer ${token}`).send({ actual, nova });

beforeAll(async () => { ctx = await criarContexto(); });

describe('Credenciais novas do encarregado', { timeout: 60000 }, () => {
  it('a folha nova substitui a anterior e repõe a palavra-passe; a sessão aberta termina', async () => {
    const joana = await ctx.um(`SELECT id, telefone_normalizado FROM encarregados WHERE nome = 'Joana Lukeny'`);
    const tel = joana.telefone_normalizado.slice(3);
    const codigo = async () => (await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).body.codigo;
    const papel = await codigo();
    const whatsapp = await codigo();
    expect((await entrar(tel, papel, 'encarregado')).status).toBe(401);
    const r = await entrar(tel, whatsapp, 'encarregado');
    const t = await trocar(r.body.token, whatsapp, 'Kilamba#2026');
    expect(t.status).toBe(200);

    const perdida = await codigo();
    expect((await entrar(tel, 'Kilamba#2026', 'encarregado')).status).toBe(401);
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${t.body.token}`)).status).toBe(401);
    const nova = await codigo();
    expect((await entrar(tel, perdida, 'encarregado')).status).toBe(401);
    expect((await entrar(tel, nova, 'encarregado')).status).toBe(200);
  });
});

describe('Credenciais novas do aluno', { timeout: 60000 }, () => {
  it('o código novo repõe a palavra-passe; o anterior deixa de servir', async () => {
    const aluno = await alunoPorNome(ctx, 'Isabel Ndala');
    const { numero_processo: processo } = await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [aluno.id]);
    const codigo = async () => (await ctx.como(A.secretaria).post(`/alunos/${aluno.id}/codigo-acesso`)).body.codigo;
    const primeiro = await codigo();
    const r = await entrar(processo, primeiro, 'aluno');
    expect((await trocar(r.body.token, primeiro, 'Isabel#2026')).status).toBe(200);

    const perdido = await codigo();
    const novo = await codigo();
    expect((await entrar(processo, 'Isabel#2026', 'aluno')).status).toBe(401);
    expect((await entrar(processo, perdido, 'aluno')).status).toBe(401);
    expect((await entrar(processo, novo, 'aluno')).status).toBe(200);
  });
});
