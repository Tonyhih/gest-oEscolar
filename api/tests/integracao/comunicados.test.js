import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, alunoPorNome } from './contexto.js';

// Comunicados livres: a direcção escreve, publica e arquiva; o portal lê; outra escola não vê (RLS).
let ctx, turmaA7, classeA7, auth;
const EMAIL = 'joana.comunicados@familia.test';
const portal = () => ({
  get: (c) => ctx.anonimo().get(`/api/v1${c}`).set(auth),
  post: (c) => ctx.anonimo().post(`/api/v1${c}`).set(auth),
});
const feed = async () => (await portal().get('/portal/comunicados')).body;

beforeAll(async () => {
  ctx = await criarContexto();
  await alunoPorNome(ctx, 'Graça Lukeny'); // 7.ª A, encarregada Joana Lukeny
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  classeA7 = (await ctx.um('SELECT classe_id FROM turmas WHERE id = $1', [turmaA7])).classe_id;
  const joana = await ctx.um(`SELECT id FROM encarregados WHERE nome = 'Joana Lukeny'`);
  const conta = await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/acesso-portal`).send({ email: EMAIL });
  const t = await ctx.token(EMAIL, conta.body.palavraPasseProvisoria);
  await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${t}`)
    .send({ actual: conta.body.palavraPasseProvisoria, nova: 'PortalNovo#1' });
  const r = await ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(EMAIL), palavraPasse: 'PortalNovo#1' });
  auth = { Authorization: `Bearer ${r.body.token}` };
});

describe('Comunicados: escrever, publicar e ler', () => {
  let comunicado;

  it('o director escreve um comunicado para a turma (nasce em rascunho)', async () => {
    const r = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Reunião de pais', mensagem: 'Há reunião no sábado às 9h.', destinos: [{ tipo: 'turma', ref: turmaA7 }],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ estado: 'rascunho', titulo: 'Reunião de pais', fixado: false, lidos: 0 });
    expect(r.body.destinos).toEqual([{ tipo: 'turma', ref: turmaA7 }]);
    comunicado = r.body.id;
  });

  it('em rascunho ainda não aparece no portal', async () => {
    expect(await feed()).toEqual({ naoLidos: 0, comunicados: [] });
  });

  it('depois de publicado, o encarregado da turma vê-o por ler', async () => {
    const p = await ctx.como(A.director).post(`/comunicados/${comunicado}/publicar`);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ estado: 'publicado' });
    expect(p.body.publicadoEm).toBeTruthy();
    const f = await feed();
    expect(f.naoLidos).toBe(1);
    expect(f.comunicados[0]).toMatchObject({ id: comunicado, titulo: 'Reunião de pais', lido: false });
  });

  it('o portal marca como lido e o recibo de leitura mostra quem leu', async () => {
    const marcado = await portal().post('/portal/comunicados/lidos').send({ comunicados: [comunicado] });
    expect(marcado.body.naoLidos).toBe(0);
    const leituras = await ctx.como(A.director).get(`/comunicados/${comunicado}/leituras`);
    expect(leituras.status).toBe(200);
    expect(leituras.body).toHaveLength(1);
    expect(leituras.body[0]).toMatchObject({ perfil: 'encarregado' });
    expect((await ctx.como(A.director).get(`/comunicados/${comunicado}`)).body.lidos).toBe(1);
  });

  it('um comunicado só para o perfil «aluno» não chega ao encarregado', async () => {
    const r = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Só alunos', mensagem: 'Mensagem para alunos.', destinos: [{ tipo: 'perfil', ref: 'aluno' }],
    });
    await ctx.como(A.director).post(`/comunicados/${r.body.id}/publicar`);
    expect((await feed()).comunicados.map((c) => c.id)).not.toContain(r.body.id);
  });

  it('um comunicado para toda a escola chega ao portal', async () => {
    const r = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Feriado', mensagem: 'Amanhã não há aulas.', destinos: [{ tipo: 'escola' }], fixado: true,
    });
    await ctx.como(A.director).post(`/comunicados/${r.body.id}/publicar`);
    const f = await feed();
    // Fixado em primeiro
    expect(f.comunicados[0].id).toBe(r.body.id);
    expect(f.naoLidos).toBeGreaterThanOrEqual(1);
  });

  it('o comunicado por nível (classe) chega a quem está nessa classe', async () => {
    const r = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Turma e nível', mensagem: 'Mensagem por nível.', destinos: [{ tipo: 'nivel', ref: classeA7 }],
    });
    await ctx.como(A.director).post(`/comunicados/${r.body.id}/publicar`);
    expect((await feed()).comunicados.map((c) => c.id)).toContain(r.body.id);
  });

  it('editar um publicado é permitido; arquivar tira-o do portal', async () => {
    const edicao = await ctx.como(A.director).patch(`/comunicados/${comunicado}`).send({ titulo: 'Reunião de pais (adiada)' });
    expect(edicao.status).toBe(200);
    expect(edicao.body.titulo).toBe('Reunião de pais (adiada)');
    await ctx.como(A.director).post(`/comunicados/${comunicado}/arquivar`);
    expect((await feed()).comunicados.map((c) => c.id)).not.toContain(comunicado);
    // Um arquivado já não se edita
    expect((await ctx.como(A.director).patch(`/comunicados/${comunicado}`).send({ titulo: 'Novo título' })).status).toBe(422);
    // Nem se volta a publicar
    expect((await ctx.como(A.director).post(`/comunicados/${comunicado}/publicar`)).status).toBe(409);
  });
});

