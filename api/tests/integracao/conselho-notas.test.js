import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome, CAL } from './contexto.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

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

const JUSTIFICACAO = 'Decisão do conselho de notas';
const lancar = (quem, disciplina, itens, justificacao = JUSTIFICACAO) => ctx.como(quem)
  .put(`/turmas/${t7}/disciplinas/${disciplina}/notas?trimestre=3${justificacao ? `&justificacao=${encodeURIComponent(justificacao)}` : ''}`).send(itens);

describe('Acesso mestre do director de turma no dia do conselho', () => {
  it('antes de libertado, o director de turma lê todas as mini-pautas mas não edita nem vota', async () => {
    const r = await ctx.como(A.adao).get(base());
    expect(r.body).toMatchObject({ podeGerir: true, podeVotar: false, podeLibertar: false, acessoMestre: { dia: null, activo: false } });
    expect((await ctx.como(A.adao).get(`/turmas/${t7}/disciplinas/${lp}/notas?trimestre=3`)).status).toBe(200);
    expect((await ctx.como(A.adao).get(`/turmas/${t7}`)).body.acessoMestreConselho).toBe(false);
    expect((await lancar(A.adao, lp, [{ matricula: graca.matricula, npp: 1, npt: 1 }])).status).toBe(403);
    const votar = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: joaquim.matricula, disciplina: mat, valores: 1 }]);
    expect(votar.status).toBe(403);
    expect(votar.body.mensagem).toMatch(/ainda não foi libertado/);
  });

  it('só a direcção pedagógica liberta, para hoje ou depois; a lista mostra a cada um as suas turmas', async () => {
    for (const quem of [A.adao, A.secretaria, 'subadministrativo@lda101.test']) {
      expect((await ctx.como(quem).post(`${base()}/libertar`).send({})).status).toBe(403);
    }
    expect((await ctx.como(B.director).post(`${base()}/libertar`).send({})).status).toBe(404);
    expect((await ctx.como(A.director).post(`${base()}/libertar`).send({ dia: '2020-01-01' })).status).toBe(422);
    const r = await ctx.como('subpedagogico@lda101.test').post(`${base()}/libertar`).send({});
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ podeLibertar: true, acessoMestre: { dia: hojeEmAngola(), activo: true }, conselho: { data: hojeEmAngola() } });
    expect(await ctx.um(`SELECT accao FROM auditoria WHERE entidade = 'conselho_notas' ORDER BY id DESC LIMIT 1`)).toEqual({ accao: 'libertar_mestre' });

    const doDt = await ctx.como(A.adao).get('/conselhos');
    expect(doDt.body.podeLibertar).toBe(false);
    expect(doDt.body.turmas.find((t) => t.id === t7)).toMatchObject({ estado: 'aberto', acessoMestre: { activo: true } });
    // Dirige também outra turma: libertar esta não liberta a outra
    const dirigidas = await ctx.todos(`SELECT t.id FROM turmas t JOIN professores p ON p.id = t.director_turma_id JOIN utilizadores u ON u.id = p.utilizador_id WHERE u.email = $1`, [A.adao]);
    expect(doDt.body.turmas.map((t) => t.id).sort()).toEqual(dirigidas.map((t) => t.id).sort());
    expect(doDt.body.turmas.filter((t) => t.acessoMestre.activo).map((t) => t.id)).toEqual([t7]);
    expect((await ctx.como(A.lurdes).get('/conselhos')).body.turmas.map((t) => t.id)).not.toContain(t7);
    expect((await ctx.como(A.director).get('/conselhos')).body.turmas.length).toBeGreaterThan(1);
    expect((await ctx.como(A.secretaria).get('/conselhos')).status).toBe(403);
  });

  it('libertado, edita qualquer disciplina da sua turma com justificação; outra turma e outro dia, não', async () => {
    const grelha = (await ctx.como(A.adao).get(`/turmas/${t7}/disciplinas/${lp}/notas?trimestre=3`)).body;
    const l = grelha.find((x) => x.matricula === graca.matricula);
    const item = { matricula: graca.matricula, ac: l.ac, npp: l.npp, npt: l.npt };
    expect((await ctx.como(A.adao).get(`/turmas/${t7}`)).body.acessoMestreConselho).toBe(true);
    expect((await lancar(A.adao, lp, [item], null)).body.codigo).toBe('JUSTIFICACAO');
    expect((await lancar(A.adao, lp, [{ ...item, npt: 13 }])).status).toBe(200);
    const aud = await ctx.um(`SELECT justificacao, depois->'alteracoes' AS alteracoes FROM auditoria WHERE accao = 'lancar_conselho' ORDER BY id DESC LIMIT 1`);
    expect(aud).toEqual({ justificacao: JUSTIFICACAO, alteracoes: [{ matricula: graca.matricula, campo: 'npt', de: l.npt, para: 13 }] });
    expect((await lancar(A.adao, lp, [item])).status).toBe(200); // volta à nota do professor

    // A Lurdes dá aulas na turma, mas não a dirige: continua sem poder mexer num trimestre publicado
    expect((await lancar(A.lurdes, lp, [item])).status).toBe(422);
    expect((await lancar(A.lurdes, fis, [item])).status).toBe(403);
    const t9 = await turmaDe(ctx, 'LDA-101', '9');
    expect([403, 404]).toContain((await ctx.como(A.adao).put(`/turmas/${t9}/disciplinas/${lp}/notas?trimestre=3&justificacao=${encodeURIComponent(JUSTIFICACAO)}`).send([item])).status);

    // O acesso é só daquele dia
    await ctx.bd.query('UPDATE conselhos_notas SET mestre_dia = mestre_dia - 1 WHERE turma_id = $1', [t7]);
    expect((await lancar(A.adao, lp, [item])).status).toBe(403);
    expect((await ctx.como(A.adao).get(base())).body.acessoMestre.activo).toBe(false);
    // Retirar e voltar a libertar
    expect((await ctx.como(A.director).delete(`${base()}/libertar`)).body.acessoMestre.dia).toBeNull();
    expect((await ctx.como(A.director).post(`${base()}/libertar`).send({ dia: hojeEmAngola() })).body.acessoMestre.activo).toBe(true);
  });
});

