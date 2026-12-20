import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, ADMIN, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// Quadro de honra: alunos com média das MT igual ou superior a 15, por trimestre ou no ano.
let ctx, t7, lp, graca, helder, isabel;

const nomes = (r) => r.body.alunos.map((x) => x.aluno.nome);

beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
  lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
  graca = await alunoPorNome(ctx, 'Graça Lukeny');    // 7.ª A, todas as notas 14
  helder = await alunoPorNome(ctx, 'Hélder Cassoma'); // 7.ª A
  isabel = await alunoPorNome(ctx, 'Isabel Ndala');   // 7.ª A
  // 2.º trimestre: a Graça com 18 em todas as disciplinas; o Hélder com 19 a LP mas sem as outras MT
  await ctx.todos('UPDATE notas SET mac = 18, npp = 18, npt = 18 WHERE matricula_id = $1 AND trimestre = 2', [graca.matricula]);
  await ctx.todos('UPDATE notas SET mac = 19, npp = 19, npt = 19 WHERE matricula_id = $1 AND trimestre = 2 AND disciplina_id = $2',
    [helder.matricula, lp]);
  await ctx.todos('UPDATE notas SET npp = NULL WHERE matricula_id = $1 AND trimestre = 2 AND disciplina_id <> $2', [helder.matricula, lp]);
});

describe('GET /quadro-honra', () => {
  it('no trimestre: só quem tem média de 15 ou mais e todas as MT da turma', async () => {
    const r = await ctx.como(A.director).get('/quadro-honra?periodo=2');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ periodo: 2, limiar: 15 });
    expect(r.body.alunos).toEqual([expect.objectContaining({
      posicao: 1, media: 18, escalaMaxima: 20, aluno: expect.objectContaining({ nome: 'Graça Lukeny' }), turma: expect.objectContaining({ id: t7 }),
    })]);
    expect(r.body.alunos[0].aluno.numeroProcesso).toBeTruthy();
    expect(r.body.turmas.some((t) => t.id === t7)).toBe(true);
  });

  it('no 1.º trimestre ninguém chega a 15 (as notas do seed vão até 14)', async () => {
    const r = await ctx.como(A.director).get('/quadro-honra?periodo=1');
    expect(r.body.alunos).toEqual([]);
  });

  it('no ano: a média das MT de todos os trimestres', async () => {
    const { media } = await ctx.um('SELECT avg(mt) AS media FROM notas WHERE matricula_id = $1 AND mt IS NOT NULL', [graca.matricula]);
    const r = await ctx.como(A.director).get('/quadro-honra?periodo=ano');
    expect(r.body.periodo).toBe('ano');
    expect(nomes(r)).toEqual(['Graça Lukeny']);
    expect(r.body.alunos[0].media).toBe(Math.round(Number(media) * 100) / 100);
    expect(r.body.alunos[0].media).toBeGreaterThanOrEqual(15);
  });

  it('sem período, usa o último trimestre com notas', async () => {
    const r = await ctx.como(A.director).get('/quadro-honra');
    expect(r.body.periodo).toBe(Math.max(...r.body.trimestresComNotas));
  });

  it('filtra por turma; a secretaria, os subdirectores e o DT da turma também vêem', async () => {
    const r = await ctx.como(A.secretaria).get(`/quadro-honra?periodo=2&turma=${t7}`);
    expect(r.status).toBe(200);
    expect(r.body.alunos.every((x) => x.turma.id === t7)).toBe(true);
    for (const quem of [A.subPedagogico, A.subAdministrativo, A.adao]) {
      const x = await ctx.como(quem).get('/quadro-honra?periodo=2');
      expect(x.status).toBe(200);
      expect(nomes(x)).toContain('Graça Lukeny');
    }
  });

  it('outra escola não vê os alunos nem a turma; período inválido (400); portal e plataforma (403)', async () => {
    const b = await ctx.como(B.director).get('/quadro-honra?periodo=2');
    expect(b.status).toBe(200);
    expect(nomes(b)).not.toContain('Graça Lukeny');
    expect((await ctx.como(B.director).get(`/quadro-honra?turma=${t7}`)).status).toBe(404);
    expect((await ctx.como(A.director).get('/quadro-honra?periodo=4')).status).toBe(400);
    expect((await ctx.como(ADMIN).get('/quadro-honra')).status).toBe(403);
  });
});

