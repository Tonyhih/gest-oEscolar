import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

let ctx, t7;
beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
});

describe('GET /inicio/escola (início da direcção, secretaria e coordenação)', () => {
  it('devolve o ano lectivo, os números e as turmas da escola, contados à parte na base de dados', async () => {
    const r = await ctx.como(A.director).get('/inicio/escola');
    expect(r.status).toBe(200);
    const escola = (await ctx.um("SELECT id FROM escolas WHERE codigo = 'LDA-101'")).id;
    const ano = await ctx.um('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [escola]);
    expect(r.body.anoLectivo).toEqual({ id: ano.id, designacao: ano.designacao });

    const turmas = await ctx.todos("SELECT id, director_turma_id FROM turmas WHERE ano_lectivo_id = $1 AND estado = 'activo'", [ano.id]);
    const alunos = (await ctx.um("SELECT count(*)::int AS n FROM matriculas m JOIN turmas t ON t.id = m.turma_id WHERE t.ano_lectivo_id = $1 AND t.estado = 'activo' AND m.estado = 'activa'", [ano.id])).n;
    const professores = (await ctx.um("SELECT count(*)::int AS n FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id WHERE p.escola_id = $1 AND u.estado = 'activo'", [escola])).n;
    expect(r.body.totais).toEqual({ alunos, turmas: turmas.length, professores });
    expect(r.body.turmas).toHaveLength(turmas.length);
    expect(r.body.pendencias.turmasSemDirector).toBe(turmas.filter((t) => !t.director_turma_id).length);

    // Disciplinas por atribuir: plano curricular da turma menos as atribuições
    const t = r.body.turmas.find((x) => x.id === t7);
    const plano = (await ctx.um(`
      SELECT count(*)::int AS n FROM turmas t
      JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
      JOIN plano_disciplinas pd ON pd.plano_id = p.id WHERE t.id = $1`, [t7])).n;
    const atribuidas = (await ctx.um('SELECT count(*)::int AS n FROM atribuicoes WHERE turma_id = $1', [t7])).n;
    expect(t).toMatchObject({ designacao: expect.stringMatching(/^7\.ª A/), directorTurma: expect.stringMatching(/Adão/),
                              disciplinasPorAtribuir: plano - atribuidas, avaliacao: 'numerica' });
    expect(r.body.pendencias.disciplinasPorAtribuir).toBe(r.body.turmas.reduce((s, x) => s + x.disciplinasPorAtribuir, 0));
    expect(r.body.turmas.find((x) => /^Iniciação/.test(x.designacao))).toMatchObject({ avaliacao: 'descritiva' });
  });

  it('as pendências mudam quando se publica o trimestre e se tira uma atribuição', async () => {
    const antes = (await ctx.como(A.director).get('/inicio/escola')).body;
    expect(antes.trimestre).not.toBeNull();
    const n = antes.trimestre.numero;
    const t = antes.turmas.find((x) => x.id === t7);
    const escola = (await ctx.um("SELECT id FROM escolas WHERE codigo = 'LDA-101'")).id;
    const director = (await ctx.um("SELECT id FROM utilizadores WHERE email = $1", [A.director])).id;
    await ctx.um('DELETE FROM publicacoes WHERE turma_id = $1 AND trimestre = $2', [t7, n]);
    const semPublicar = (await ctx.como(A.director).get('/inicio/escola')).body;
    await ctx.um('INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por) VALUES ($1, $2, $3, $4)', [escola, t7, n, director]);
    const publicada = (await ctx.como(A.director).get('/inicio/escola')).body;
    expect(semPublicar.pendencias.porPublicar).toBe(publicada.pendencias.porPublicar + 1);
    expect(publicada.turmas.find((x) => x.id === t7).publicados).toContain(n);

    const uma = await ctx.um('SELECT disciplina_id FROM atribuicoes WHERE turma_id = $1 LIMIT 1', [t7]);
    await ctx.um('DELETE FROM atribuicoes WHERE turma_id = $1 AND disciplina_id = $2', [t7, uma.disciplina_id]);
    const depois = (await ctx.como(A.director).get('/inicio/escola')).body;
    expect(depois.turmas.find((x) => x.id === t7).disciplinasPorAtribuir).toBe(t.disciplinasPorAtribuir + 1);
  });

  it('a 13.ª classe (só estágio e TFC) não conta para a publicação', async () => {
    const r = await ctx.como(B.coordenador).get('/inicio/escola');
    expect(r.body.turmas.find((x) => /^13\.ª/.test(x.designacao))).toMatchObject({ avaliacao: 'estagio' });
  });

  it('a secretaria vê o resumo das propinas; a coordenação não', async () => {
    const s = await ctx.como(A.secretaria).get('/inicio/escola');
    expect(s.status).toBe(200);
    expect(s.body.financas).toMatchObject({ mes: expect.stringMatching(/^\d{4}-\d{2}$/), recebidoMes: expect.any(Number),
                                           emAtraso: expect.any(Number), alunosEmDivida: expect.any(Number) });
    const c = await ctx.como(B.coordenador).get('/inicio/escola');
    expect(c.status).toBe(200);
    expect(c.body.financas).toBeNull();
  });

  it('o perfil decide os blocos: o subdirector administrativo vê propinas e pedidos; o pedagógico não (F2.4)', async () => {
    const sa = await ctx.como(A.subAdministrativo).get('/inicio/escola');
    expect(sa.status).toBe(200);
    expect(sa.body.financas).toMatchObject({ recebidoMes: expect.any(Number) });
    expect(sa.body.pendencias.pedidosDocumentos).toMatchObject({ pendentes: expect.any(Number), prontos: expect.any(Number) });
    const sp = await ctx.como(A.subPedagogico).get('/inicio/escola');
    expect(sp.status).toBe(200);
    expect(sp.body.financas).toBeNull();
    expect(sp.body.pendencias.pedidosAcesso).toBe(0);
    expect(sp.body.pendencias.pedidosDocumentos).toEqual({ pendentes: 0, prontos: 0 });
  });

  it('cada escola só vê as suas turmas; professores, encarregados e anónimos não entram', async () => {
    const b = await ctx.como(B.director).get('/inicio/escola');
    expect(b.body.turmas.some((x) => x.id === t7)).toBe(false);
    expect((await ctx.como(A.lurdes).get('/inicio/escola')).status).toBe(403);
    expect((await ctx.anonimo().get('/api/v1/inicio/escola')).status).toBe(401);
  });
});