describe('Votos', () => {
  it('o voto é o que falta para a nota mínima, e a situação muda: quem transita graças aos votos fica marcado', async () => {
    const r = await ctx.como(A.adao).put(`${base()}/votos`).send([
      { matricula: isabel.matricula, disciplina: fis, valores: 3, justificacao: 'Esforço e assiduidade' },
      { matricula: joaquim.matricula, disciplina: mat, valores: 1 },
    ]);
    expect(r.status).toBe(200);
    expect(linha(r, isabel)).toMatchObject({ notas: { FIS: { calculada: 7, votos: 3, final: 10 } },
                                             situacao: 'transita', situacaoSemVotos: 'nao_transita' });
    expect(linha(r, joaquim)).toMatchObject({ notas: { MAT: { calculada: 9, votos: 1, final: 10 } }, situacao: 'transita' });
    expect(r.body.votos).toHaveLength(2);
    expect(r.body.votos.find((v) => v.matricula === isabel.matricula))
      .toMatchObject({ sigla: 'FIS', notaCalculada: 7, valores: 3, acrescimo: 7.5, notaFinal: 10, justificacao: 'Esforço e assiduidade' });
  });

  it('o voto entra nas avaliações, com a nota do professor guardada: as provas não mudam', async () => {
    const r = await ctx.como(A.adao).get(`/turmas/${t7}/disciplinas/${fis}/resultados`);
    const l = r.body.linhas.find((x) => x.matricula === isabel.matricula);
    expect(l).toMatchObject({ mfd: 7, notaCalculada: 7, votos: 3, notaFinal: 10, ajuste: { acrescimo: 7.5 } });
    // Tudo a 7: MAC 7 + 7,5 = 14,5; MT = (14,5 + 7 + 7) / 3 = 9,5; MFD 9,5 → 10
    expect(l.ajuste.mfd).toBeCloseTo(9.5);
    l.ajuste.trimestres.forEach((t, k) => {
      expect(t.mac).toBeCloseTo(l.trimestres[k].mac + 7.5);
      expect([t.cpp, t.cp2]).toEqual([l.trimestres[k].cpp, l.trimestres[k].cp2]);
    });
    const guardadas = await ctx.todos('SELECT mac, npp, npt FROM notas WHERE matricula_id = $1 AND disciplina_id = $2 ORDER BY trimestre', [isabel.matricula, fis]);
    expect(guardadas).toEqual([1, 2, 3].map(() => ({ mac: 7, npp: 7, npt: 7 })));
  });

  it('com a acta aberta, uma nota com voto que muda refaz o voto; se passar a positiva, o voto sai', async () => {
    const original = (await ctx.como(A.adao).get(`/turmas/${t7}/disciplinas/${mat}/notas?trimestre=3`)).body.find((x) => x.matricula === joaquim.matricula);
    expect((await lancar(A.adao, mat, [{ matricula: joaquim.matricula, ac: [20, 20, 20, 20, 20], npp: 20, npt: 20 }])).status).toBe(200);
    const semVoto = linha(await ctx.como(A.adao).get(base()), joaquim).notas.MAT;
    expect(semVoto.calculada).toBeGreaterThanOrEqual(10);
    expect(semVoto).toEqual({ calculada: semVoto.calculada, votos: 0, final: semVoto.calculada });
    // Volta à nota 9 e ao voto (o MAC antigo já não existe: a mesma nota nas cinco avaliações)
    const ac = Array(5).fill(original.mac);
    expect((await lancar(A.adao, mat, [{ matricula: joaquim.matricula, ac, npp: original.npp, npt: original.npt }])).status).toBe(200);
    const r = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: joaquim.matricula, disciplina: mat, valores: 1 }]);
    expect(linha(r, joaquim).notas.MAT).toEqual({ calculada: 9, votos: 1, final: 10 });
  });

  it('a pauta final e a transição usam a nota votada', async () => {
    const r = await ctx.como(A.director).get(`/turmas/${t7}/pautas/final`);
    const l = r.body.linhas.find((x) => x.aluno.nome === 'Isabel Ndala');
    expect(l).toMatchObject({ notas: { FIS: 10 }, votos: { FIS: 3 }, situacao: 'transita' });
  });

  it('valores 0 retiram o voto', async () => {
    const com = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: fis, valores: 1 }]);
    expect(linha(com, helder).notas.FIS).toEqual({ calculada: 9, votos: 1, final: 10 });
    const r = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: fis, valores: 0 }]);
    expect(linha(r, helder).notas.FIS).toEqual({ calculada: 9, votos: 0, final: 9 });
    expect(r.body.votos).toHaveLength(2);
  });

  it('recusa: nota já positiva, voto diferente do que falta, disciplina fora do plano, aluno de outra turma, professor que não é DT', async () => {
    const positiva = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: hist, valores: 1 }]);
    expect(positiva.status).toBe(422);
    expect(positiva.body.mensagem).toMatch(/já é positiva/);
    const outro = await ctx.como(A.adao).put(`${base()}/votos`).send([{ matricula: helder.matricula, disciplina: fis, valores: 2 }]);
    expect(outro.status).toBe(422);
    expect(outro.body.mensagem).toBe('Voto 1: em FIS o voto é de 1 (leva a nota 9 a 10).');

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
    expect(l).toMatchObject({ notaCalculada: 7, votos: 3, notaFinal: 10 });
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
    expect(rel.body.votos).toMatchObject({ alunosVotados: 2, disciplinasVotadas: 2, valoresVotados: 4 });
    expect(rel.body.votos.aprovadosPorVoto.sort()).toEqual(['Isabel Ndala', 'Joaquim Muteka']);
    expect(rel.body.porDisciplina.find((d) => d.sigla === 'FIS'))
      .toMatchObject({ avaliados: 4, negativas: 1, alunosVotados: 1, valoresVotados: 3 }); // Hélder 9 (a Isabel, votada, ficou com 10)
    expect(rel.body.desistentes).toEqual([{ aluno: 'Luzia Kapinga', motivo: 'Mudou de província' }]);
    expect(rel.body.presentes.length).toBe(2);
    expect(rel.body.conselho.observacoes).toBe('Turma assídua; atenção à Física.');
    // Quem autorizou, os votos com o que entrou em cada avaliação e as notas mudadas com o acesso mestre
    expect(rel.body.autorizacao).toMatchObject({ perfil: 'director', dia: hojeEmAngola(), por: expect.any(String) });
    expect(rel.body.votos.lista.find((v) => v.sigla === 'FIS')).toMatchObject({ aluno: 'Isabel Ndala', notaCalculada: 7, valores: 3, acrescimo: 7.5, notaFinal: 10 });
    expect(rel.body.notasAlteradas).toContainEqual({ aluno: 'Graça Lukeny', sigla: 'LP', trimestre: 3, campo: 'NPT', de: expect.any(Number), para: 13, justificacao: JUSTIFICACAO });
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
    expect(r.body).toMatchObject({ podeVotar: false, acessoMestre: { activo: false }, conselho: { fechadoPor: expect.any(String) } });
    // Com a acta fechada acaba o acesso às notas, e nem o director muda uma nota com voto sem a reabrir
    expect((await lancar(A.adao, lp, [{ matricula: graca.matricula, npp: 1, npt: 1 }])).status).toBe(403);
    const comVoto = await lancar(A.director, fis, [{ matricula: isabel.matricula, ac: [5, 5, 5, 5, 5], npp: 5, npt: 5 }]);
    expect(comVoto.status).toBe(422);
    expect(comVoto.body.mensagem).toMatch(/reabrir a acta/);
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
    expect(votos.depois.votos).toHaveLength(2);
    expect(votos.depois.votos[0]).toMatchObject({ disciplina: 'FIS', disciplinaId: fis, notaCalculada: 7, antes: 0, depois: 3, acrescimo: 7.5 });
  });
});

