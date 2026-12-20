import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// RF39: o director filtra a auditoria por pessoa e por turma (análise do painel do director, B4)
let ctx, turmaA7, turmaA6, mat, graca, director, lurdes;
beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  turmaA6 = await turmaDe(ctx, 'LDA-101', '6');
  mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  director = (await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.director])).id;
  lurdes = (await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.lurdes])).id;
  const r = await ctx.como(A.director).put(`/turmas/${turmaA7}/disciplinas/${mat}/notas?trimestre=1`)
    .send([{ matricula: graca.matricula, ac: [12, null, null, null, null] }]);
  expect(r.status).toBe(200);
});

describe('Auditoria: filtros por pessoa e por turma', () => {
  it('por turma: só os registos dessa turma', async () => {
    const r = await ctx.como(A.director).get(`/auditoria?turma=${turmaA7}&limite=100`);
    expect(r.status).toBe(200);
    expect(r.body.dados.some((x) => x.accao === 'lancar_director')).toBe(true);
    const outra = await ctx.como(A.director).get(`/auditoria?turma=${turmaA6}&limite=100`);
    expect(outra.status).toBe(200);
    expect(outra.body.dados.some((x) => x.accao === 'lancar_director' && x.depois?.disciplina === mat)).toBe(false);
  });

  it('por pessoa: só o que essa pessoa fez', async () => {
    const r = await ctx.como(A.director).get(`/auditoria?utilizador=${director}&limite=100`);
    expect(r.status).toBe(200);
    expect(r.body.dados.length).toBeGreaterThan(0);
    const nomeDirector = r.body.dados[0].utilizador;
    expect(r.body.dados.every((x) => x.utilizador === nomeDirector)).toBe(true);
    const daLurdes = await ctx.como(A.director).get(`/auditoria?utilizador=${lurdes}&turma=${turmaA7}&limite=100`);
    expect(daLurdes.body.dados.some((x) => x.accao === 'lancar_director')).toBe(false);
  });

  it('o tipo «Conselho de notas» é aceite e a turma tem de ser um id válido', async () => {
    expect((await ctx.como(A.director).get('/auditoria?entidade=conselho_notas')).status).toBe(200);
    expect((await ctx.como(A.director).get('/auditoria?turma=abc')).status).toBe(400);
  });
});
