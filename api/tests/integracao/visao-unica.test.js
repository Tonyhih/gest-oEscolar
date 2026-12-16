import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

// Mapa geral, visão única: todas as disciplinas (do professor; o DT e a direcção vêem todas) com as MT dos 3 trimestres e a nota final.
// 7.ª A (Escola A): o Adão lecciona MAT e FIS; a Lurdes LP, HIS e GEO. MT iguais nos 3 trimestres no seed.
let ctx, t7, t9, tINI;
const lerPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
  t9 = await turmaDe(ctx, 'LDA-101', '9');
  tINI = await turmaDe(ctx, 'LDA-101', 'INI');
});

describe('Mapa geral: visão única', () => {
  it('o director de turma vê todas as disciplinas, com as 3 MT e a nota final de cada aluno', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t7}/visao-unica`);
    expect(r.status).toBe(200);
    expect(r.body.disciplinas.map((d) => d.sigla).sort()).toEqual(['FIS', 'GEO', 'HIS', 'LP', 'MAT']);
    expect(r.body).toMatchObject({ classeDeExame: false, nomeFinal: 'MFD', notaMinimaAprovacao: 10 });
    expect(r.body.linhas).toHaveLength(5);
    const mat = r.body.disciplinas.find((d) => d.sigla === 'MAT').id;
    const joaquim = r.body.linhas.find((l) => l.aluno.nome === 'Joaquim Muteka');
    expect(joaquim.notas[mat]).toEqual({ mts: [9, 9, 9], final: 9, votos: 0 });
    const graca = r.body.linhas.find((l) => l.aluno.nome === 'Graça Lukeny');
    expect(graca.notas[mat]).toMatchObject({ mts: [14, 14, 14], final: 14 });
    // Média da turma em cada coluna: 14, 12, 12, 9, 12 → 11,8
    expect(r.body.medias[mat]).toEqual({ mts: [11.8, 11.8, 11.8], final: 11.8 });
  });

  it('a direcção e o director de turma vêem todas as disciplinas do plano', async () => {
    const r = await ctx.como(A.director).get(`/turmas/${t7}/visao-unica`);
    expect(r.status).toBe(200);
    expect(r.body.disciplinas.map((d) => d.sigla).sort()).toEqual(['FIS', 'GEO', 'HIS', 'LP', 'MAT']);
    // A Lurdes só lecciona na 7.ª A (não a dirige): vê só as suas
    const l = await ctx.como(A.lurdes).get(`/turmas/${t7}/visao-unica`);
    expect(l.body.disciplinas.map((d) => d.sigla).sort()).toEqual(['GEO', 'HIS', 'LP']);
  });

  it('classe de exame: a nota final é a CF', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t9}/visao-unica`);
    expect(r.body).toMatchObject({ classeDeExame: true, nomeFinal: 'CF' });
    const mat = r.body.disciplinas.find((d) => d.sigla === 'MAT').id;
    // MFD 12, exame 9 → CF 10,2 → 10
    expect(r.body.linhas.find((l) => l.aluno.nome === 'Manuel Chissola').notas[mat].final).toBe(10);
    // Sem exame: CF por calcular
    expect(r.body.linhas.find((l) => l.aluno.nome === 'Paula Samakuva').notas[mat].final).toBeNull();
  });

  it('em PDF; outra escola 404; a Iniciação não tem notas numéricas', async () => {
    const r = await lerPdf(ctx.como(A.adao).get(`/turmas/${t7}/visao-unica/pdf`));
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await ctx.como(B.director).get(`/turmas/${t7}/visao-unica`)).status).toBe(404);
    expect((await ctx.como(A.lurdes).get(`/turmas/${tINI}/visao-unica`)).status).toBe(422);
  });
});
