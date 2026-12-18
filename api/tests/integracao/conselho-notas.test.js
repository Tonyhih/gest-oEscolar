import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome, CAL } from './contexto.js';

// Conselho de notas da 7.ª A (Escola A), dirigida pelo Adão. Notas finais do seed:
//   Graça 14 em tudo (transita) · Hélder FIS 9, GEO 8 (transita) · Isabel FIS 7 (não transita: negativa ≤ 7)
//   Joaquim MAT 9, disciplina-chave (não transita) · Luzia 9,5 → 10 (transita)
let ctx, t7, tINI, fis, mat, lp, hist, isabel, joaquim, graca, helder, luzia, profAdao, profLurdes;
const base = () => `/turmas/${t7}/conselho`;
const linha = (r, aluno) => r.body.linhas.find((l) => l.matricula === aluno.matricula);

beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
  tINI = await turmaDe(ctx, 'LDA-101', 'INI');
  [fis, mat, lp, hist] = await Promise.all(['FIS', 'MAT', 'LP', 'HIS'].map((s) => disciplinaDe(ctx, 'LDA-101', s)));
  [isabel, joaquim, graca, helder, luzia] = await Promise.all(
    ['Isabel Ndala', 'Joaquim Muteka', 'Graça Lukeny', 'Hélder Cassoma', 'Luzia Kapinga'].map((n) => alunoPorNome(ctx, n)));
  const prof = (email) => ctx.um('SELECT p.id FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id WHERE u.email = $1', [email]);
  profAdao = (await prof(A.adao)).id;
  profLurdes = (await prof(A.lurdes)).id;
});

describe('Abrir o conselho de notas', () => {
  it('só depois de publicado o 3.º trimestre', async () => {
    const r = await ctx.como(A.adao).get(base());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'por_abrir', terceiroTrimestrePublicado: false, podeGerir: true });
    const abrir = await ctx.como(A.adao).post(base()).send({ data: CAL.dia3(80) });
    expect(abrir.status).toBe(422);
    expect(abrir.body.mensagem).toMatch(/3\.º trimestre/);

    await ctx.bd.query(`INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por)
      SELECT t.escola_id, t.id, 3, u.id FROM turmas t, utilizadores u WHERE t.id = $1 AND u.email = $2`, [t7, A.director]);
  });

  it('só o director de turma (ou o director) abre; os presentes são professores da turma', async () => {
    expect((await ctx.como(A.lurdes).post(base()).send({ data: CAL.dia3(80) })).status).toBe(403);
    expect((await ctx.como(A.secretaria).post(base()).send({ data: CAL.dia3(80) })).status).toBe(403);
    const intruso = (await ctx.um(`SELECT p.id FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id
                                   WHERE u.email = 'rui@hbo201.test'`)).id;
    expect((await ctx.como(A.adao).post(base()).send({ data: CAL.dia3(80), presentes: [intruso] })).status).toBe(422);

    const r = await ctx.como(A.adao).post(base()).send({ data: CAL.dia3(80), presentes: [profAdao, profLurdes] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ estado: 'aberto', conselho: { data: CAL.dia3(80), presentes: [profAdao, profLurdes] } });
    expect(r.body.professores.map((p) => p.id)).toEqual(expect.arrayContaining([profAdao, profLurdes]));
    expect((await ctx.como(A.adao).post(base()).send({ data: CAL.dia3(80) })).status).toBe(409);
  });

  it('os professores da turma e a secretaria vêem o conselho; outra escola não', async () => {
    const r = await ctx.como(A.lurdes).get(base());
    expect(r.status).toBe(200);
    expect(r.body.podeGerir).toBe(false);
    expect(r.body.linhas).toHaveLength(5);
    expect((await ctx.como(A.secretaria).get(base())).status).toBe(200);
    expect((await ctx.como(B.director).get(base())).status).toBe(404);
  });

  it('a Iniciação não tem conselho com votos', async () => {
    expect((await ctx.como(A.director).get(`/turmas/${tINI}/conselho`)).status).toBe(422);
  });
});

