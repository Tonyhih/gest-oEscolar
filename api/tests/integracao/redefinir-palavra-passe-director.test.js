import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, ADMIN, PALAVRA_PASSE } from './contexto.js';
import { MAX_FALHAS } from '../../src/services/tentativas.js';

// Redefinir a palavra-passe do director (administração da plataforma, página Escolas), quando ele a pede
const login = (ctx, email, palavraPasse) => ctx.anonimo().post('/api/v1/auth/login').send({ email, palavraPasse });
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;
const conta = (ctx, email) => ctx.um('SELECT id, nome, perfil, estado, trocar_palavra_passe, senha_gerida FROM utilizadores WHERE email = $1', [email]);
const redefinir = async (ctx, quem, id, corpo = {}) => ctx.como(quem).post(`/plataforma/escolas/${id}/director/palavra-passe`).send(corpo);

describe('Redefinir a palavra-passe do director', () => {
  let ctx;
  let id;
  let r;
  let tokenAntigo;
  beforeAll(async () => {
    ctx = await criarContexto();
    id = await escolaId(ctx, 'LDA-101');
    tokenAntigo = await ctx.token(A.director);
    r = await redefinir(ctx, ADMIN, id);
  });

  it('devolve uma palavra-passe provisória, que o director tem de trocar', async () => {
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ email: A.director, perfil: 'director' });
    expect(r.body.utilizador).not.toHaveProperty('palavraPasseHash');
    expect(r.body.palavraPasseProvisoria).toBeTypeOf('string');
    expect(await conta(ctx, A.director)).toMatchObject({ perfil: 'director', estado: 'activo', trocar_palavra_passe: true, senha_gerida: false });
  });

  it('a palavra-passe antiga deixa de servir e a sessão aberta termina', async () => {
    expect((await login(ctx, A.director, PALAVRA_PASSE)).status).toBe(401);
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${tokenAntigo}`)).status).toBe(401);
  });

  it('o director entra com a provisória, escolhe outra e vê a redefinição na auditoria da escola', async () => {
    const entrada = await login(ctx, A.director, r.body.palavraPasseProvisoria);
    expect(entrada.status).toBe(200);
    const troca = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${entrada.body.token}`)
      .send({ actual: r.body.palavraPasseProvisoria, nova: 'DirectorNovo#2026' });
    expect(troca.status).toBe(200);
    const aud = await ctx.anonimo().get('/api/v1/auditoria').set('Authorization', `Bearer ${troca.body.token}`);
    expect(aud.status).toBe(200);
    const registo = aud.body.dados.find((a) => a.accao === 'redefinir_palavra_passe_director');
    expect(registo).toMatchObject({ utilizador: 'Administração da plataforma', entidade: 'utilizador' });
    expect(JSON.stringify(registo)).not.toContain(r.body.palavraPasseProvisoria);
  });

  it('só o administrador da plataforma pode redefinir', async () => {
    const director = await redefinir(ctx, B.director, await escolaId(ctx, 'HBO-201'));
    expect(director.status).toBe(403);
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(200);
  });
});

describe('Director bloqueado por tentativas falhadas', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });

  it('a redefinição desbloqueia a entrada do director', async () => {
    for (let i = 0; i < MAX_FALHAS; i += 1) await login(ctx, B.director, 'Errada#2026');
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(429);
    const r = await redefinir(ctx, ADMIN, await escolaId(ctx, 'HBO-201'));
    expect(r.status).toBe(200);
    expect((await login(ctx, B.director, r.body.palavraPasseProvisoria)).status).toBe(200);
  });
});

describe('Pedidos que não servem', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });

  it('com utilizadorId, tem de ser o director activo da escola', async () => {
    const id = await escolaId(ctx, 'LDA-101');
    const professor = await redefinir(ctx, ADMIN, id, { utilizadorId: (await conta(ctx, A.lurdes)).id });
    expect(professor.status).toBe(422);
    expect((await login(ctx, A.lurdes, PALAVRA_PASSE)).status).toBe(200);
    const outraEscola = await redefinir(ctx, ADMIN, id, { utilizadorId: (await conta(ctx, B.director)).id });
    expect(outraEscola.status).toBe(422);
    const certo = await redefinir(ctx, ADMIN, id, { utilizadorId: (await conta(ctx, A.director)).id });
    expect(certo.status).toBe(200);
  });

  it('campos a mais são recusados', async () => {
    const r = await redefinir(ctx, ADMIN, await escolaId(ctx, 'HBO-201'), { palavraPasse: 'Escolhida#2026' });
    expect(r.status).toBe(400);
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(200);
  });

  it('escola sem director activo', async () => {
    const id = await escolaId(ctx, 'HBO-201');
    await ctx.um(`UPDATE utilizadores SET estado = 'inactivo' WHERE email = $1`, [B.director]);
    expect((await redefinir(ctx, ADMIN, id)).status).toBe(422);
  });

  it('escola inexistente', async () => {
    expect((await redefinir(ctx, ADMIN, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});
