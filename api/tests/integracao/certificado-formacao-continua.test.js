import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, alunoPorNome } from './contexto.js';

// Certificado de formação contínua pela API (migração 044): a secretaria escreve os módulos e as horas.
let ctx;
let aluno;
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const ehPdf = (r) => r.status === 200 && r.headers['content-type'] === 'application/pdf' && r.body.subarray(0, 5).toString() === '%PDF-';
const FORMACAO = {
  curso: 'Agregação Pedagógica em Ensino da Matemática', dataConclusao: '2026-07-15', horas: 480, creditos: 24,
  modulos: [{ nome: 'Prática Pedagógica', classificacao: 15 }, { nome: 'Complemento de Matemática', classificacao: 13 }],
};

beforeAll(async () => {
  ctx = await criarContexto();
  aluno = await alunoPorNome(ctx, 'Celeste Tchipa');
  await ctx.como(A.secretaria).patch(`/alunos/${aluno.id}`).send({
    nomePai: 'Pai Fictício', nomeMae: 'Mãe Fictícia', naturalidade: 'Luanda', municipioNaturalidade: 'Luanda', provinciaNaturalidade: 'Luanda',
    documento: { tipo: 'bi', numero: '000000000LA000' }, documentoEmissaoLocal: 'Luanda', documentoEmissaoData: '2024-03-01',
  });
});

describe('Formação contínua', () => {
  it('sem o curso e os módulos recusa (400)', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${aluno.id}/certificados`).send({ ciclo: 'formacao_continua' });
    expect(r.status).toBe(400);
    const sem = await ctx.como(A.secretaria).post(`/alunos/${aluno.id}/certificados`)
      .send({ ciclo: 'formacao_continua', formacao: { ...FORMACAO, modulos: [] } });
    expect(sem.status).toBe(400);
  });

  it('emite com número, guarda os módulos e a média, e imprime frente e verso', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${aluno.id}/certificados`)
      .send({ ciclo: 'formacao_continua', livroRegisto: '3', folhaRegisto: '12', formacao: FORMACAO });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: 'certificado', ciclo: 'formacao_continua', rascunho: false });
    const guardado = await ctx.um('SELECT dados FROM documentos WHERE id = $1', [r.body.id]);
    expect(guardado.dados.mediaGeral).toBe(14);
    expect(guardado.dados.formacao.modulos).toHaveLength(2);
    const pdf = await comoPdf(ctx.como(A.secretaria).get(`/documentos/${r.body.id}/pdf`));
    expect(ehPdf(pdf)).toBe(true);
    expect((pdf.body.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBe(2);
  });

  it('a prévia sem módulos diz o que falta; outra escola não vê o aluno', async () => {
    const r = await ctx.como(A.secretaria).get(`/alunos/${aluno.id}/certificados/previa?ciclo=formacao_continua`);
    expect(r.status).toBe(200);
    expect(r.body.emFalta).toEqual(['módulos e classificações da formação (escreva-os no formulário)']);
    expect((await ctx.como(B.secretaria).get(`/alunos/${aluno.id}/certificados/previa?ciclo=formacao_continua`)).status).toBe(404);
  });
});