describe('Votos', () => {
  it('o director de turma vota valores e a situação muda: quem transita graças aos votos fica marcado', async () => {
    const r = await ctx.como(A.adao).put(`${base()}/votos`).send([
      { matricula: isabel.matricula, disciplina: fis, valores: 1, justificacao: 'Esforço e assiduidade' },
      { matricula: joaquim.matricula, disciplina: mat, valores: 1 },
      { matricula: graca.matricula, disciplina: lp, valores: 2 }, // em qualquer nota, também positiva
    ]);
    expect(r.status).toBe(200);
    expect(linha(r, isabel)).toMatchObject({ notas: { FIS: { calculada: 7, votos: 1, final: 8 } },
                                             situacao: 'transita', situacaoSemVotos: 'nao_transita' });
    expect(linha(r, joaquim)).toMatchObject({ notas: { MAT: { calculada: 9, votos: 1, final: 10 } }, situacao: 'transita' });
    expect(linha(r, graca).notas.LP).toEqual({ calculada: 14, votos: 2, final: 16 });
    expect(r.body.votos).toHaveLength(3);
    expect(r.body.votos.find((v) => v.matricula === isabel.matricula))
      .toMatchObject({ sigla: 'FIS', notaCalculada: 7, valores: 1, notaFinal: 8, justificacao: 'Esforço e assiduidade' });
  });

  it('a pauta final e a transição usam a nota votada', async () => {
    const r = await ctx.como(A.director).get(`/turmas/${t7}/pautas/final`);
    const l = r.body.linhas.find((x) => x.aluno.nome === 'Isabel Ndala');
    expect(l).toMatchObject({ notas: { FIS: 8 }, votos: { FIS: 1 }, situacao: 'transita' });
  });

  it('valores 0 retiram o voto', async () => {
    const r = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: graca.matricula, disciplina: lp, valores: 0 }]);
    expect(linha(r, graca).notas.LP).toEqual({ calculada: 14, votos: 0, final: 14 });
    expect(r.body.votos).toHaveLength(2);
  });

  it('recusa: nota acima da escala, disciplina fora do plano, aluno de outra turma, professor que não é DT', async () => {
    const acima = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: hist, valores: 9 }]);
    expect(acima.status).toBe(422);
    expect(acima.body.mensagem).toMatch(/passaria de 20/);

    const ef = (await ctx.um(`SELECT d.id FROM disciplinas d JOIN escolas e ON e.id = d.escola_id
                              WHERE e.codigo = 'LDA-101' AND d.id <> ALL($1::uuid[]) LIMIT 1`,
    [(await ctx.como(A.adao).get(base())).body.disciplinas.map((d) => d.id)]))?.id;
    if (ef) expect((await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: ef, valores: 1 }])).status).toBe(422);

    const celeste = await alunoPorNome(ctx, 'Celeste Tchipa'); // 6.ª classe
    expect((await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: celeste.matricula, disciplina: fis, valores: 1 }])).status).toBe(422);
    expect((await ctx.como(A.lurdes).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: lp, valores: 1 }])).status).toBe(403);
    expect((await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: lp, valores: 21 }])).status).toBe(400);
  });
});

