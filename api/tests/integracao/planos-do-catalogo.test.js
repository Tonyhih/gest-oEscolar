import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, disciplinaDe } from './contexto.js';

// Planos curriculares a partir do catálogo nacional (migrações 040 e 041)
let ctx;
const linhasDaGrelha = (grelha) => grelha.disciplinas.map((d) => ({
  catalogo: d.codigo, cargaHorariaSemanal: d.cargaHorariaSemanal ?? undefined, componente: d.componente,
}));
const classeDe = async (email, codigo, ramo) => {
  const existente = (await ctx.como(email).get('/classes')).body.find((c) => c.codigo === codigo && c.ramo === ramo);
  if (existente) return existente;
  const r = await ctx.como(email).post('/classes').send({ codigo, ramo });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};

beforeAll(async () => { ctx = await criarContexto(); }, 60000);

describe('Catálogo nacional na API', () => {
  it('lista os cursos do catálogo, com as classes de cada um e se a fonte é oficial', async () => {
    const r = await ctx.como(B.director).get('/catalogo/cursos');
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(58);
    const informatica = r.body.find((c) => c.codigo === 'c018');
    expect(informatica).toMatchObject({ nome: 'Técnico de Informática', ramo: 'tecnico_profissional', comCurso: true, cursoDaEscola: null });
    expect(informatica.classes.map((c) => c.classe)).toEqual(['10', '11', '12', '13']);
    expect(informatica.classes[0].oficial).toBe(false);
  });

  it('mostra a grelha de uma classe, com a disciplina da escola que corresponde a cada linha', async () => {
    const r = await ctx.como(B.director).get('/catalogo/cursos/c018/classes/11');
    expect(r.status).toBe(200);
    expect(r.body.fonte.oficial).toBe(false);
    const lp = r.body.disciplinas.find((d) => d.nome === 'Língua Portuguesa');
    expect(lp.disciplinaDaEscola).toBe(await disciplinaDe(ctx, 'HBO-201', 'LP'));
    expect(r.body.disciplinas.reduce((t, d) => t + (d.cargaHorariaSemanal ?? 0), 0)).toBe(32);
    expect((await ctx.como(B.director).get('/catalogo/cursos/c018/classes/7')).status).toBe(404);
    expect((await ctx.como(B.director).get('/catalogo/cursos/x;drop/classes/7')).status).toBe(400);
  });

  it('grava o plano do curso: reutiliza o curso e as disciplinas com o mesmo nome e cria as que faltam', async () => {
    const classe = await classeDe(B.director, '11', 'tecnico_profissional');
    const grelha = (await ctx.como(B.director).get('/catalogo/cursos/c018/classes/11')).body;
    const r = await ctx.como(B.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c018', disciplinas: linhasDaGrelha(grelha) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const cursoTi = await ctx.um(`SELECT c.id, c.catalogo_curso FROM cursos c JOIN escolas e ON e.id = c.escola_id
                                  WHERE e.codigo = 'HBO-201' AND c.sigla = 'TI'`);
    expect(r.body.curso).toBe(cursoTi.id);
    expect(cursoTi.catalogo_curso).toBe('c018');
    expect(r.body.disciplinas).toHaveLength(grelha.disciplinas.length);
    expect(r.body.disciplinas.find((d) => d.nome === 'Língua Portuguesa').disciplina).toBe(await disciplinaDe(ctx, 'HBO-201', 'LP'));
    // As novas ficam ligadas ao catálogo; a auditoria regista o plano, as disciplinas e a ligação do curso
    const ligadas = await ctx.um(`SELECT count(*)::int AS n FROM disciplinas d JOIN escolas e ON e.id = d.escola_id
                                  WHERE e.codigo = 'HBO-201' AND d.catalogo_disciplina IS NOT NULL`);
    expect(ligadas.n).toBe(grelha.disciplinas.length);
    const accoes = (await ctx.todos(`SELECT DISTINCT entidade, accao FROM auditoria WHERE accao LIKE '%catalogo%' ORDER BY 1, 2`))
      .map((a) => `${a.entidade}:${a.accao}`);
    expect(accoes).toEqual(expect.arrayContaining(['curso:ligar_ao_catalogo', 'disciplina:criar_do_catalogo', 'disciplina:ligar_ao_catalogo',
      'plano_curricular:criar_do_catalogo']));

    // Gravar outra vez substitui o mesmo plano, sem duplicar disciplinas
    const antes = await ctx.um('SELECT count(*)::int AS n FROM disciplinas');
    const outra = await ctx.como(B.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c018', disciplinas: linhasDaGrelha(grelha).slice(0, 5) });
    expect(outra.status).toBe(200);
    expect(outra.body.id).toBe(r.body.id);
    expect(outra.body.disciplinas).toHaveLength(5);
    expect(await ctx.um('SELECT count(*)::int AS n FROM disciplinas')).toEqual(antes);
  });

  it('cria o curso que a escola ainda não tem, com a sigla sugerida, e passa a mostrá-lo no catálogo', async () => {
    const classe = await classeDe(A.director, '10', 'tecnico_profissional');
    const grelha = (await ctx.como(A.director).get('/catalogo/cursos/c001/classes/10')).body;
    const r = await ctx.como(A.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c001', disciplinas: linhasDaGrelha(grelha) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const curso = (await ctx.como(A.director).get('/cursos')).body.find((c) => c.id === r.body.curso);
    expect(curso).toMatchObject({ nome: 'Técnico de Contabilidade', sigla: 'CON', ramo: 'tecnico_profissional', catalogoCurso: 'c001' });
    const noCatalogo = (await ctx.como(A.director).get('/catalogo/cursos')).body.find((c) => c.codigo === 'c001');
    expect(noCatalogo.cursoDaEscola).toBe(curso.id);
    // A outra escola não vê este curso
    expect((await ctx.como(B.director).get('/catalogo/cursos')).body.find((c) => c.codigo === 'c001').cursoDaEscola).toBeNull();
  });

  it('o Primário fica sem curso: substitui o plano da classe', async () => {
    const classe = (await ctx.como(A.director).get('/classes')).body.find((c) => c.codigo === '6');
    const grelha = (await ctx.como(A.director).get('/catalogo/cursos/c043/classes/6')).body;
    const r = await ctx.como(A.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c043', disciplinas: linhasDaGrelha(grelha) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.curso).toBeNull();
    const planos = await ctx.todos('SELECT id FROM planos_curriculares WHERE classe_id = $1', [classe.id]);
    expect(planos).toEqual([{ id: r.body.id }]);
  });

  it('recusa um curso de outro ramo, uma disciplina de outra escola e linhas mal feitas', async () => {
    const classe = await classeDe(B.director, '11', 'tecnico_profissional');
    const geral = await ctx.como(B.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c036', disciplinas: [{ catalogo: 'd001' }] });
    expect(geral.status).toBe(422);
    const deOutra = await ctx.como(B.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c018', disciplinas: [{ disciplina: await disciplinaDe(ctx, 'LDA-101', 'MAT') }] });
    expect(deOutra.status).toBe(422);
    const ambas = await ctx.como(B.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c018', disciplinas: [{ catalogo: 'd001', disciplina: await disciplinaDe(ctx, 'HBO-201', 'LP') }] });
    expect(ambas.status).toBe(400);
    const repetida = await ctx.como(B.director).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c018', disciplinas: [{ catalogo: 'd001' }, { disciplina: await disciplinaDe(ctx, 'HBO-201', 'LP') }] });
    expect(repetida.status).toBe(422);
  });

  it('a secretaria lê o catálogo mas não grava planos', async () => {
    expect((await ctx.como(B.secretaria).get('/catalogo/cursos')).status).toBe(200);
    const classe = await classeDe(B.director, '11', 'tecnico_profissional');
    const r = await ctx.como(B.secretaria).post('/planos-curriculares/do-catalogo')
      .send({ classe: classe.id, catalogoCurso: 'c018', disciplinas: [{ catalogo: 'd001' }] });
    expect(r.status).toBe(403);
  });
});
