import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, turmaDe, disciplinaDe } from './contexto.js';

// Escola de demonstração (só na API em memória e no seed de desenvolvimento):
// 7.ª A com 40 alunos e 12 disciplinas, cada uma com o seu professor.
let ctx, t7, mat;
beforeAll(async () => {
  ctx = await criarContexto({ demonstracao: true });
  t7 = await turmaDe(ctx, 'DEM-301', '7');
  mat = await disciplinaDe(ctx, 'DEM-301', 'MAT');
});

describe('Escola de demonstração', () => {
  it('a 7.ª A tem 40 alunos e 12 disciplinas, cada uma com um professor diferente', async () => {
    const r = await ctx.como('director@dem301.test').get(`/turmas/${t7}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ designacao: '7.ª A – Manhã', totalAlunos: 40 });
    const atrib = (await ctx.como('director@dem301.test').get(`/turmas/${t7}/atribuicoes`)).body;
    expect(atrib).toHaveLength(12);
    expect(new Set(atrib.map((a) => a.professor)).size).toBe(12);
  });

  it('o professor de Matemática só vê a sua disciplina e a grelha tem os 40 alunos sem notas', async () => {
    const eu = (await ctx.como('prof.mat@dem301.test').get('/professores/eu')).body;
    expect(eu.turmas).toHaveLength(1);
    expect(eu.turmas[0]).toMatchObject({ id: t7, classe: { codigo: '7' }, totalAlunos: 40 });
    expect(eu.turmas[0].disciplinas.map((d) => d.sigla)).toEqual(['MAT']);
    const g = await ctx.como('prof.mat@dem301.test').get(`/turmas/${t7}/disciplinas/${mat}/notas?trimestre=1`);
    expect(g.status).toBe(200);
    expect(g.body).toHaveLength(40);
    expect(g.body.every((l) => l.mt === null)).toBe(true);
  });

  it('só o professor de Matemática lança as notas de Matemática', async () => {
    const [l] = (await ctx.como('prof.mat@dem301.test').get(`/turmas/${t7}/disciplinas/${mat}/notas?trimestre=1`)).body;
    const corpo = [{ matricula: l.matricula, ac: [12, 14, null, null, null], npp: 13, npt: 11 }];
    const ok = await ctx.como('prof.mat@dem301.test').put(`/turmas/${t7}/disciplinas/${mat}/notas?trimestre=1`).send(corpo);
    expect(ok.status).toBe(200);
    expect(ok.body.find((x) => x.matricula === l.matricula)).toMatchObject({ npp: 13, npt: 11 });
    const outro = await ctx.como('prof.lp@dem301.test').put(`/turmas/${t7}/disciplinas/${mat}/notas?trimestre=1`).send(corpo);
    expect(outro.status).toBe(403);
  });
});
