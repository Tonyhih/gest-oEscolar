import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe } from './contexto.js';

// A1: a direcção pedagógica publica o trimestre de várias turmas de uma vez, com as regras da publicação de uma
let ctx, turmaA7, turmaA9;
beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  turmaA9 = await turmaDe(ctx, 'LDA-101', '9');
  // A 9.ª A fica com um aluno sem notas: não se pode publicar
  const nova = await ctx.como(A.secretaria).post('/alunos').send({ nome: 'Aluno Sem Notas Lote', dataNascimento: '2011-02-02', sexo: 'M' });
  expect((await ctx.como(A.secretaria).post('/matriculas').send({ aluno: nova.body.id, turma: turmaA9 })).status).toBe(201);
});

describe('Publicar várias turmas de uma vez', () => {
  it('só a direcção pedagógica', async () => {
    expect((await ctx.como(A.adao).post('/trimestres/1/publicar').send({ turmas: [turmaA7] })).status).toBe(403);
    expect((await ctx.como(A.secretaria).post('/trimestres/1/publicar').send({ turmas: [turmaA7] })).status).toBe(403);
    expect((await ctx.como(A.director).post('/trimestres/1/publicar').send({ turmas: [] })).status).toBe(400);
  });

  it('publica as turmas prontas e devolve as que falharam, com o motivo', async () => {
    const r = await ctx.como(A.director).post('/trimestres/1/publicar').send({ turmas: [turmaA7, turmaA9, turmaA7] });
    expect(r.status).toBe(200);
    expect(r.body.publicadas).toEqual([turmaA7]);
    expect(r.body.falhadas).toHaveLength(1);
    expect(r.body.falhadas[0]).toMatchObject({ turma: turmaA9 });
    expect(r.body.falhadas[0].motivo).toMatch(/Faltam \d+ notas/);
  });

  it('cada publicação fica na auditoria e uma turma já publicada volta como falhada', async () => {
    const aud = await ctx.como(A.director).get(`/auditoria?turma=${turmaA7}&limite=100`);
    expect(aud.body.dados.filter((x) => x.accao === 'publicar')).toHaveLength(1);
    const outra = await ctx.como(A.director).post('/trimestres/1/publicar').send({ turmas: [turmaA7] });
    expect(outra.status).toBe(200);
    expect(outra.body.publicadas).toEqual([]);
    expect(outra.body.falhadas[0].motivo).toMatch(/já foi publicado/);
  });
});
