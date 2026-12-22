import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, alunoPorNome } from './contexto.js';
import { semEspacos, textoPdf } from '../unit/apoio/textoPdf.js';

// Declarações de conclusão e de transferência (migração 045) e o texto novo da de frequência (modelo 2).
let ctx, graca;
const ANO = new Date().getFullYear();
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny'); // 7.ª A
});

describe('Declaração de frequência (modelo 2)', () => {
  it('diz a classe, a turma e o turno', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/declaracoes`).send({ tipo: 'frequencia' });
    expect(r.status).toBe(201);
    const guardado = await ctx.um('SELECT dados FROM documentos WHERE id = $1', [r.body.id]);
    expect(guardado.dados).toMatchObject({ modelo: 2, matricula: { classe: '7', curso: null } });
    const t = semEspacos(textoPdf((await comoPdf(ctx.como(A.secretaria).get(`/documentos/${r.body.id}/pdf`))).body));
    expect(t).toContain(semEspacos('a 7.ª classe, turma 7.ª A'));
  });
});

describe('Declaração de conclusão', () => {
  it('antes do fim do ano lectivo → 422', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/declaracoes`).send({ tipo: 'conclusao' });
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/ainda não terminou/);
  });
});

describe('Declaração de transferência', () => {
  it('pede a escola de destino', async () => {
    expect((await ctx.como(A.secretaria).post(`/alunos/${graca.id}/declaracoes`).send({ tipo: 'transferencia' })).status).toBe(400);
  });

  it('emite com numeração própria, a escola de destino, as disciplinas e as faltas', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/declaracoes`)
      .send({ tipo: 'transferencia', escolaDestino: 'Complexo Escolar do Cazenga', dataSaida: `${ANO}-12-01` });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: 'declaracao_transferencia', numeroTexto: `1/${ANO}` });
    const { dados } = await ctx.um('SELECT dados FROM documentos WHERE id = $1', [r.body.id]);
    expect(dados.transferencia).toMatchObject({ escolaDestino: 'Complexo Escolar do Cazenga', dataSaida: `${ANO}-12-01`, comNotas: true });
    expect(dados.transferencia.linhas.length).toBeGreaterThan(0);
    const pdf = await comoPdf(ctx.como(A.secretaria).get(`/documentos/${r.body.id}/pdf`));
    expect(pdf.headers['content-disposition']).toContain(`declaracao-transferencia-1-${ANO}.pdf`);
    const t = semEspacos(textoPdf(pdf.body));
    expect(t).toContain(semEspacos('DECLARAÇÃO DE TRANSFERÊNCIA'));
    expect(t).toContain(semEspacos('e pediu transferência para Complexo Escolar do Cazenga'));
    expect(t).toContain('Faltas');
  });

  it('outra escola não emite', async () => {
    expect((await ctx.como(B.secretaria).post(`/alunos/${graca.id}/declaracoes`)
      .send({ tipo: 'transferencia', escolaDestino: 'Outra escola' })).status).toBe(404);
  });
});
