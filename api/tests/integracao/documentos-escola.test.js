import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// Documentos escolares (migração 042): o que a escola configura para os certificados e a entidade que passou o
// B.I. do aluno. Os valores por omissão seguem as decisões de 22/12/2026: fórmula oficial do técnico médio e
// certificado sem a data de nascimento.

let ctx;
beforeAll(async () => { ctx = await criarContexto(); });

describe('Certificados: dados da escola', () => {
  it('por omissão: sem visto, fórmula oficial (2 × PC + PAP) / 3 e sem data de nascimento', async () => {
    const r = await ctx.como(A.director).get('/escola');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ vistoNome: null, formulaCfcTecnico: '2pc_pap', certificadoMostraNascimento: false });
  });

  it('o director grava o visto, a fórmula e a data de nascimento; o visto apaga-se com texto vazio', async () => {
    let r = await ctx.como(A.director).patch('/escola')
      .send({ vistoNome: 'Maria Domingos', formulaCfcTecnico: '4ma_pap_nec', certificadoMostraNascimento: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ vistoNome: 'Maria Domingos', formulaCfcTecnico: '4ma_pap_nec', certificadoMostraNascimento: true });
    // Mudar outra coisa não mexe nestes campos
    r = await ctx.como(A.director).patch('/escola').send({ limiteAvisoFaltas: 4 });
    expect(r.body).toMatchObject({ vistoNome: 'Maria Domingos', formulaCfcTecnico: '4ma_pap_nec', certificadoMostraNascimento: true });
    r = await ctx.como(A.director).patch('/escola').send({ vistoNome: '', formulaCfcTecnico: '2pc_pap', certificadoMostraNascimento: false });
    expect(r.body).toMatchObject({ vistoNome: null, formulaCfcTecnico: '2pc_pap', certificadoMostraNascimento: false });
  });

  it('recusa uma fórmula desconhecida e um visto curto demais', async () => {
    expect((await ctx.como(A.director).patch('/escola').send({ formulaCfcTecnico: '(PC+PAP)/2' })).status).toBe(400);
    expect((await ctx.como(A.director).patch('/escola').send({ vistoNome: 'ab' })).status).toBe(400);
  });

  it('a secretaria não muda estes campos', async () => {
    expect((await ctx.como(A.secretaria).patch('/escola').send({ vistoNome: 'Maria Domingos' })).status).toBe(403);
  });
});

describe('Certificados: entidade que passou o B.I.', () => {
  it('a secretaria grava «passado pelo …»; o director de turma não o vê', async () => {
    const celeste = await alunoPorNome(ctx, 'Celeste Tchipa');
    const r = await ctx.como(A.secretaria).patch(`/alunos/${celeste.id}`)
      .send({ documentoEmissaoEntidade: 'Direcção Nacional de Identificação' });
    expect(r.status).toBe(200);
    expect(r.body.documentoEmissaoEntidade).toBe('Direcção Nacional de Identificação');
    const dt = await ctx.como(A.lurdes).get(`/alunos/${celeste.id}`);
    expect(dt.body).not.toHaveProperty('documentoEmissaoEntidade');
  });
});
