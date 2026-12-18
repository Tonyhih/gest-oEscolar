import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// Avaliação contínua: 5 AC por trimestre; MAC = média ponderada das lançadas, com os pesos da classe.
let ctx, turmaA7, turmaA6, lp, classe7, graca, helder, isabel;
const notas = (turma, disciplina, t) => `/turmas/${turma}/disciplinas/${disciplina}/notas?trimestre=${t}`;
const linhaDe = (r, aluno) => r.body.find((l) => l.matricula === aluno.matricula);
const notaDe = (aluno, t) => ctx.um('SELECT * FROM notas WHERE matricula_id = $1 AND disciplina_id = $2 AND trimestre = $3',
  [aluno.matricula, lp, t]);

beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  turmaA6 = await turmaDe(ctx, 'LDA-101', '6');
  lp = await disciplinaDe(ctx, 'LDA-101', 'LP');
  classe7 = (await ctx.um(`SELECT c.id FROM classes c JOIN escolas e ON e.id = c.escola_id
                           WHERE e.codigo = 'LDA-101' AND c.codigo = '7'`)).id;
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  helder = await alunoPorNome(ctx, 'Hélder Cassoma');
  isabel = await alunoPorNome(ctx, 'Isabel Ndala');
});

describe('Pesos das avaliações contínuas (por classe)', () => {
  it('por omissão cada AC vale 20%, e a turma mostra os pesos da classe', async () => {
    const t = await ctx.como(A.lurdes).get(`/turmas/${turmaA7}`);
    expect(t.body.avaliacao.pesosAc).toEqual([20, 20, 20, 20, 20]);
    const classes = await ctx.como(A.director).get('/classes');
    expect(classes.body.find((c) => c.id === classe7).pesosAc).toEqual([20, 20, 20, 20, 20]);
  });

  it('os pesos têm de ser 5 inteiros que somam 100%, e só a direcção os muda', async () => {
    expect((await ctx.como(A.director).patch(`/classes/${classe7}`).send({ pesosAc: [20, 20, 20, 20, 10] })).status).toBe(400);
    expect((await ctx.como(A.director).patch(`/classes/${classe7}`).send({ pesosAc: [50, 50] })).status).toBe(400);
    expect((await ctx.como(A.director).patch(`/classes/${classe7}`).send({ pesosAc: [20.5, 19.5, 20, 20, 20] })).status).toBe(400);
    expect((await ctx.como(A.secretaria).patch(`/classes/${classe7}`).send({ pesosAc: [10, 20, 30, 20, 20] })).status).toBe(403);
  });
});

