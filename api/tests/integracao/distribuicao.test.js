import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

let ctx;
beforeAll(async () => { ctx = await criarContexto(); });

describe('Painel «Distribuição»: professores por disciplina e turma', { timeout: 60000 }, () => {
  it('o director vê as turmas do ano activo com o plano, a carga horária e o professor de cada disciplina', async () => {
    const r = await ctx.como(A.director).get('/distribuicao');
    expect(r.status).toBe(200);
    const turma7 = await turmaDe(ctx, 'LDA-101', '7');
    const t = r.body.turmas.find((x) => x.id === turma7);
    expect(t).toBeDefined();
    const mat = t.disciplinas.find((d) => d.sigla === 'MAT');
    expect(mat).toMatchObject({ nome: expect.any(String), professor: expect.any(String) });
    expect(Object.keys(mat)).toEqual(expect.arrayContaining(['carga', 'chave']));
    // Sem turmas de avaliação descritiva (Iniciação) nem de estágio
    expect(r.body.turmas.some((x) => /Inicia/.test(x.designacao))).toBe(false);
    const adao = r.body.professores.find((p) => p.nome.startsWith('Adão'));
    expect(adao.disciplinas).toContain(mat.id);
    expect(mat.professor).toBe(adao.id);
  });

  it('o que se grava turma a turma aparece no painel', async () => {
    const turma7 = await turmaDe(ctx, 'LDA-101', '7');
    const antes = (await ctx.como(A.director).get('/distribuicao')).body;
    const t = antes.turmas.find((x) => x.id === turma7);
    const lurdes = antes.professores.find((p) => p.nome.startsWith('Lurdes'));
    const lista = t.disciplinas.filter((d) => d.professor).map((d) => ({ disciplina: d.id, professor: d.sigla === 'MAT' ? lurdes.id : d.professor }));
    expect((await ctx.como(A.subPedagogico).put(`/turmas/${turma7}/atribuicoes`).send(lista)).status).toBe(200);
    const depois = (await ctx.como(A.subPedagogico).get('/distribuicao')).body;
    expect(depois.turmas.find((x) => x.id === turma7).disciplinas.find((d) => d.sigla === 'MAT').professor).toBe(lurdes.id);
  });

  it('perfis: o subdirector pedagógico e o coordenador entram; a secretaria, o SA e o professor não', async () => {
    expect((await ctx.como(A.subPedagogico).get('/distribuicao')).status).toBe(200);
    const coord = await ctx.como(B.coordenador).get('/distribuicao');
    expect(coord.status).toBe(200);
    const cursosCoord = (await ctx.um(`SELECT count(*)::int AS n FROM cursos c JOIN utilizadores u ON u.id = c.coordenador_id WHERE u.email = $1`, [B.coordenador])).n;
    if (cursosCoord) expect(coord.body.turmas.every((t) => t.cursoId)).toBe(true);
    for (const quem of [A.secretaria, A.subAdministrativo, A.adao]) {
      expect((await ctx.como(quem).get('/distribuicao')).status).toBe(403);
    }
  });

  it('cada escola vê só os seus professores', async () => {
    const r = (await ctx.como(B.director).get('/distribuicao')).body;
    expect(r.professores.some((p) => p.nome.startsWith('Adão'))).toBe(false);
  });
});
