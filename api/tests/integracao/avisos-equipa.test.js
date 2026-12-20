import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe } from './contexto.js';

// Lembrete na app aos professores com notas em falta: a direcção pedagógica envia-o do Acompanhamento e
// cada professor vê-o no seu Início, até o marcar como lido.
let ctx;
beforeAll(async () => {
  ctx = await criarContexto();
  // Um aluno novo na 7.ª A fica sem notas: os professores da turma passam a ter notas em falta
  const turma = await turmaDe(ctx, 'LDA-101', '7');
  const novo = await ctx.como(A.secretaria).post('/alunos').send({ nome: 'Aluno Sem Notas Lembrete', dataNascimento: '2012-03-03', sexo: 'F' });
  expect((await ctx.como(A.secretaria).post('/matriculas').send({ aluno: novo.body.id, turma })).status).toBe(201);
});

describe('Lembrete aos professores com notas em falta', () => {
  it('só a direcção pedagógica envia o lembrete', async () => {
    expect((await ctx.como(A.adao).post('/acompanhamento/lembretes').send({ trimestre: 1 })).status).toBe(403);
    expect((await ctx.como(A.secretaria).post('/acompanhamento/lembretes').send({ trimestre: 1 })).status).toBe(403);
    expect((await ctx.como(A.director).post('/acompanhamento/lembretes').send({ trimestre: 9 })).status).toBe(400);
  });

  it('avisa cada professor com notas em falta uma vez por dia e fica na auditoria', async () => {
    const r = await ctx.como(A.director).post('/acompanhamento/lembretes').send({ trimestre: 1 });
    expect(r.status).toBe(200);
    expect(r.body.trimestre).toBe(1);
    expect(r.body.avisados).toBeGreaterThan(0);
    expect(r.body.professores.length).toBe(r.body.avisados);
    for (const p of r.body.professores) expect(p.disciplinas).toBeGreaterThan(0);

    const outra = await ctx.como(A.subPedagogico).post('/acompanhamento/lembretes').send({ trimestre: 1 });
    expect(outra.status).toBe(200);
    expect(outra.body.avisados).toBe(0);
    expect(outra.body.jaAvisados).toBe(r.body.avisados);

    const aud = await ctx.como(A.director).get('/auditoria?entidade=escola&limite=100');
    expect(aud.body.dados.filter((x) => x.accao === 'lembrar_professores')).toHaveLength(1);
  });

  it('o professor vê o lembrete com as turmas e disciplinas em falta e marca-o como lido', async () => {
    const quem = (await ctx.como(A.director).post('/acompanhamento/lembretes').send({ trimestre: 1 })).body.professores.map((p) => p.nome);
    const conta = (await ctx.um(`SELECT nome FROM utilizadores WHERE email = $1`, [A.adao])).nome;
    expect(quem).toContain(conta);

    const lista = await ctx.como(A.adao).get('/avisos-equipa');
    expect(lista.status).toBe(200);
    expect(lista.body.naoLidos).toBe(1);
    const aviso = lista.body.avisos[0];
    expect(aviso.titulo).toBe('Notas em falta no 1.º trimestre');
    expect(aviso.mensagem).toMatch(/A direcção pede que lance as notas que faltam: .*\(\d+ alunos?\)/);
    expect(aviso.lido).toBe(false);

    // Os avisos de uma conta não aparecem a outra
    expect((await ctx.como(A.director).get('/avisos-equipa')).body.avisos).toEqual([]);
    expect((await ctx.como(A.director).post('/avisos-equipa/lidos').send({ avisos: [aviso.id] })).body.naoLidos).toBe(0);
    expect((await ctx.como(A.adao).get('/avisos-equipa')).body.naoLidos).toBe(1);

    const lidos = await ctx.como(A.adao).post('/avisos-equipa/lidos').send({ avisos: [aviso.id] });
    expect(lidos.status).toBe(200);
    expect(lidos.body.naoLidos).toBe(0);
    expect(lidos.body.avisos[0].lido).toBe(true);
  });

});
