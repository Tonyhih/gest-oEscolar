import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

let ctx, t7;
beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
});

describe('GET /professores/eu (área do professor)', () => {
  it('devolve a ficha, as turmas com as disciplinas que lecciona e os totais', async () => {
    const r = await ctx.como(A.lurdes).get('/professores/eu');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nome: 'Lurdes Cambuta (fictícia)', numeroAgente: 'AG-1001', temFicha: true, escola: { nome: expect.any(String) } });
    const t = r.body.turmas.find((x) => x.id === t7);
    expect(t).toMatchObject({ designacao: expect.stringMatching(/^7\.ª A/), ehDirectorTurma: false, avaliacao: 'numerica', minimaAprovacao: 10,
                              classe: { codigo: '7', designacao: '7.ª classe', ordem: 7 } });
    expect(r.body.turmas.find((x) => /^Iniciação/.test(x.designacao))).toMatchObject({ avaliacao: 'descritiva' });
    expect(t.disciplinas.map((d) => d.sigla).sort()).toEqual(['GEO', 'HIS', 'LP']);
    expect(t.trimestres).toEqual([
      { numero: 1, estado: 'aberto' }, { numero: 2, estado: 'fechado' }, { numero: 3, estado: 'fechado' },
    ]);
    const siglas = new Set(r.body.turmas.flatMap((x) => x.disciplinas.map((d) => d.sigla)));
    expect(r.body.totais).toEqual({
      turmas: r.body.turmas.length,
      disciplinas: siglas.size,
      alunos: r.body.turmas.reduce((s, x) => s + x.totalAlunos, 0),
    });
  });

  it('o director de turma vê a turma que dirige marcada', async () => {
    const r = await ctx.como(A.adao).get('/professores/eu');
    expect(r.body.turmas.find((x) => x.id === t7)).toMatchObject({ ehDirectorTurma: true });
  });

  it('não mostra turmas de outra escola', async () => {
    const r = await ctx.como(B.rui).get('/professores/eu');
    expect(r.status).toBe(200);
    expect(r.body.turmas.some((x) => x.id === t7)).toBe(false);
  });

  it('só o professor tem acesso (403 para os outros perfis)', async () => {
    expect((await ctx.como(A.director).get('/professores/eu')).status).toBe(403);
    expect((await ctx.como(A.secretaria).get('/professores/eu')).status).toBe(403);
  });
});
