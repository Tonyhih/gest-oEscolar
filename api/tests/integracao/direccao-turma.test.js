import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome, CAL } from './contexto.js';
import { motivosDeRisco } from '../../src/aplicacao/direccaoTurma/index.js';

// Painel do director de turma. 7.ª A (Escola A), dirigida pelo Adão; MT iguais nos 3 trimestres:
//   Graça 14 em tudo (1 falta injustificada a LP no 1.º T) · Hélder FIS 9 e GEO 8 · Isabel FIS 7
//   Joaquim MAT 9 (disciplina-chave) · Luzia FIS 9,5 em média
let ctx, t7, t9, tINI, mat, isabel, joaquim, graca;
const painel = (email, q = '') => ctx.como(email).get(`/turmas/${t7}/direccao${q}`);
const lerPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
  t9 = await turmaDe(ctx, 'LDA-101', '9');
  tINI = await turmaDe(ctx, 'LDA-101', 'INI');
  mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
  [isabel, joaquim, graca] = await Promise.all(['Isabel Ndala', 'Joaquim Muteka', 'Graça Lukeny'].map((n) => alunoPorNome(ctx, n)));
});

describe('Painel da direcção de turma', () => {
  it('o trimestre em foco é o primeiro por publicar, com o lançamento por disciplina', async () => {
    const r = await painel(A.adao);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ trimestre: 1, estado: 'aberto', podePublicar: true, turma: { avaliacao: 'numerica', totalAlunos: 5 } });
    expect(r.body.trimestres.map((t) => t.estado)).toEqual(['aberto', 'fechado', 'fechado']);
    const l = r.body.lancamento;
    expect(l).toMatchObject({ alunos: 5, emFalta: 0, podePublicar: true });
    expect(l.disciplinas.map((d) => d.sigla)).toEqual(['FIS', 'GEO', 'HIS', 'LP', 'MAT']);
    expect(l.disciplinas.find((d) => d.sigla === 'MAT')).toMatchObject({ professor: expect.stringMatching(/Adão/), comMedia: 5, emFalta: 0, chave: true });
  });

  it('conta quem falta lançar e deixa de poder publicar', async () => {
    await ctx.bd.query('UPDATE notas SET mac = NULL WHERE matricula_id = $1 AND disciplina_id = $2 AND trimestre = 1', [graca.matricula, mat]);
    const r = await painel(A.adao);
    expect(r.body.lancamento).toMatchObject({ emFalta: 1, podePublicar: false });
    expect(r.body.lancamento.disciplinas.find((d) => d.sigla === 'MAT')).toMatchObject({ comMedia: 4, emFalta: 1 });
    await ctx.bd.query('UPDATE notas SET mac = 14 WHERE matricula_id = $1 AND disciplina_id = $2 AND trimestre = 1', [graca.matricula, mat]);
  });

  it('alunos em risco com as regras da transição; duas negativas fora das disciplinas-chave não contam', async () => {
    const r = await painel(A.adao);
    const risco = Object.fromEntries(r.body.emRisco.map((x) => [x.aluno.nome, x.motivos]));
    expect(Object.keys(risco).sort()).toEqual(['Isabel Ndala', 'Joaquim Muteka']);
    expect(risco['Isabel Ndala']).toEqual(['Nota igual ou abaixo de 7 (FIS 7)']);
    expect(risco['Joaquim Muteka']).toEqual(['Negativa em disciplina-chave (MAT)']);
  });

  it('faltas do trimestre: por justificar, justificadas e vermelhas; o limite de faltas põe o aluno em risco', async () => {
    let r = await painel(A.adao);
    expect(r.body.faltas).toEqual({ porJustificar: 1, justificadas: 1, disciplinares: 0, limite: 3 });
    // Mais duas faltas injustificadas da Graça a LP no 1.º trimestre → chega ao limite (3)
    const lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
    for (const data of [CAL.dia(41), CAL.dia(42)]) {
      await ctx.bd.query(`INSERT INTO faltas (escola_id, matricula_id, disciplina_id, data, trimestre, registada_por, ano)
        SELECT m.escola_id, m.id, $2, $3, 1, (SELECT id FROM utilizadores WHERE email = $4), m.ano FROM matriculas m WHERE m.id = $1`,
      [graca.matricula, lp, data, A.lurdes]);
    }
    await ctx.bd.query(`INSERT INTO faltas (escola_id, matricula_id, disciplina_id, data, trimestre, registada_por, tipo, ocorrencia, ano)
      SELECT m.escola_id, m.id, $2, '${CAL.dia(43)}', 1, (SELECT id FROM utilizadores WHERE email = $3), 'disciplinar', 'Indisciplina na aula', m.ano
      FROM matriculas m WHERE m.id = $1`, [joaquim.matricula, mat, A.adao]);
    r = await painel(A.adao);
    expect(r.body.faltas).toEqual({ porJustificar: 3, justificadas: 1, disciplinares: 1, limite: 3 });
    const risco = Object.fromEntries(r.body.emRisco.map((x) => [x.aluno.nome, x.motivos]));
    expect(risco['Graça Lukeny']).toEqual(['3 faltas injustificadas a LP']);
    expect(risco['Joaquim Muteka']).toEqual(['Negativa em disciplina-chave (MAT)', '1 falta vermelha']);
    // Noutro trimestre, as faltas do 1.º não contam
    expect((await painel(A.adao, '?trimestre=2')).body.faltas.porJustificar).toBe(0);
  });

  it('aproveitamento por disciplina nos 3 trimestres', async () => {
    const r = await painel(A.adao);
    const fis = r.body.aproveitamento.find((d) => d.sigla === 'FIS');
    expect(fis.trimestres).toHaveLength(3);
    expect(fis.trimestres[0]).toMatchObject({ numero: 1, avaliados: 5, positivas: 2 });
    const lp = r.body.aproveitamento.find((d) => d.sigla === 'LP');
    expect(lp.trimestres[0]).toMatchObject({ avaliados: 5, positivas: 5 });
  });

  it('só o director de turma e a direcção pedagógica; outro professor 403, outra escola 404', async () => {
    expect((await painel(A.lurdes)).status).toBe(403);
    expect((await painel(A.director)).status).toBe(200);
    expect((await painel(A.subPedagogico)).status).toBe(200);
    expect((await painel(A.secretaria)).status).toBe(403);
    expect((await painel(B.director)).status).toBe(404);
  });

  it('classe de exame: qualquer negativa é um risco; Iniciação: só o lançamento descritivo', async () => {
    const r9 = await ctx.como(A.adao).get(`/turmas/${t9}/direccao`);
    expect(r9.status).toBe(200);
    expect(r9.body.turma.classeDeExame).toBe(true);
    expect(r9.body.emRisco.map((x) => x.aluno.nome)).toEqual(['Osvaldo Tchinguali']);
    expect(r9.body.emRisco[0].motivos[0]).toMatch(/^5 negativas \(.*\) numa classe de exame$/);

    const ini = await ctx.como(A.lurdes).get(`/turmas/${tINI}/direccao`);
    expect(ini.status).toBe(200);
    expect(ini.body.turma.avaliacao).toBe('descritiva');
    expect(ini.body.lancamento.disciplinas).toEqual([]);
    expect(ini.body.aproveitamento).toEqual([]);
  });
});