const EMAIL = 'joana.quadro@familia.test';

describe('GET /portal/alunos/:id/quadro-honra', () => {
  beforeAll(async () => {
    const joana = await ctx.um(`SELECT e.id FROM encarregados e WHERE e.nome = 'Joana Lukeny'`);
    const r = await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/acesso-portal`).send({ email: EMAIL });
    expect(r.status).toBe(201);
    const token = await ctx.token(EMAIL, r.body.palavraPasseProvisoria);
    const t = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${token}`)
      .send({ actual: r.body.palavraPasseProvisoria, nova: 'PortalNovo#1' });
    expect(t.status).toBe(200);
    ctx.guardarToken(EMAIL, t.body.token);
  });

  it('só conta os trimestres publicados; sem o número de processo dos colegas', async () => {
    await ctx.todos('DELETE FROM publicacoes WHERE turma_id = $1 AND trimestre = 2', [t7]);
    const antes = await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra?periodo=2`);
    expect(antes.status, JSON.stringify(antes.body)).toBe(200);
    expect(antes.body).toMatchObject({ disponivel: true, alunos: [] });

    const director = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.director]);
    const escola = await ctx.um('SELECT escola_id FROM turmas WHERE id = $1', [t7]);
    await ctx.todos('INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por) VALUES ($1, $2, 2, $3)',
      [escola.escola_id, t7, director.id]);
    const depois = await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra?periodo=2`);
    expect(nomes(depois)).toEqual(['Graça Lukeny']);
    expect(depois.body.alunos[0].aluno.numeroProcesso).toBeUndefined();
  });

  it('traz a posição do educando na turma, sem os nomes dos colegas que não estão no quadro', async () => {
    const r = await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra?periodo=2`);
    expect(r.body.proprio).toMatchObject({ posicao: 1, media: 18 });
    expect(r.body.proprio.total).toBeGreaterThanOrEqual(1);
    expect(r.body.escalaMaxima).toBe(20);
    expect(Object.keys(r.body.proprio).sort()).toEqual(['media', 'mediaTurma', 'posicao', 'total']);
    // Os colegas que contam para a posição não aparecem pelo nome
    expect(JSON.stringify(r.body)).not.toMatch(/Isabel|Hélder/);
  });

  it('não vê o quadro pelos alunos que não são seus (404) nem o da escola (403)', async () => {
    expect((await ctx.como(EMAIL).get(`/portal/alunos/${isabel.id}/quadro-honra`)).status).toBe(404);
    expect((await ctx.como(EMAIL).get('/quadro-honra')).status).toBe(403);
  });
});

describe('Quadro de honra especial (publicado no portal, com fotografias)', () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0]).toString('base64')}`;

  it('só o director, o subdirector pedagógico e a secretaria preparam o quadro', async () => {
    expect((await ctx.como(A.adao).get('/quadro-honra/especial')).status).toBe(403);
    expect((await ctx.como(A.subAdministrativo).put('/quadro-honra/especial').send({ periodo: '2', titulo: 'Quadro' })).status).toBe(403);
    expect((await ctx.como(EMAIL).get('/quadro-honra/especial')).status).toBe(403);
    const r = await ctx.como(A.secretaria).get('/quadro-honra/especial');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.quadro).toBeNull();
    expect((await ctx.como(A.secretaria).put(`/quadro-honra/especial/fotografias/${graca.id}`).send({ imagem: jpeg })).status).toBe(422);
  });

  it('guarda o período e o título; fotografias só dos alunos do quadro e só imagens', async () => {
    const g = await ctx.como(A.subPedagogico).put('/quadro-honra/especial').send({ periodo: '2', titulo: 'Quadro de honra do 2.º trimestre' });
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(g.body).toMatchObject({ periodo: 2, publicado: false });

    expect((await ctx.como(A.secretaria).put(`/quadro-honra/especial/fotografias/${isabel.id}`).send({ imagem: jpeg })).status).toBe(422);
    const falsa = `data:image/png;base64,${Buffer.from('isto não é uma imagem').toString('base64')}`;
    expect((await ctx.como(A.secretaria).put(`/quadro-honra/especial/fotografias/${graca.id}`).send({ imagem: falsa })).status).toBe(422);
    expect((await ctx.como(A.secretaria).put(`/quadro-honra/especial/fotografias/${graca.id}`).send({ imagem: 'http://x.test/a.jpg' })).status).toBe(422);

    const f = await ctx.como(A.secretaria).put(`/quadro-honra/especial/fotografias/${graca.id}`).send({ imagem: jpeg });
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await ctx.como(A.director).get(`/quadro-honra/especial/fotografias/${graca.id}`)).body.imagem).toBe(jpeg);

    const e = await ctx.como(A.director).get('/quadro-honra/especial');
    expect(e.body.alunos.map((x) => [x.aluno.nome, x.fotografia])).toEqual([['Graça Lukeny', true]]);
    expect(e.body.publicados).toEqual([]);
  });

  it('o portal só o vê depois de publicado, com a lista e as fotografias desse momento', async () => {
    expect((await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra-especial`)).body).toEqual({ publicado: false });

    const p = await ctx.como(A.secretaria).post('/quadro-honra/especial/publicar');
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.publicado).toBe(true);

    const r = await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra-especial`);
    expect(r.body).toMatchObject({ publicado: true, titulo: 'Quadro de honra do 2.º trimestre', periodo: 2 });
    expect(r.body.alunos.map((x) => [x.posicao, x.aluno.nome, x.fotografia])).toEqual([[1, 'Graça Lukeny', true]]);
    expect(r.body.alunos[0].aluno.numeroProcesso).toBeUndefined();
    expect((await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra-especial/fotografias/${graca.id}`)).body.imagem).toBe(jpeg);
    expect((await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra-especial/fotografias/${isabel.id}`)).status).toBe(404);
    expect((await ctx.como(EMAIL).get(`/portal/alunos/${isabel.id}/quadro-honra-especial`)).status).toBe(404);
  });

  it('outra escola não vê o quadro; retirar tira-o do portal', async () => {
    const b = await ctx.como(B.director).get('/quadro-honra/especial');
    expect(b.body.quadro).toBeNull();
    expect((await ctx.como(B.director).get(`/quadro-honra/especial/fotografias/${graca.id}`)).status).toBe(422);

    expect((await ctx.como(A.director).post('/quadro-honra/especial/retirar')).body.publicado).toBe(false);
    expect((await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra-especial`)).body).toEqual({ publicado: false });
  });
});

describe('Quadro de honra especial: o subdirector pedagógico e a secretaria fazem exactamente o mesmo', () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64')}`;

  for (const [nome, quem] of [['subdirector pedagógico', A.subPedagogico], ['secretaria', A.secretaria]]) {
    it(`${nome}: abre, escolhe período e título, junta e tira fotografias, publica e retira`, async () => {
      const c = ctx.como(quem);
      expect((await c.get('/quadro-honra/especial')).status).toBe(200);
      const g = await c.put('/quadro-honra/especial').send({ periodo: 'ano', titulo: `Quadro de honra (${nome})` });
      expect(g.status, JSON.stringify(g.body)).toBe(200);
      expect(g.body.periodo).toBe('ano');
      expect((await c.put(`/quadro-honra/especial/fotografias/${graca.id}`).send({ imagem: jpeg })).status).toBe(200);
      expect((await c.get(`/quadro-honra/especial/fotografias/${graca.id}`)).body.imagem).toBe(jpeg);
      expect((await c.delete(`/quadro-honra/especial/fotografias/${graca.id}`)).body.fotografia).toBe(false);
      expect((await c.put(`/quadro-honra/especial/fotografias/${graca.id}`).send({ imagem: jpeg })).status).toBe(200);
      const p = await c.post('/quadro-honra/especial/publicar');
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      const portal = await ctx.como(EMAIL).get(`/portal/alunos/${graca.id}/quadro-honra-especial`);
      expect(portal.body).toMatchObject({ publicado: true, titulo: `Quadro de honra (${nome})`, periodo: 'ano' });
      expect(portal.body.alunos.map((x) => [x.aluno.nome, x.fotografia])).toEqual([['Graça Lukeny', true]]);
      expect((await c.post('/quadro-honra/especial/retirar')).body.publicado).toBe(false);
    });
  }
});
