import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe, disciplinaDe } from './contexto.js';

// F0.10: conflito de versão na grelha de notas. Com `versao` (o maior actualizadoEm que a pessoa viu), o servidor
// recusa com 409 CONFLITO_VERSAO se outra pessoa gravou a grelha depois disso; sem `versao`, grava como antes.

let ctx, turma, fis;
beforeAll(async () => {
  ctx = await criarContexto();
  turma = await turmaDe(ctx, 'LDA-101', '7');
  fis = await disciplinaDe(ctx, 'LDA-101', 'FIS');
});

const caminho = () => `/turmas/${turma}/disciplinas/${fis}/notas`;
const esperar = (ms) => new Promise((r) => { setTimeout(r, ms); });
const versaoDe = (linhas) => linhas.map((l) => l.actualizadoEm).filter(Boolean).sort().at(-1);
const grelha = async (email) => {
  const r = await ctx.como(email).get(caminho()).query({ trimestre: 1 });
  expect(r.status).toBe(200);
  return r.body;
};
const gravar = (email, matricula, npp, versao) => ctx.como(email).put(caminho())
  .query({ trimestre: 1, ...(versao ? { versao } : {}) })
  .send([{ matricula, ac: [12, 12, 12, 12, 12], npp, npt: 12 }]);

describe('Conflito de versão na grelha de notas (F0.10)', { timeout: 60000 }, () => {
  it('cada linha da grelha traz o actualizadoEm', async () => {
    const linhas = await grelha(A.adao);
    const [primeira] = linhas;
    const r = await gravar(A.adao, primeira.matricula, 11);
    expect(r.status).toBe(200);
    const gravada = r.body.find((l) => l.matricula === primeira.matricula);
    expect(new Date(gravada.actualizadoEm).toISOString()).toBe(gravada.actualizadoEm);
  });

  it('recusa com 409 quando outra pessoa gravou depois da versão conhecida, e não muda as notas', async () => {
    const linhas = await grelha(A.adao);
    const matricula = linhas[0].matricula;
    const versaoProfessor = versaoDe(linhas);
    await esperar(5);
    expect((await gravar(A.director, matricula, 15)).status).toBe(200);
    await esperar(5);
    const r = await gravar(A.adao, matricula, 9, versaoProfessor);
    expect(r.status).toBe(409);
    expect(r.body).toEqual({
      codigo: 'CONFLITO_VERSAO',
      mensagem: 'Outra pessoa gravou estas notas depois de as abrir. Recarregue a grelha para ver o que mudou, ou grave por cima.',
    });
    const depois = (await grelha(A.adao)).find((l) => l.matricula === matricula);
    expect(Number(depois.npp)).toBe(15);
  });

  it('as gravações da própria pessoa não contam (a fila sem rede envia várias seguidas com a mesma versão)', async () => {
    const linhas = await grelha(A.adao);
    const matricula = linhas[0].matricula;
    const versao = versaoDe(linhas);
    await esperar(5);
    expect((await gravar(A.adao, matricula, 13, versao)).status).toBe(200);
    await esperar(5);
    expect((await gravar(A.adao, matricula, 14, versao)).status).toBe(200);
    expect(Number((await grelha(A.adao)).find((l) => l.matricula === matricula).npp)).toBe(14);
  });

  it('com a versão actual grava; sem versão grava por cima, como antes', async () => {
    const linhas = await grelha(A.director);
    const matricula = linhas[0].matricula;
    await esperar(5);
    expect((await gravar(A.director, matricula, 16, versaoDe(linhas))).status).toBe(200);
    await esperar(5);
    expect((await gravar(A.adao, matricula, 10)).status).toBe(200);
    expect(Number((await grelha(A.adao)).find((l) => l.matricula === matricula).npp)).toBe(10);
  });

  it('uma versão mal formada é recusada na validação', async () => {
    const linhas = await grelha(A.adao);
    const r = await gravar(A.adao, linhas[0].matricula, 12, 'ontem');
    expect(r.status).toBe(400);
  });
});