describe('Lançamento das avaliações contínuas', () => {
  it('MAC = média das 5 AC com pesos iguais; a MT usa o MAC calculado', async () => {
    const r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: graca.matricula, ac: [10, 12, 14, 16, 18], npp: 11, npt: 13 }]);
    expect(r.status).toBe(200);
    expect(linhaDe(r, graca)).toMatchObject({ ac: [10, 12, 14, 16, 18], mac: 14, npp: 11, npt: 13, mt: 38 / 3 });
  });

  it('com AC em falta, os pesos das lançadas são reajustados', async () => {
    const r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: graca.matricula, ac: [10, null, 15, null, null], npp: 11, npt: 13 }]);
    expect(linhaDe(r, graca)).toMatchObject({ ac: [10, null, 15, null, null], mac: 12.5 });
  });

  it('a grelha grava-se de uma vez; uma matrícula repetida fica com a última linha', async () => {
    const r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1)).send([
      { matricula: graca.matricula, ac: [10, 10, 10, 10, 10], npp: 10, npt: 10 },
      { matricula: isabel.matricula, ac: [16, 16, null, null, null], npp: 15, npt: null },
      { matricula: graca.matricula, ac: [12, 12, 12, 12, 12], npp: 14, npt: 16 },
    ]);
    expect(r.status).toBe(200);
    expect(linhaDe(r, graca)).toMatchObject({ ac: [12, 12, 12, 12, 12], mac: 12, npp: 14, npt: 16, mt: 14 });
    expect(linhaDe(r, isabel)).toMatchObject({ ac: [16, 16, null, null, null], mac: 16, npp: 15, npt: null, mt: null });
  });

  it('um "mac" enviado pelo cliente é ignorado', async () => {
    const r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: graca.matricula, mac: 20, ac: [8, 8, 8, 8, 8], npp: 11, npt: 13 }]);
    expect(linhaDe(r, graca).mac).toBe(8);
  });

  it('uma nota antiga, sem AC, mantém o MAC até o professor lançar avaliações contínuas', async () => {
    const antiga = await notaDe(helder, 1);
    expect(antiga.ac1).toBeNull();
    expect(antiga.mac).not.toBeNull();

    // Só as provas: o MAC antigo fica
    let r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1)).send([{ matricula: helder.matricula, npp: 15, npt: 15 }]);
    expect(linhaDe(r, helder)).toMatchObject({ ac: [null, null, null, null, null], mac: antiga.mac, npp: 15, npt: 15 });

    // Com AC: o MAC passa a ser calculado
    r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: helder.matricula, ac: [16, null, null, null, null], npp: 15, npt: 15 }]);
    expect(linhaDe(r, helder)).toMatchObject({ mac: 16, mt: (16 + 15 + 15) / 3 });

    // Se o professor apagar as AC, o MAC fica vazio (não volta ao antigo)
    r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1)).send([{ matricula: helder.matricula, npp: 15, npt: 15 }]);
    expect(linhaDe(r, helder)).toMatchObject({ mac: null, mt: null });
  });

  it('RN05: as AC respeitam a escala da classe (0–10 na 6.ª) e o intervalo 0–20', async () => {
    const celeste = await alunoPorNome(ctx, 'Celeste Tchipa');
    const r = await ctx.como(A.lurdes).put(notas(turmaA6, lp, 1))
      .send([{ matricula: celeste.matricula, ac: [8, 11, null, null, null] }]);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toBe('ESCALA');
    expect(r.body.detalhes).toEqual([{ campo: 'body.0.ac.1', mensagem: 'Máximo 10.' }]);

    expect((await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: graca.matricula, ac: [21, null, null, null, null] }])).status).toBe(400);
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: graca.matricula, ac: [10, 10] }])).status).toBe(400); // têm de ser 5
  });

  it('as AC são lançadas nos três trimestres', async () => {
    await ctx.bd.query(`UPDATE trimestres SET aberto = true
      WHERE ano_lectivo_id = (SELECT ano_lectivo_id FROM turmas WHERE id = $1)`, [turmaA7]);
    for (const t of [2, 3]) {
      const r = await ctx.como(A.lurdes).put(notas(turmaA7, lp, t))
        .send([{ matricula: isabel.matricula, ac: [t * 4, null, null, null, null], npp: 10, npt: 10 }]);
      expect(r.status).toBe(200);
      expect(linhaDe(r, isabel)).toMatchObject({ trimestre: t, mac: t * 4 });
    }
  });
});

