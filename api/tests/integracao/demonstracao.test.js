import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, turmaDe, disciplinaDe, CAL } from './contexto.js';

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

  it('o Início do professor mostra o que falta lançar no trimestre aberto, com a data de fecho', async () => {
    const eu = (await ctx.como('prof.mat@dem301.test').get('/professores/eu')).body;
    expect(eu.pendentes).toEqual([{
      turma: { id: t7, designacao: '7.ª A – Manhã' }, disciplina: { id: mat, sigla: 'MAT', nome: 'Matemática' },
      trimestre: 1, fecha: CAL.trimestres[0][1], alunos: 40, comMedia: 1, emFalta: 39,
    }]);
  });

  it('um trimestre publicado deixa de aparecer no que falta lançar', async () => {
    const lp = await disciplinaDe(ctx, 'DEM-301', 'LP');
    const antes = (await ctx.como('prof.lp@dem301.test').get('/professores/eu')).body.pendentes;
    expect(antes.map((p) => p.disciplina.id)).toEqual([lp]);
    await ctx.um(`INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por)
                  SELECT t.escola_id, t.id, 1, u.id FROM turmas t JOIN utilizadores u ON u.email = 'director@dem301.test'
                  WHERE t.id = $1`, [t7]);
    expect((await ctx.como('prof.lp@dem301.test').get('/professores/eu')).body.pendentes).toEqual([]);
  });

  it('a pesquisa de alunos ignora acentos e maiúsculas, procura no processo e trata % como texto', async () => {
    const sec = ctx.como('secretaria@dem301.test');
    const comAcento = (await sec.get(`/alunos?pesquisa=${encodeURIComponent('Conceição')}`)).body;
    expect(comAcento.total).toBeGreaterThan(0);
    const semAcento = (await sec.get('/alunos?pesquisa=CONCEICAO')).body;
    expect(semAcento.total).toBe(comAcento.total);
    expect(semAcento.dados.every((a) => a.nome.includes('Conceição'))).toBe(true);
    const [primeiro] = (await sec.get('/alunos?limite=1')).body.dados;
    const porProcesso = (await sec.get(`/alunos?pesquisa=${encodeURIComponent(primeiro.numeroProcesso.toLowerCase())}`)).body;
    expect(porProcesso.dados.map((a) => a.id)).toContain(primeiro.id);
    expect(porProcesso.dados[0]).toMatchObject({ turma: '7.ª A' });
    expect((await sec.get('/alunos?pesquisa=%25')).body.total).toBe(0);
  });

  it('o filtro por turma dá só os alunos dessa turma, junta-se à pesquisa e cada aluno traz a sua turma', async () => {
    for (const email of ['secretaria@lda101.test', 'director@lda101.test']) {
      const c = ctx.como(email);
      const turmas = (await c.get('/turmas')).body;
      expect(turmas.length).toBeGreaterThan(1);
      const todos = (await c.get('/alunos?limite=100')).body.dados;
      for (const t of turmas) {
        const r = (await c.get(`/alunos?turma=${t.id}&limite=100`)).body;
        expect(r.total).toBe(t.totalAlunos);
        expect(r.dados.every((a) => a.turmaId === t.id)).toBe(true);
        expect(r.dados.map((a) => a.id)).toEqual(todos.filter((a) => a.turmaId === t.id).map((a) => a.id));
      }
      const graca = todos.find((a) => a.nome === 'Graça Lukeny');
      const outra = turmas.find((t) => t.id !== graca.turmaId);
      expect((await c.get(`/alunos?pesquisa=graca&turma=${graca.turmaId}`)).body.dados.map((a) => a.id)).toEqual([graca.id]);
      expect((await c.get(`/alunos?pesquisa=graca&turma=${outra.id}`)).body.total).toBe(0);
    }
  });

  it('a pesquisa encontra o nome pelas palavras, mesmo sem os nomes do meio e por outra ordem', async () => {
    const sec = ctx.como('secretaria@dem301.test');
    const [aluno] = (await sec.get('/alunos?limite=100')).body.dados.filter((a) => a.nome.split(' ').length >= 3);
    const partes = aluno.nome.split(' ');
    const primeiroEUltimo = `${partes[0]}  ${partes.at(-1)}`;
    for (const termo of [primeiroEUltimo, `${partes.at(-1)} ${partes[0]}`, primeiroEUltimo.toUpperCase()]) {
      const r = (await sec.get(`/alunos?pesquisa=${encodeURIComponent(termo)}`)).body;
      expect(r.dados.map((a) => a.id)).toContain(aluno.id);
    }
    expect((await sec.get(`/alunos?pesquisa=${encodeURIComponent(`${partes[0]} Inexistentezz`)}`)).body.total).toBe(0);
  });
});
