import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// Certificado da Formação Profissional Básica (DE 479/18, pág. 5037; migração 043): o I Ciclo técnico, 7.ª a 9.ª.
// As turmas técnicas do I Ciclo entram com o PR do I Ciclo técnico; aqui prova-se a prévia, o rascunho e o PDF.
let ctx;
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const ehPdf = (r) => r.status === 200 && r.headers['content-type'] === 'application/pdf' && r.body.subarray(0, 5).toString() === '%PDF-';

beforeAll(async () => { ctx = await criarContexto(); });

describe('Formação Profissional Básica', () => {
  it('a prévia pede o curso técnico do I Ciclo e a nota da prova de aptidão técnica', async () => {
    const graca = await alunoPorNome(ctx, 'Graça Lukeny');
    const r = await ctx.como(A.secretaria).get(`/alunos/${graca.id}/certificados/previa?ciclo=i_ciclo_tecnico`);
    expect(r.status).toBe(200);
    expect(r.body.classes.map((c) => c.codigo)).toEqual(['7', '8', '9']);
    expect(r.body.componentes.map((c) => c.nome)).toEqual(['Formação Geral', 'Formação Específica', 'Formação Técnica, Tecnológica e Prática']);
    expect(r.body.emFalta).toEqual(expect.arrayContaining([
      'curso do aluno (matrícula no sistema numa classe do I Ciclo)', 'nota da prova de aptidão técnica (PAT: nota do TFC)']));
    expect(r.body.completo).toBe(false);
  });

  it('sem os dados não emite (422), mas faz o rascunho, que se imprime', async () => {
    const graca = await alunoPorNome(ctx, 'Graça Lukeny');
    expect((await ctx.como(A.secretaria).post(`/alunos/${graca.id}/certificados`).send({ ciclo: 'i_ciclo_tecnico' })).status).toBe(422);
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/certificados`).send({ ciclo: 'i_ciclo_tecnico', rascunho: true });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: 'certificado', ciclo: 'i_ciclo_tecnico', rascunho: true });
    expect(ehPdf(await comoPdf(ctx.como(A.secretaria).get(`/documentos/${r.body.id}/pdf`)))).toBe(true);
  });

  it('recusa um ciclo que não existe', async () => {
    const graca = await alunoPorNome(ctx, 'Graça Lukeny');
    expect((await ctx.como(A.secretaria).get(`/alunos/${graca.id}/certificados/previa?ciclo=iii_ciclo`)).status).toBe(400);
  });
});