describe('Mudança de pesos', () => {
  it('recalcula o MAC dos trimestres não publicados; os publicados ficam como estão', async () => {
    // Isabel: AC no 1.º e no 2.º trimestre; o 1.º é publicado antes da mudança
    await ctx.como(A.lurdes).put(notas(turmaA7, lp, 1))
      .send([{ matricula: isabel.matricula, ac: [10, 20, null, null, null], npp: 10, npt: 10 }]);
    await ctx.como(A.lurdes).put(notas(turmaA7, lp, 2))
      .send([{ matricula: isabel.matricula, ac: [10, 20, null, null, null], npp: 10, npt: 10 }]);
    expect((await notaDe(isabel, 1)).mac).toBe(15);
    await ctx.bd.query(`INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por)
      SELECT t.escola_id, t.id, 1, u.id FROM turmas t, utilizadores u WHERE t.id = $1 AND u.email = $2`, [turmaA7, A.director]);

    const r = await ctx.como(A.director).patch(`/classes/${classe7}`).send({ pesosAc: [10, 30, 20, 20, 20] });
    expect(r.status).toBe(200);
    expect(r.body.pesosAc).toEqual([10, 30, 20, 20, 20]);

    expect((await notaDe(isabel, 1)).mac).toBe(15);                    // publicado: fica
    expect((await notaDe(isabel, 2)).mac).toBe((10 * 10 + 20 * 30) / 40); // 17,5
    expect((await notaDe(helder, 2)).ac1).toBeNull();                   // notas antigas não mudam

    const aud = await ctx.um(`SELECT depois FROM auditoria WHERE entidade = 'classe' AND entidade_id = $1
                              ORDER BY criado_em DESC LIMIT 1`, [classe7]);
    expect(aud.depois.macsRecalculados).toBeGreaterThanOrEqual(1);

    // Os lançamentos seguintes usam os novos pesos
    const novo = await ctx.como(A.lurdes).put(notas(turmaA7, lp, 3))
      .send([{ matricula: isabel.matricula, ac: [10, 20, null, null, null], npp: 10, npt: 10 }]);
    expect(linhaDe(novo, isabel).mac).toBe(17.5);
  });
});

describe('Correcção pelo director (nota publicada)', () => {
  it('corrigir uma AC recalcula o MAC e fica na auditoria com o MAC antes e depois', async () => {
    const n = await notaDe(isabel, 1); // AC [10, 20] com os pesos antigos → MAC 15
    const r = await ctx.como(A.director).post(`/notas/${n.id}/correccoes`)
      .send({ campo: 'ac2', valor: 10, justificacao: 'Erro de transcrição da avaliação' });
    expect(r.status).toBe(200);
    const depois = await notaDe(isabel, 1);
    expect(depois).toMatchObject({ ac2: 10, mac: 10 }); // pesos actuais 10% e 30%: (10×10 + 10×30) / 40
    expect(r.body.mts[0]).toBe(10);

    const aud = await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'corrigir_nota' AND entidade_id = $1`, [n.id]);
    expect(aud.antes).toMatchObject({ trimestre: 1, ac2: 20, mac: 15 });
    expect(aud.depois).toMatchObject({ ac2: 10, mac: 10 });
  });

  it('o MAC de uma nota com AC não se corrige directamente', async () => {
    const n = await notaDe(isabel, 1);
    const r = await ctx.como(A.director).post(`/notas/${n.id}/correccoes`)
      .send({ campo: 'mac', valor: 12, justificacao: 'Tentativa de corrigir o MAC' });
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/avaliações contínuas/);
  });

  it('o MAC de uma nota antiga, sem AC, continua a poder ser corrigido', async () => {
    const n = await notaDe(await alunoPorNome(ctx, 'Luzia Kapinga'), 1);
    expect(n.ac1).toBeNull();
    const r = await ctx.como(A.director).post(`/notas/${n.id}/correccoes`)
      .send({ campo: 'mac', valor: 12, justificacao: 'Correcção de uma nota antiga' });
    expect(r.status).toBe(200);
  });
});

describe('Mini-pauta', () => {
  it('sai em PDF com as AC, o MAC e as provas', async () => {
    const r = await ctx.como(A.lurdes).get(`/turmas/${turmaA7}/disciplinas/${lp}/mini-pauta?trimestre=1`)
      .buffer(true).parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('outra escola não vê os pesos nem as notas', async () => {
    expect((await ctx.como(B.director).patch(`/classes/${classe7}`).send({ pesosAc: [20, 20, 20, 20, 20] })).status).toBe(404);
    expect((await ctx.como(B.director).get(notas(turmaA7, lp, 1))).status).toBe(404);
  });
});