describe('Auditoria do professor: as alterações nas suas mini-pautas', () => {
  it('a Lurdes vê o que o director de turma mudou em LP, com quem, quando e porquê, e nada das outras disciplinas', async () => {
    const minhas = await ctx.todos(`SELECT a.turma_id, a.disciplina_id FROM atribuicoes a WHERE a.professor_id = $1`, [profLurdes]);
    const r = await ctx.como(A.lurdes).get('/professores/eu/auditoria?limite=100');
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(r.body.dados.length);
    for (const x of r.body.dados) expect(minhas).toContainEqual({ turma_id: x.turma.id, disciplina_id: x.disciplina.id });
    const doDt = r.body.dados.filter((x) => x.accao === 'lancar_conselho' && x.disciplina.id === lp);
    expect(doDt.length).toBeGreaterThan(0);
    expect(doDt[0]).toMatchObject({ proprio: false, trimestre: 3, justificacao: JUSTIFICACAO, turma: { id: t7 } });
    expect(doDt.some((x) => x.alteracoes.some((a) => a.aluno === 'Graça Lukeny' && a.nota === 'NPT' && a.para === 13))).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain(isabel.matricula);
  });

  it('o professor da disciplina votada vê o voto; o filtro por disciplina só mostra essa', async () => {
    const dono = await ctx.um(`SELECT u.email FROM atribuicoes a JOIN professores p ON p.id = a.professor_id JOIN utilizadores u ON u.id = p.utilizador_id
                               WHERE a.turma_id = $1 AND a.disciplina_id = $2`, [t7, fis]);
    const r = await ctx.como(dono.email).get(`/professores/eu/auditoria?disciplina=${fis}&turma=${t7}&limite=100`);
    const votos = r.body.dados.filter((x) => x.accao === 'votar').flatMap((x) => x.alteracoes);
    expect(votos).toContainEqual({ aluno: 'Isabel Ndala', nota: 'Voto', de: 0, para: 3, notaCalculada: 7, acrescimo: 7.5 });
    expect(new Set(r.body.dados.map((x) => x.disciplina.id))).toEqual(new Set([fis]));
  });

  it('só os professores: a direcção tem a auditoria da escola', async () => {
    expect((await ctx.como(A.secretaria).get('/professores/eu/auditoria')).status).toBe(403);
    expect((await ctx.como(A.director).get('/professores/eu/auditoria')).status).toBe(403);
  });
});