describe('Comunicados: a equipa vê os de escola inteira (v1)', () => {
  // A equipa tem «comunicados.ver»; GET /portal/comunicados está protegido por essa permissão (não por «portal.ver»).
  // Uma conta de equipa não tem educandos, por isso o contexto do portal fica vazio e só apanha os destinos «escola».
  it('uma conta de equipa (secretaria) lê /portal/comunicados sem erro e vê os de escola inteira, não os de turma', async () => {
    const escola = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Aviso geral à escola', mensagem: 'Para toda a comunidade escolar.', destinos: [{ tipo: 'escola' }],
    });
    await ctx.como(A.director).post(`/comunicados/${escola.body.id}/publicar`);
    const soTurma = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Apenas a 7.ª A', mensagem: 'Mensagem só de turma.', destinos: [{ tipo: 'turma', ref: turmaA7 }],
    });
    await ctx.como(A.director).post(`/comunicados/${soTurma.body.id}/publicar`);

    const r = await ctx.como(A.secretaria).get('/portal/comunicados');
    expect(r.status).toBe(200);
    expect(r.body).toHaveProperty('naoLidos');
    const ids = r.body.comunicados.map((c) => c.id);
    expect(ids).toContain(escola.body.id); // vê os de escola inteira
    expect(ids).not.toContain(soTurma.body.id); // não vê os dirigidos a uma turma onde não tem educandos
  });

  it('a conta de equipa marca como lido sem erro', async () => {
    const r = await ctx.como(A.secretaria).post('/portal/comunicados/lidos').send({});
    expect(r.status).toBe(200);
    expect(r.body.naoLidos).toBe(0);
  });
});

describe('Comunicados: destinos inválidos', () => {
  it('recusa uma turma que não é da escola (422)', async () => {
    const outra = await turmaDe(ctx, 'HBO-201', '7').catch(() => null);
    if (!outra) return;
    const r = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Intruso', mensagem: 'Turma de outra escola.', destinos: [{ tipo: 'turma', ref: outra }],
    });
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('REGRA');
  });
});

describe('Comunicados: permissões e isolamento entre escolas', () => {
  it('a secretaria não gere comunicados (403)', async () => {
    expect((await ctx.como(A.secretaria).get('/comunicados')).status).toBe(403);
    expect((await ctx.como(A.secretaria).post('/comunicados').send({
      titulo: 'Sem permissão', mensagem: 'x', destinos: [{ tipo: 'escola' }],
    })).status).toBe(403);
  });

  it('o subdirector pedagógico gere comunicados', async () => {
    const r = await ctx.como(A.subPedagogico).get('/comunicados');
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body)).toBe(true);
  });

  it('o portal não acede à gestão (403)', async () => {
    expect((await portal().get('/comunicados')).status).toBe(403);
  });

  it('o director de outra escola não vê o comunicado (404, RLS)', async () => {
    const r = await ctx.como(A.director).post('/comunicados').send({
      titulo: 'Reservado', mensagem: 'Só desta escola.', destinos: [{ tipo: 'escola' }],
    });
    const idA = r.body.id;
    expect((await ctx.como(B.director).get(`/comunicados/${idA}`)).status).toBe(404);
    expect((await ctx.como(B.director).get('/comunicados')).body.map((c) => c.id)).not.toContain(idA);
  });
});
