import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, ADMIN, PALAVRA_PASSE } from './contexto.js';

// Mudar o director de uma escola (administração da plataforma, página Escolas)
const login = async (ctx, email, palavraPasse) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse });
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;
const conta = (ctx, email) => ctx.um('SELECT id, nome, perfil, estado, trocar_palavra_passe, senha_gerida FROM utilizadores WHERE email = $1', [email]);

/** Entra com a provisória, troca-a e devolve o token novo. */
async function primeiroAcesso(ctx, email, provisoria) {
  const t = (await login(ctx, email, provisoria)).body.token;
  const r = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${t}`)
    .send({ actual: provisoria, nova: 'DirectorNovo#2026' });
  expect(r.status).toBe(200);
  return r.body.token;
}

describe('Equipa da escola para escolher o novo director', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });

  it('mostra o director actual e a equipa activa, sem emails, alunos nem encarregados', async () => {
    const r = await ctx.como(ADMIN).get(`/plataforma/escolas/${await escolaId(ctx, 'LDA-101')}/equipa`);
    expect(r.status).toBe(200);
    expect(r.body.directores.map((d) => d.id)).toEqual([(await conta(ctx, A.director)).id]);
    expect(r.body.equipa.map((p) => p.id)).toContain((await conta(ctx, A.lurdes)).id);
    expect(r.body.equipa.every((p) => !['director', 'aluno', 'encarregado'].includes(p.perfil))).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain('@');
  });

  it('só o administrador da plataforma usa estas rotas', async () => {
    const id = await escolaId(ctx, 'LDA-101');
    expect((await ctx.como(A.director).get(`/plataforma/escolas/${id}/equipa`)).status).toBe(403);
    const r = await ctx.como(A.director).post(`/plataforma/escolas/${id}/director/mudar`)
      .send({ novo: { utilizadorId: (await conta(ctx, A.lurdes)).id } });
    expect(r.status).toBe(403);
    expect((await conta(ctx, A.lurdes)).perfil).toBe('professor');
  });

  it('a lista de escolas mostra o nome do director', async () => {
    const r = await ctx.como(ADMIN).get('/plataforma/escolas');
    expect(r.body.dados.find((e) => e.codigo === 'LDA-101').directorNome).toBe((await conta(ctx, A.director)).nome);
  });
});

describe('Mudar para uma pessoa da equipa; o director anterior fica como professor', () => {
  let ctx;
  let id;
  let r;
  let tokenAntigo;
  let tokenLurdes;
  beforeAll(async () => {
    ctx = await criarContexto();
    id = await escolaId(ctx, 'LDA-101');
    tokenAntigo = await ctx.token(A.director);
    tokenLurdes = await ctx.token(A.lurdes);
    r = await ctx.como(ADMIN).post(`/plataforma/escolas/${id}/director/mudar`)
      .send({ novo: { utilizadorId: (await conta(ctx, A.lurdes)).id }, anterior: 'professor' });
  });

  it('a pessoa escolhida passa a director, com palavra-passe provisória a trocar', async () => {
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ email: A.lurdes, perfil: 'director' });
    expect(r.body.palavraPasseProvisoria).toBeTypeOf('string');
    expect(r.body.anteriores).toEqual([expect.objectContaining({ ficou: 'professor' })]);
    expect(await conta(ctx, A.lurdes)).toMatchObject({ perfil: 'director', trocar_palavra_passe: true, senha_gerida: false });
    // A palavra-passe antiga deixou de servir e a sessão aberta terminou
    expect((await login(ctx, A.lurdes, PALAVRA_PASSE)).status).toBe(401);
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${tokenLurdes}`)).status).toBe(401);
  });

  it('o director anterior continua na escola como professor, mas a sessão aberta terminou', async () => {
    const antigo = await conta(ctx, A.director);
    expect(antigo).toMatchObject({ perfil: 'professor', estado: 'activo' });
    expect(await ctx.um('SELECT 1 AS ok FROM professores WHERE utilizador_id = $1', [antigo.id])).toEqual({ ok: 1 });
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${tokenAntigo}`)).status).toBe(401);
    const novaEntrada = await login(ctx, A.director, PALAVRA_PASSE);
    expect(novaEntrada.status).toBe(200);
    expect(novaEntrada.body.utilizador.perfil).toBe('professor');
    const semAcesso = await ctx.anonimo().get('/api/v1/utilizadores').set('Authorization', `Bearer ${novaEntrada.body.token}`);
    expect(semAcesso.status).toBe(403);
  });

  it('o novo director entra, troca a palavra-passe e vê a troca na auditoria da escola', async () => {
    const token = await primeiroAcesso(ctx, A.lurdes, r.body.palavraPasseProvisoria);
    const eu = await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${token}`);
    expect(eu.body.perfil).toBe('director');
    const aud = await ctx.anonimo().get('/api/v1/auditoria').set('Authorization', `Bearer ${token}`);
    expect(aud.status).toBe(200);
    const registo = aud.body.dados.find((a) => a.accao === 'mudar_director');
    expect(registo).toMatchObject({ utilizador: 'Administração da plataforma', entidade: 'utilizador' });
  });

  it('a lista de escolas mostra o novo director', async () => {
    const l = await ctx.como(ADMIN).get('/plataforma/escolas');
    expect(l.body.dados.find((e) => e.codigo === 'LDA-101').directorNome).toBe((await conta(ctx, A.lurdes)).nome);
  });

  it('não aceita quem já é o director', async () => {
    const outra = await ctx.como(ADMIN).post(`/plataforma/escolas/${id}/director/mudar`)
      .send({ novo: { utilizadorId: (await conta(ctx, A.lurdes)).id } });
    expect(outra.status).toBe(422);
  });
});

