import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

// RF19: alterar ou retirar o director de turma de uma turma já criada.
let ctx;
let turmaA7, lurdes, adao, rui;
const professorPorEmail = (email) => ctx.um(`
  SELECT p.id FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id WHERE u.email = $1`, [email]).then((r) => r.id);

beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7'); // no seed é dirigida pelo Adão
  lurdes = await professorPorEmail(A.lurdes);
  adao = await professorPorEmail(A.adao);
  rui = await professorPorEmail(B.rui);
});

describe('Alterar o director de turma (RF19)', () => {
  it('a turma devolve o id e o nome do director de turma', async () => {
    const r = await ctx.como(A.director).get(`/turmas/${turmaA7}`);
    expect(r.status).toBe(200);
    expect(r.body.directorTurmaId).toBe(adao);
    expect(r.body.directorTurmaNome).toMatch(/Adão/);
  });

  it('o professor e o coordenador não podem alterar (403)', async () => {
    expect((await ctx.como(A.lurdes).patch(`/turmas/${turmaA7}`).send({ directorTurma: lurdes })).status).toBe(403);
    const t10 = await turmaDe(ctx, 'HBO-201', '10');
    expect((await ctx.como(B.coordenador).patch(`/turmas/${t10}`).send({ directorTurma: rui })).status).toBe(403);
  });

  it('recusa um professor de outra escola (404)', async () => {
    const r = await ctx.como(A.director).patch(`/turmas/${turmaA7}`).send({ directorTurma: rui });
    expect(r.status).toBe(404);
    expect(r.body.mensagem).toBe('Professor não encontrado.');
  });

  it('recusa um professor com a conta inactiva (422)', async () => {
    const u = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.lurdes]);
    await ctx.um(`UPDATE utilizadores SET estado = 'inactivo' WHERE id = $1`, [u.id]);
    const r = await ctx.como(A.director).patch(`/turmas/${turmaA7}`).send({ directorTurma: lurdes });
    await ctx.um(`UPDATE utilizadores SET estado = 'activo' WHERE id = $1`, [u.id]);
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/inactivo/);
  });

  it('o director altera; o novo director de turma ganha o acesso e o anterior perde-o', async () => {
    expect((await ctx.como(A.lurdes).get(`/turmas/${turmaA7}/faltas/resumo?trimestre=1`)).status).toBe(403);

    const r = await ctx.como(A.director).patch(`/turmas/${turmaA7}`).send({ directorTurma: lurdes });
    expect(r.status).toBe(200);
    expect(r.body.directorTurmaId).toBe(lurdes);
    expect(r.body.directorTurmaNome).toMatch(/Lurdes/);

    expect((await ctx.como(A.lurdes).get(`/turmas/${turmaA7}/faltas/resumo?trimestre=1`)).status).toBe(200);
    expect((await ctx.como(A.adao).get(`/turmas/${turmaA7}/faltas/resumo?trimestre=1`)).status).toBe(403);
  });

  it('a alteração fica na auditoria com o antes e o depois', async () => {
    const a = await ctx.um(`
      SELECT antes->>'directorTurmaId' AS antes, depois->>'directorTurmaId' AS depois FROM auditoria
      WHERE entidade = 'turma' AND entidade_id = $1 AND accao = 'actualizar' ORDER BY id DESC LIMIT 1`, [turmaA7]);
    expect(a).toEqual({ antes: adao, depois: lurdes });
  });

  it('a secretaria também pode alterar', async () => {
    const r = await ctx.como(A.secretaria).patch(`/turmas/${turmaA7}`).send({ directorTurma: adao });
    expect(r.status).toBe(200);
    expect(r.body.directorTurmaId).toBe(adao);
  });

  it('null retira o director de turma', async () => {
    const r = await ctx.como(A.director).patch(`/turmas/${turmaA7}`).send({ directorTurma: null });
    expect(r.status).toBe(200);
    expect(r.body.directorTurmaId).toBeNull();
    expect(r.body.directorTurmaNome).toBeNull();
    expect((await ctx.como(A.adao).get(`/turmas/${turmaA7}/faltas/resumo?trimestre=1`)).status).toBe(403);
  });

  it('ao criar uma turma também recusa um professor de outra escola', async () => {
    const base = await ctx.um(`SELECT ano_lectivo_id, classe_id FROM turmas WHERE id = $1`, [turmaA7]);
    const r = await ctx.como(A.director).post('/turmas').send({
      anoLectivo: base.ano_lectivo_id, classe: base.classe_id, nome: 'Z', turno: 'noite', capacidade: 30, directorTurma: rui,
    });
    expect(r.status).toBe(404);
  });
});
