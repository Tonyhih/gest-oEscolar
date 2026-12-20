import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// M4: os trimestres abrem e fecham sozinhos pelas datas; a direcção só mexe para prolongar o prazo,
// da escola ou de uma turma
let ctx, anoId, turmaA7, turmaA6, lp, graca;
const dia = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const notas = (turma, t) => `/turmas/${turma}/disciplinas/${lp}/notas?trimestre=${t}`;
const anos = async () => (await ctx.como(A.director).get('/anos-lectivos')).body;
const doAno = async () => (await anos()).find((a) => a.id === anoId);
const comTrimestres = (a, f) => a.trimestres.map((t) => ({ numero: t.numero, inicio: t.inicio.slice(0, 10), fim: t.fim.slice(0, 10), aberto: t.abertoManual, ...f(t) }));

beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  turmaA6 = await turmaDe(ctx, 'LDA-101', '6');
  lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  anoId = (await anos()).find((a) => a.activo).id;
});

describe('Trimestres pelas datas', () => {
  it('os anos que já existiam continuam à mão; um ano novo começa pelas datas', async () => {
    expect((await doAno()).trimestresPelasDatas).toBe(false);
    const novo = await ctx.como(A.director).post('/anos-lectivos').send({ designacao: '2099/2100', trimestres: [
      { numero: 1, inicio: '2099-09-01', fim: '2099-12-18' }, { numero: 2, inicio: '2100-01-04', fim: '2100-04-02' },
      { numero: 3, inicio: '2100-04-12', fim: '2100-07-16' }] });
    expect(novo.status).toBe(201);
    expect(novo.body.trimestresPelasDatas).toBe(true);
    expect(novo.body.trimestres.every((t) => t.aberto === false)).toBe(true); // ainda não começaram
  });

  it('pelas datas: o trimestre que contém hoje fica aberto e os outros fechados, sem o interruptor', async () => {
    const a = await doAno();
    // O 2.º trimestre passa a ter hoje lá dentro; o 1.º acabou ontem; o interruptor manual fica ao contrário
    const r = await ctx.como(A.director).patch(`/anos-lectivos/${anoId}`).send({ trimestresPelasDatas: true, trimestres: [
      { numero: 1, inicio: dia(-120), fim: dia(-1), aberto: true },
      { numero: 2, inicio: dia(0), fim: dia(60), aberto: false },
      { numero: 3, inicio: dia(70), fim: dia(150), aberto: false }] });
    expect(r.status).toBe(200);
    expect(r.body.trimestres.map((t) => t.aberto)).toEqual([false, true, false]);
    expect(a.trimestresPelasDatas).toBe(false);
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, 1)).send([{ matricula: graca.matricula, npp: 12 }])).status).toBe(422);
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, 2)).send([{ matricula: graca.matricula, ac: [12, null, null, null, null] }])).status).toBe(200);
  });

  it('prolongar o prazo da escola reabre o trimestre que acabou', async () => {
    const r = await ctx.como(A.director).patch(`/anos-lectivos/${anoId}`)
      .send({ trimestres: comTrimestres(await doAno(), (t) => (t.numero === 1 ? { prolongadoAte: dia(5) } : {})) });
    expect(r.status).toBe(200);
    expect(r.body.trimestres[0]).toMatchObject({ aberto: true });
    expect(r.body.trimestres[0].prolongadoAte.slice(0, 10)).toBe(dia(5));
    // Sem prolongadoAte no pedido, o prazo fica como estava
    const outra = await ctx.como(A.director).patch(`/anos-lectivos/${anoId}`).send({ trimestres: comTrimestres(await doAno(), () => ({})) });
    expect(outra.body.trimestres[0].aberto).toBe(true);
    const tirar = await ctx.como(A.director).patch(`/anos-lectivos/${anoId}`)
      .send({ trimestres: comTrimestres(await doAno(), (t) => (t.numero === 1 ? { prolongadoAte: null } : {})) });
    expect(tirar.body.trimestres[0].aberto).toBe(false);
  });

  it('prolongar o prazo de uma turma: só essa turma lança, e fica na auditoria', async () => {
    expect((await ctx.como(A.lurdes).put(`/turmas/${turmaA7}/trimestres/1/prolongamento`).send({ ate: dia(3) })).status).toBe(403);
    const r = await ctx.como(A.director).put(`/turmas/${turmaA7}/trimestres/1/prolongamento`).send({ ate: dia(3) });
    expect(r.status).toBe(200);
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, 1)).send([{ matricula: graca.matricula, npp: 12 }])).status).toBe(200);
    const celeste = await alunoPorNome(ctx, 'Celeste Tchipa');
    expect((await ctx.como(A.lurdes).put(notas(turmaA6, 1)).send([{ matricula: celeste.matricula, npp: 8 }])).status).toBe(422);
    const lista = await ctx.como(A.director).get(`/anos-lectivos/${anoId}/prolongamentos`);
    expect(lista.body).toEqual([expect.objectContaining({ turma: turmaA7, trimestre: 1 })]);
    const aud = await ctx.como(A.director).get(`/auditoria?turma=${turmaA7}&limite=100`);
    expect(aud.body.dados.some((x) => x.accao === 'prolongar_trimestre')).toBe(true);
    // Tirar o prolongamento volta a fechar
    expect((await ctx.como(A.director).put(`/turmas/${turmaA7}/trimestres/1/prolongamento`).send({ ate: null })).status).toBe(200);
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, 1)).send([{ matricula: graca.matricula, npp: 13 }])).status).toBe(422);
  });

  it('de volta à mão: vale outra vez o interruptor', async () => {
    const r = await ctx.como(A.director).patch(`/anos-lectivos/${anoId}`)
      .send({ trimestresPelasDatas: false, trimestres: comTrimestres(await doAno(), (t) => ({ aberto: t.numero === 3 })) });
    expect(r.body.trimestres.map((t) => t.aberto)).toEqual([false, false, true]);
  });
});