describe('Mudar para uma conta nova; o director anterior fica desactivado', () => {
  let ctx;
  let r;
  beforeAll(async () => {
    ctx = await criarContexto();
    r = await ctx.como(ADMIN).post(`/plataforma/escolas/${await escolaId(ctx, 'HBO-201')}/director/mudar`)
      .send({ novo: { nome: 'Directora Nova', email: 'nova.directora@hbo201.test' } });
  });

  it('cria a conta do novo director e desactiva a do anterior (a conta fica)', async () => {
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ nome: 'Directora Nova', perfil: 'director' });
    expect(r.body.anteriores).toEqual([expect.objectContaining({ ficou: 'desactivar' })]);
    expect(await conta(ctx, B.director)).toMatchObject({ perfil: 'director', estado: 'inactivo' });
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(401);
  });

  it('o novo director não pode reactivar o director anterior', async () => {
    const token = await primeiroAcesso(ctx, 'nova.directora@hbo201.test', r.body.palavraPasseProvisoria);
    const antigo = await conta(ctx, B.director);
    const p = await ctx.anonimo().patch(`/api/v1/utilizadores/${antigo.id}`).set('Authorization', `Bearer ${token}`)
      .send({ estado: 'activo' });
    expect(p.status).toBe(422);
    expect((await conta(ctx, B.director)).estado).toBe('inactivo');
  });

  it('com o telemóvel: o novo director entra também com ele; um número já da equipa é recusado', async () => {
    const escola = await escolaId(ctx, 'HBO-201');
    const comTel = await ctx.como(ADMIN).post(`/plataforma/escolas/${escola}/director/mudar`)
      .send({ novo: { nome: 'Director Com Telemóvel Fictício', email: 'tel.director@hbo201.test', telefone: '923 610 620' }, anterior: 'professor' });
    expect(comTel.status).toBe(200);
    expect(comTel.body.utilizador.telefone).toBe('244923610620');
    const entrada = await ctx.anonimo().post('/api/v1/auth/login')
      .send({ email: '923610620', palavraPasse: comTel.body.palavraPasseProvisoria, perfil: 'director' });
    expect([entrada.status, entrada.body.utilizador?.id]).toEqual([200, comTel.body.utilizador.id]);
    const repetido = await ctx.como(ADMIN).post(`/plataforma/escolas/${escola}/director/mudar`)
      .send({ novo: { nome: 'Outro Fictício', email: 'outro.tel@hbo201.test', telefone: '+244 923 610 620' } });
    expect([repetido.status, repetido.body.mensagem]).toEqual([409, 'O telemóvel 923 610 620 já está noutra conta da equipa.']);
  });

  it('um email que já tem conta é recusado', async () => {
    const e = await ctx.como(ADMIN).post(`/plataforma/escolas/${await escolaId(ctx, 'HBO-201')}/director/mudar`)
      .send({ novo: { nome: 'Outra Pessoa', email: B.secretaria } });
    expect(e.status).toBe(409);
  });
});

describe('Pedidos inválidos', () => {
  let ctx;
  beforeAll(async () => { ctx = await criarContexto(); });

  it('não aceita uma pessoa de outra escola', async () => {
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${await escolaId(ctx, 'LDA-101')}/director/mudar`)
      .send({ novo: { utilizadorId: (await conta(ctx, B.secretaria)).id } });
    expect(r.status).toBe(422);
    expect((await conta(ctx, A.director)).perfil).toBe('director');
  });

  it('não aceita uma pessoa e uma conta nova ao mesmo tempo, nem outra função para o anterior', async () => {
    const id = await escolaId(ctx, 'LDA-101');
    const ambos = await ctx.como(ADMIN).post(`/plataforma/escolas/${id}/director/mudar`)
      .send({ novo: { utilizadorId: (await conta(ctx, A.lurdes)).id, nome: 'X Y Z', email: 'x@y.test' } });
    expect(ambos.status).toBe(400);
    const funcao = await ctx.como(ADMIN).post(`/plataforma/escolas/${id}/director/mudar`)
      .send({ novo: { utilizadorId: (await conta(ctx, A.lurdes)).id }, anterior: 'aluno' });
    expect(funcao.status).toBe(400);
  });

  it('escola inexistente', async () => {
    const r = await ctx.como(ADMIN).post('/plataforma/escolas/00000000-0000-4000-8000-000000000000/director/mudar')
      .send({ novo: { nome: 'Ninguém Aqui', email: 'ninguem@x.test' } });
    expect(r.status).toBe(404);
  });
});
