import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// Ranking da turma: média das MT de todas as disciplinas no trimestre, da maior para a menor.
let ctx, t7, lp, mat, graca;

/** Ranking esperado, calculado aqui a partir das notas guardadas (posições com empates: 1, 1, 3...). */
async function esperado(trimestre) {
  const linhas = await ctx.todos(`
    SELECT a.nome, n.mt FROM notas n JOIN matriculas m ON m.id = n.matricula_id JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 AND m.estado = 'activa' AND n.trimestre = $2 AND n.mt IS NOT NULL`, [t7, trimestre]);
  const porAluno = new Map();
  for (const l of linhas) porAluno.set(l.nome, [...(porAluno.get(l.nome) ?? []), Number(l.mt)]);
  const lista = [...porAluno].map(([nome, mts]) => ({ nome, media: Math.round((mts.reduce((s, v) => s + v, 0) / mts.length) * 100) / 100, n: mts.length }))
    .sort((a, b) => b.media - a.media || a.nome.localeCompare(b.nome));
  let pos = 0;
  return lista.map((x, i) => [(i === 0 || x.media !== lista[i - 1].media) ? (pos = i + 1) : pos, x.nome, x.media, x.n]);
}

beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
  lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
  mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  await ctx.bd.query(`UPDATE trimestres SET aberto = true
    WHERE ano_lectivo_id = (SELECT ano_lectivo_id FROM turmas WHERE id = $1)`, [t7]);
});

describe('GET /turmas/:id/ranking', () => {
  it('ordena pela média das MT de todas as disciplinas (empates na mesma posição)', async () => {
    const r = await ctx.como(A.lurdes).get(`/turmas/${t7}/ranking?trimestre=1`);
    expect(r.status).toBe(200);
    expect(r.body.trimestre).toBe(1);
    expect(r.body.alunos.length).toBeGreaterThan(1);
    expect(r.body.alunos.map((x) => [x.posicao, x.aluno.nome, x.media, x.disciplinas])).toEqual(await esperado(1));
  });

  it('acompanha as notas lançadas: a Graça com 20 a LP e MAT sobe ao 1.º lugar', async () => {
    for (const [quem, disc] of [[A.lurdes, lp], [A.adao, mat]]) {
      const r = await ctx.como(quem).put(`/turmas/${t7}/disciplinas/${disc}/notas?trimestre=2`)
        .send([{ matricula: graca.matricula, ac: [20, 20, 20, 20, 20], npp: 20, npt: 20 }]);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    const r = await ctx.como(A.adao).get(`/turmas/${t7}/ranking?trimestre=2`);
    expect(r.body.alunos[0]).toMatchObject({ posicao: 1, aluno: { nome: 'Graça Lukeny' } });
    expect(r.body.alunos.map((x) => [x.posicao, x.aluno.nome, x.media, x.disciplinas])).toEqual(await esperado(2));
  });

  it('sem trimestre, usa o último com notas', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t7}/ranking`);
    expect(r.body.trimestre).toBe(Math.max(...r.body.trimestresComNotas));
  });

  it('a direcção vê; outra escola não chega à turma (404); trimestre inválido (400)', async () => {
    expect((await ctx.como(A.director).get(`/turmas/${t7}/ranking`)).status).toBe(200);
    expect((await ctx.como(B.director).get(`/turmas/${t7}/ranking`)).status).toBe(404);
    expect((await ctx.como(A.director).get(`/turmas/${t7}/ranking?trimestre=4`)).status).toBe(400);
  });
});
