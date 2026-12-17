import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe } from './contexto.js';

let ctx, turmaA7, base;
beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  base = await ctx.um(`SELECT ano_lectivo_id, classe_id FROM turmas WHERE id = $1`, [turmaA7]);
});

const dir = () => ctx.como(A.director);
const auditado = async (entidade, id) => (await ctx.um(
  `SELECT count(*)::int AS n FROM auditoria WHERE entidade = $1 AND entidade_id = $2 AND accao = 'apagar'`, [entidade, id])).n;

describe('Apagar o que se criou no painel do director', { timeout: 60000 }, () => {
  it('turma sem alunos: apaga-se com as atribuições e o horário; fica na auditoria', async () => {
    const t = (await dir().post('/turmas').send({ anoLectivo: base.ano_lectivo_id, classe: base.classe_id, nome: 'APG', turno: 'noite', capacidade: 30 })).body;
    const mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
    const prof = await ctx.um(`SELECT p.id FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id WHERE u.email = $1`, [A.adao]);
    await ctx.bd.query(`INSERT INTO atribuicoes (escola_id, turma_id, disciplina_id, professor_id) SELECT escola_id, $1, $2, $3 FROM turmas WHERE id = $1`, [t.id, mat, prof.id]);
    const r = await dir().delete(`/turmas/${t.id}`);
    expect(r.status).toBe(204);
    expect(await ctx.um(`SELECT id FROM turmas WHERE id = $1`, [t.id])).toBeUndefined();
    expect(await auditado('turma', t.id)).toBe(1);
  });

  it('turma com alunos: recusa e explica (e a turma continua lá)', async () => {
    const r = await dir().delete(`/turmas/${turmaA7}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/alunos matriculados.*Mude os alunos de outra turma/s);
    expect(await ctx.um(`SELECT id FROM turmas WHERE id = $1`, [turmaA7])).toBeDefined();
  });

  it('professor novo apaga-se; professor com turmas não; o director não se apaga a si próprio', async () => {
    const novo = (await dir().post('/utilizadores').send({ nome: 'Professor Por Apagar', perfil: 'professor' })).body.utilizador;
    expect((await dir().delete(`/utilizadores/${novo.id}`)).status).toBe(204);
    expect(await ctx.um(`SELECT id FROM utilizadores WHERE id = $1`, [novo.id])).toBeUndefined();
    const adao = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.adao]);
    const r = await dir().delete(`/utilizadores/${adao.id}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/dá aulas em \d+ turmas?/);
    const eu = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.director]);
    expect((await dir().delete(`/utilizadores/${eu.id}`)).status).toBe(422);
  });

  it('conta que já usou o sistema: recusa e sugere desactivar', async () => {
    const sec = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.secretaria]);
    await ctx.como(A.secretaria).post('/alunos').send({ nome: 'Aluno Da Secretaria', dataNascimento: '2012-01-01', sexo: 'F' });
    const r = await dir().delete(`/utilizadores/${sec.id}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/Desactive a conta/);
  });

  it('ano lectivo: o activo e o que tem turmas não se apagam; um novo sim', async () => {
    expect((await dir().delete(`/anos-lectivos/${base.ano_lectivo_id}`)).status).toBe(422);
    const tri = (n, i, f) => ({ numero: n, inicio: i, fim: f });
    const ano = (await dir().post('/anos-lectivos').send({ designacao: '2031/2032',
      trimestres: [tri(1, '2031-09-01', '2031-12-15'), tri(2, '2032-01-05', '2032-04-10'), tri(3, '2032-04-20', '2032-07-15')] })).body;
    expect((await dir().delete(`/anos-lectivos/${ano.id}`)).status).toBe(204);
    expect((await ctx.um(`SELECT count(*)::int AS n FROM trimestres WHERE ano_lectivo_id = $1`, [ano.id])).n).toBe(0);
  });

  it('classe com turmas não; classe nova sim, com o seu plano', async () => {
    const r = await dir().delete(`/classes/${base.classe_id}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/turmas?\. Apague as turmas desta classe primeiro/);
    const oferecidas = (await ctx.todos(`SELECT codigo FROM classes WHERE escola_id = (SELECT escola_id FROM turmas WHERE id = $1)`, [turmaA7])).map((c) => c.codigo);
    const codigo = ['1', '2', '3', '4', '5', '8', '10', '11', '12'].find((c) => !oferecidas.includes(c));
    const classe = (await dir().post('/classes').send({ codigo })).body;
    const lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
    await dir().post('/planos-curriculares').send({ classe: classe.id, disciplinas: [{ disciplina: lp }] });
    expect((await dir().delete(`/classes/${classe.id}`)).status).toBe(204);
    expect((await ctx.um(`SELECT count(*)::int AS n FROM planos_curriculares WHERE classe_id = $1`, [classe.id])).n).toBe(0);
  });

  it('disciplina num plano não; disciplina nova sim; curso novo sim', async () => {
    const lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
    const r = await dir().delete(`/disciplinas/${lp}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/planos curriculares/);
    const d = (await dir().post('/disciplinas').send({ nome: 'Disciplina Temporária', sigla: 'TMP' })).body;
    expect((await dir().delete(`/disciplinas/${d.id}`)).status).toBe(204);
    const c = (await dir().post('/cursos').send({ nome: 'Curso Temporário', sigla: 'CTMP', ramo: 'geral' })).body;
    expect((await dir().delete(`/cursos/${c.id}`)).status).toBe(204);
  });

  it('plano usado por turmas não se apaga', async () => {
    const plano = await ctx.um(`SELECT id FROM planos_curriculares WHERE classe_id = $1`, [base.classe_id]);
    const r = await dir().delete(`/planos-curriculares/${plano.id}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/usa-o|usam-no/);
  });

  it('preçário: rubrica sem cobranças apaga-se; com cobranças não', async () => {
    const r1 = (await dir().post('/financas/rubricas').send({ nome: 'Taxa Temporária', tipo: 'outro', valor: 100 })).body;
    expect((await dir().delete(`/financas/rubricas/${r1.id}`)).status).toBe(204);
    const r2 = (await dir().post('/financas/rubricas').send({ nome: 'Propina Apagar', tipo: 'propina', valor: 1000, meses: [9] })).body;
    await dir().post(`/financas/rubricas/${r2.id}/gerar`);
    const r = await dir().delete(`/financas/rubricas/${r2.id}`);
    expect(r.status).toBe(409);
    expect(r.body.mensagem).toMatch(/cobranças? gerada/);
  });

  it('permissões e isolamento: outra escola recebe 404; só apaga quem pode criar', async () => {
    expect((await ctx.como(B.director).delete(`/turmas/${turmaA7}`)).status).toBe(404);
    // a secretaria cria turmas, por isso também as pode apagar (aqui recusa porque tem alunos)
    expect((await ctx.como(A.secretaria).delete(`/turmas/${turmaA7}`)).status).toBe(409);
    expect((await ctx.como(A.secretaria).delete(`/disciplinas/${await disciplinaDe(ctx, 'LDA-101', 'LP')}`)).status).toBe(403);
    expect((await ctx.como(A.adao).delete(`/turmas/${turmaA7}`)).status).toBe(403);
    const sec = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.secretaria]);
    expect((await ctx.como(A.subPedagogico).delete(`/utilizadores/${sec.id}`)).status).toBe(403);
  });
});
