import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// Classe de exame do ensino geral (3.º trimestre só com MAC) e ensino técnico (CP1 e CP2)
let ctx, t9, mat, paula, t10b, t12b, matB;
beforeAll(async () => {
  ctx = await criarContexto();
  t9 = await turmaDe(ctx, 'LDA-101', '9');
  mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
  paula = await alunoPorNome(ctx, 'Paula Samakuva');
  t10b = await turmaDe(ctx, 'HBO-201', '10');
  t12b = await turmaDe(ctx, 'HBO-201', '12');
  matB = await disciplinaDe(ctx, 'HBO-201', 'MAT');
  // Abre o 3.º trimestre para lançar
  await ctx.um(`UPDATE trimestres SET aberto = true WHERE numero = 3 RETURNING numero`);
});

const notas = (turma, disciplina, t) => `/turmas/${turma}/disciplinas/${disciplina}/notas?trimestre=${t}`;

describe('Classe de exame do ensino geral: 3.º trimestre', () => {
  it('só conta o MAC: as provas enviadas não se guardam e a MT é o MAC', async () => {
    const r = await ctx.como(A.adao).put(notas(t9, mat, 3))
      .send([{ matricula: paula.matricula, ac: [16, 14, null, null, null], npp: 2, npt: 2 }]);
    expect(r.status).toBe(200);
    const l = r.body.find((x) => x.matricula === paula.matricula);
    expect(l).toMatchObject({ mac: 15, npp: null, npt: null, mt: 15 });
    // A grelha traz as MT dos 3 trimestres e a CAP = (MT1 + MT2 + MT3) / 3, para a PF e a CF
    expect(l.mts).toHaveLength(3);
    expect(l.cap).toBeCloseTo((l.mts[0] + l.mts[1] + 15) / 3, 10);
  });

  it('com a PF lançada, CF = CAP × 0,4 + PF × 0,6', async () => {
    expect((await ctx.como(A.adao).put(`/turmas/${t9}/disciplinas/${mat}/exame`).send([{ matricula: paula.matricula, exame: 10 }])).status).toBe(200);
    const l = (await ctx.como(A.adao).get(notas(t9, mat, 3))).body.find((x) => x.matricula === paula.matricula);
    expect(l.exame).toBe(10);
    expect(l.cf).toBeCloseTo(l.cap * 0.4 + 10 * 0.6, 10);
  });

  it('a prova de uma nota só com MAC não se corrige', async () => {
    const n = await ctx.um('SELECT id FROM notas WHERE matricula_id = $1 AND disciplina_id = $2 AND trimestre = 3', [paula.matricula, mat]);
    const r = await ctx.como(A.director).post(`/notas/${n.id}/correccoes`)
      .send({ campo: 'npp', valor: 12, justificacao: 'Tentativa de lançar a prova do professor' });
    expect(r.status).toBe(422);
  });

  it('a mini-pauta do 3.º trimestre sai em PDF', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t9}/disciplinas/${mat}/mini-pauta?trimestre=3`).buffer(true);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/pdf/);
  });
});

describe('Ensino técnico-profissional', () => {
  it('a turma diz que é do técnico', async () => {
    const r = await ctx.como(B.director).get(`/turmas/${t10b}`);
    expect(r.body.avaliacao).toMatchObject({ tecnico: true, ramo: 'tecnico_profissional' });
    expect((await ctx.como(A.director).get(`/turmas/${t9}`)).body.avaliacao).toMatchObject({ tecnico: false });
  });

  it('em todos os trimestres, mesmo no 3.º da classe de exame, MT = (MAC + CP1 + CP2) / 3', async () => {
    const aluno = await ctx.um(`SELECT m.id AS matricula FROM matriculas m WHERE m.turma_id = $1 LIMIT 1`, [t12b]);
    const r = await ctx.como(B.marta).put(notas(t12b, matB, 3))
      .send([{ matricula: aluno.matricula, ac: [12, null, null, null, null], npp: 15, npt: 9 }]);
    expect(r.status).toBe(200);
    expect(r.body.find((x) => x.matricula === aluno.matricula)).toMatchObject({ mac: 12, npp: 15, npt: 9, mt: 12 });
  });

  it('a mini-pauta final do técnico traz CP1 e CP2 de cada trimestre e a CAP na classe de exame', async () => {
    const r = await ctx.como(B.marta).get(`/turmas/${t12b}/disciplinas/${matB}/resultados`);
    expect(r.body).toMatchObject({ tecnico: true, classeDeExame: true, nomeMedia: 'CAP' });
    expect(r.body.linhas[0].trimestres[0]).toEqual({ mac: expect.any(Number), cpp: expect.any(Number), cp2: expect.any(Number), mt: expect.any(Number) });
    expect((await ctx.como(B.marta).get(`/turmas/${t10b}/disciplinas/${matB}/resultados`)).body).toMatchObject({ tecnico: true, nomeMedia: 'MF' });
  });
});