describe('Mini-pautas das disciplinas', () => {
  it('o director de turma vê os resultados anuais de qualquer disciplina, com os votos', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t7}/disciplinas/${fis}/resultados`);
    expect(r.status).toBe(200);
    const l = r.body.linhas.find((x) => x.matricula === isabel.matricula);
    expect(l).toMatchObject({ notaCalculada: 7, votos: 1, notaFinal: 8 });
    expect(l.mts).toHaveLength(3);
    expect(l.mts.every((v) => typeof v === 'number')).toBe(true);
    // MAC, CPP (prova do professor) e MT de cada trimestre, para a mini-pauta final
    expect(l.trimestres).toHaveLength(3);
    l.trimestres.forEach((t, k) => {
      expect(t).toEqual({ mac: expect.any(Number), cpp: expect.any(Number), cp2: expect.any(Number), mt: expect.any(Number) });
      expect(t.mt).toBeCloseTo(l.mts[k]);
    });
  });

  it('outro professor só vê as disciplinas que lecciona', async () => {
    expect((await ctx.como(A.lurdes).get(`/turmas/${t7}/disciplinas/${fis}/resultados`)).status).toBe(403);
    expect((await ctx.como(A.lurdes).get(`/turmas/${t7}/disciplinas/${lp}/resultados`)).status).toBe(200);
  });
});

describe('Desistências', () => {
  it('a secretaria regista a desistência; o aluno sai dos avaliados', async () => {
    expect((await ctx.como(A.adao).post(`/matriculas/${luzia.matricula}/desistencia`).send({ motivo: 'Mudou de província' })).status).toBe(403);
    const r = await ctx.como(A.secretaria).post(`/matriculas/${luzia.matricula}/desistencia`).send({ motivo: 'Mudou de província' });
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('desistente');
    expect((await ctx.como(A.secretaria).post(`/matriculas/${luzia.matricula}/desistencia`).send({ motivo: 'Outra vez' })).status).toBe(422);
    const c = await ctx.como(A.adao).get(base());
    expect(c.body.linhas.map((l) => l.aluno.nome)).not.toContain('Luzia Kapinga');
  });
});

describe('Relatório do conselho de notas', () => {
  it('conta matriculados, desistentes, avaliados, aprovados, reprovados e votos', async () => {
    const r = await ctx.como(A.adao).patch(base()).send({ observacoes: 'Turma assídua; atenção à Física.' });
    expect(r.status).toBe(200);
    const rel = await ctx.como(A.adao).get(`${base()}/relatorio`);
    expect(rel.status).toBe(200);
    expect(rel.body.movimento).toMatchObject({
      matriculados: { total: 5 }, desistentes: { total: 1, F: 1 }, avaliados: { total: 4 }, transferidos: { total: 0 },
    });
    expect(rel.body.aproveitamento).toMatchObject({
      aprovados: { total: 4 }, reprovados: { total: 0 }, pendentes: { total: 0 }, percentagemAprovados: 100,
    });
    expect(rel.body.votos).toMatchObject({ alunosVotados: 2, disciplinasVotadas: 2, valoresVotados: 2 });
    expect(rel.body.votos.aprovadosPorVoto.sort()).toEqual(['Isabel Ndala', 'Joaquim Muteka']);
    expect(rel.body.porDisciplina.find((d) => d.sigla === 'FIS'))
      .toMatchObject({ avaliados: 4, negativas: 2, alunosVotados: 1, valoresVotados: 1 }); // Hélder 9 e Isabel 8 (votada, ainda negativa)
    expect(rel.body.desistentes).toEqual([{ aluno: 'Luzia Kapinga', motivo: 'Mudou de província' }]);
    expect(rel.body.presentes.length).toBe(2);
    expect(rel.body.conselho.observacoes).toBe('Turma assídua; atenção à Física.');
  });

  it('sai em PDF', async () => {
    const r = await ctx.como(A.adao).get(`${base()}/relatorio?formato=pdf`)
      .buffer(true).parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('Fecho e reabertura da acta', () => {
  it('fechada a acta, os votos ficam definitivos (também na base de dados)', async () => {
    const r = await ctx.como(A.adao).post(`${base()}/fechar`);
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('fechado');
    const votar = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: fis, valores: 1 }]);
    expect(votar.status).toBe(422);
    expect(votar.body.mensagem).toMatch(/fechada/);
    expect((await ctx.como(A.adao).patch(base()).send({ observacoes: 'x' })).status).toBe(422);
    await expect(ctx.bd.query('UPDATE votos_conselho SET valores = 5 WHERE matricula_id = $1', [isabel.matricula]))
      .rejects.toThrow(/fechado/);
    await expect(ctx.bd.query('DELETE FROM votos_conselho WHERE matricula_id = $1', [isabel.matricula]))
      .rejects.toThrow(/fechado/);
  });

  it('só o director reabre, com justificação, e fica na auditoria', async () => {
    expect((await ctx.como(A.adao).post(`${base()}/reabrir`).send({ motivo: 'Corrigir um voto' })).status).toBe(403);
    expect((await ctx.como(A.director).post(`${base()}/reabrir`).send({})).status).toBe(400);
    const r = await ctx.como(A.director).post(`${base()}/reabrir`).send({ motivo: 'Corrigir um voto em Física' });
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('aberto');
    const aud = await ctx.um(`SELECT accao, justificacao FROM auditoria WHERE entidade = 'conselho_notas' AND accao = 'reabrir'`);
    expect(aud.justificacao).toBe('Corrigir um voto em Física');
    const votos = await ctx.um(`SELECT depois FROM auditoria WHERE entidade = 'conselho_notas' AND accao = 'votar'
                                ORDER BY criado_em LIMIT 1`);
    expect(votos.depois.votos).toHaveLength(3);
  });
});