describe('Regras de risco (função pura)', () => {
  const normal = { notaMinimaAprovacao: 10, minimoNegativa: 7, maxNegativas: 2, classeDeExame: false };
  it('mais negativas do que o permitido', () => {
    const mts = ['A', 'B', 'C'].map((sigla) => ({ sigla, chave: false, mt: 9 }));
    expect(motivosDeRisco(normal, mts, [], 3)).toEqual(['3 negativas (A, B, C)']);
    expect(motivosDeRisco(normal, mts.slice(0, 2), [], 3)).toEqual([]);
  });
  it('sem MT não há risco por notas', () => {
    expect(motivosDeRisco(normal, [], [{ sigla: 'X', injustificadas: 2, disciplinares: 0 }], 3)).toEqual([]);
  });
});

describe('Contactos dos encarregados e lista da reunião de pais', () => {
  it('cada aluno com os encarregados, o telefone e o estado do acesso', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t7}/encarregados`);
    expect(r.status).toBe(200);
    expect(r.body.alunos).toHaveLength(5);
    const g = r.body.alunos.find((a) => a.nome === 'Graça Lukeny');
    expect(g.encarregados[0]).toMatchObject({ nome: 'Joana Lukeny', principal: true, estadoAcesso: 'sem_acesso',
      telefoneNormalizado: expect.stringMatching(/^2449\d{8}$/) });
    expect((await ctx.como(A.secretaria).get(`/turmas/${t7}/encarregados`)).status).toBe(200);
    expect((await ctx.como(A.lurdes).get(`/turmas/${t7}/encarregados`)).status).toBe(403);
    expect((await ctx.como(B.director).get(`/turmas/${t7}/encarregados`)).status).toBe(404);
  });

  it('lista em PDF para a reunião de pais', async () => {
    const r = await lerPdf(ctx.como(A.adao).get(`/turmas/${t7}/encarregados/pdf`));
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await ctx.como(A.lurdes).get(`/turmas/${t7}/encarregados/pdf`)).status).toBe(403);
  });

  it('o director de turma gera o código de acesso só para os encarregados da sua turma', async () => {
    const { alunos } = (await ctx.como(A.adao).get(`/turmas/${t7}/encarregados`)).body;
    const joana = alunos.find((a) => a.nome === 'Graça Lukeny').encarregados[0];
    const r = await ctx.como(A.adao).post(`/encarregados/${joana.id}/codigo-acesso`);
    expect(r.status).toBe(201);
    expect(r.body.codigo).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    // Encarregado de um aluno da 6.ª A (dirigida pela Lurdes)
    const t6 = await turmaDe(ctx, 'LDA-101', '6');
    const outro = (await ctx.como(A.lurdes).get(`/turmas/${t6}/encarregados`)).body.alunos[0].encarregados[0];
    expect((await ctx.como(A.adao).post(`/encarregados/${outro.id}/codigo-acesso`)).status).toBe(404);
    const depois = (await ctx.como(A.adao).get(`/turmas/${t7}/encarregados`)).body.alunos.find((a) => a.nome === 'Graça Lukeny');
    expect(depois.encarregados[0].estadoAcesso).toBe('codigo');
  });
});
