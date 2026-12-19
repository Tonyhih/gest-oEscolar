import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { criarContexto, A, alunoPorNome, CAL } from './contexto.js';

let ctx, graca, cobrancas;
beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  const rub = await ctx.como(A.director).post('/financas/rubricas').send({ nome: 'Propina', tipo: 'propina', valor: 3000, meses: [0, 1, 2].map((k) => CAL.mes(k).numero) });
  await ctx.como(A.director).post(`/financas/rubricas/${rub.body.id}/gerar`);
  cobrancas = (await ctx.como(A.secretaria).get(`/alunos/${graca.id}/financas`)).body.cobrancas;
});

const pagar = (chave, corpo) => ctx.como(A.secretaria).post(`/alunos/${graca.id}/pagamentos`).set('Idempotency-Key', chave).send(corpo);

describe('Envios do modo sem internet (Idempotency-Key)', { timeout: 60000 }, () => {
  it('o mesmo pagamento enviado duas vezes fica registado uma só vez, com a mesma resposta', async () => {
    const chave = randomUUID();
    const corpo = { cobrancas: [cobrancas[0].id], metodo: 'numerario', dataPagamento: CAL.dia(34) };
    const r1 = await pagar(chave, corpo);
    expect(r1.status).toBe(201);
    const r2 = await pagar(chave, corpo);
    expect(r2.status).toBe(201);
    expect(r2.headers['idempotent-replayed']).toBe('true');
    expect(r2.body).toEqual(r1.body);
    const { n } = await ctx.um('SELECT count(*)::int AS n FROM pagamentos WHERE aluno_id = $1', [graca.id]);
    expect(n).toBe(1);
  });

  it('um envio recusado não fica guardado: corrigido, a mesma chave passa', async () => {
    const chave = randomUUID();
    expect((await pagar(chave, { cobrancas: [], metodo: 'numerario' })).status).toBe(400);
    const r = await pagar(chave, { cobrancas: [cobrancas[1].id], metodo: 'numerario' });
    expect(r.status).toBe(201);
  });

  it('chave inválida ou reutilizada noutro pedido é recusada', async () => {
    expect((await pagar('curta', { cobrancas: [cobrancas[2].id], metodo: 'numerario' })).status).toBe(400);
    const chave = randomUUID();
    await pagar(chave, { cobrancas: [cobrancas[2].id], metodo: 'numerario' });
    const outro = await ctx.como(A.secretaria).post('/alunos').set('Idempotency-Key', chave)
      .send({ nome: 'Aluno Repetido', dataNascimento: '2012-01-01', sexo: 'M' });
    expect(outro.status).toBe(422);
  });

  it('a chave é de cada utilizador: outra pessoa com a mesma chave regista normalmente', async () => {
    const chave = randomUUID();
    const a = await ctx.como(A.secretaria).post('/alunos').set('Idempotency-Key', chave).send({ nome: 'Aluno Chave Um', dataNascimento: '2012-01-01', sexo: 'M' });
    const b = await ctx.como(A.subAdministrativo).post('/alunos').set('Idempotency-Key', chave).send({ nome: 'Aluno Chave Dois', dataNascimento: '2012-01-01', sexo: 'F' });
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.body.id).not.toBe(a.body.id);
  });

  it('o CORS deixa o navegador enviar a chave', async () => {
    const r = await ctx.anonimo().options('/api/v1/alunos').set('Origin', ctx.config.corsOrigens[0])
      .set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'idempotency-key,authorization');
    expect(r.headers['access-control-allow-headers']).toMatch(/Idempotency-Key/i);
  });
});

describe('Renovar a sessão guardada no telemóvel', () => {
  it('troca o token por um novo do mesmo utilizador; sem token, não', async () => {
    const r = await ctx.como(A.secretaria).post('/auth/renovar');
    expect(r.status).toBe(200);
    expect(r.body.utilizador.email).toBe(A.secretaria);
    const eu = await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${r.body.token}`);
    expect(eu.status).toBe(200);
    expect((await ctx.anonimo().post('/api/v1/auth/renovar')).status).toBe(401);
  });
});

describe('Limite da sessão: 7 dias desde a palavra-passe', () => {
  const DIA = 24 * 60 * 60;
  /** Token da secretaria como se tivesse entrado há `dias` dias (com o segredo e a versão de sessão de teste). */
  async function tokenDeHa(dias, { semAuthTime = false } = {}) {
    const u = await ctx.um('SELECT id, sessao_versao FROM utilizadores WHERE email = $1', [A.secretaria]);
    const agora = Math.floor(Date.now() / 1000);
    const desde = agora - Math.round(dias * DIA);
    const corpo = semAuthTime ? { sv: u.sessao_versao, iat: desde } : { sv: u.sessao_versao, auth_time: desde };
    return jwt.sign({ ...corpo, exp: agora + 3600 }, ctx.config.jwt.segredo,
      { algorithm: 'HS256', subject: u.id, issuer: 'gestao-escolar-api', audience: 'gestao-escolar-web', jwtid: randomUUID() });
  }
  const renovar = (token) => ctx.anonimo().post('/api/v1/auth/renovar').set('Authorization', `Bearer ${token}`);

  it('o login marca quando a pessoa entrou e o token novo da renovação mantém essa hora', async () => {
    const login = await ctx.como(A.secretaria).post('/auth/renovar');
    const { auth_time: inicio } = jwt.decode(login.body.token);
    expect(Math.abs(inicio - Date.now() / 1000)).toBeLessThan(3700); // o token de teste foi emitido no arranque
    const r = await renovar(login.body.token);
    expect(jwt.decode(r.body.token).auth_time).toBe(inicio);
  });

  it('renovar perto do fim não passa dos 7 dias', async () => {
    const token = await tokenDeHa(6.99);
    const r = await renovar(token);
    expect(r.status).toBe(200);
    const novo = jwt.decode(r.body.token);
    expect(novo.exp).toBe(jwt.decode(token).auth_time + 7 * DIA);
  });

  it('passados 7 dias, renovar é recusado: tem de entrar com a palavra-passe', async () => {
    const r = await renovar(await tokenDeHa(7.01));
    expect(r.status).toBe(401);
    expect(r.body.mensagem).toMatch(/Entre de novo com a palavra-passe/);
    // Os tokens antigos, sem auth_time, contam desde que foram emitidos
    expect((await renovar(await tokenDeHa(8, { semAuthTime: true }))).status).toBe(401);
  });
});
