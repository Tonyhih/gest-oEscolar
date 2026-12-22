import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, alunoPorNome } from './contexto.js';

// Certificados segundo os quatro modelos do MED (todos os dados são fictícios).
let ctx;
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const ehPdf = (r) => r.status === 200 && r.headers['content-type'] === 'application/pdf' && r.body.subarray(0, 5).toString() === '%PDF-';
const DADOS_PESSOAIS = {
  nomePai: 'Pai Fictício', nomeMae: 'Mãe Fictícia', naturalidade: 'Huambo', municipioNaturalidade: 'Huambo',
  provinciaNaturalidade: 'Huambo', documento: { tipo: 'bi', numero: '000000000HO000' },
  documentoEmissaoLocal: 'Huambo', documentoEmissaoData: '2024-03-01',
};
const sigla = (escola, s) => ctx.um(`SELECT d.id FROM disciplinas d JOIN escolas e ON e.id = d.escola_id
                                     WHERE e.codigo = $1 AND d.sigla = $2`, [escola, s]).then((r) => r.id);
const porNome = (r, nome) => r.body.disciplinas.find((d) => d.nome === nome);

beforeAll(async () => {
  ctx = await criarContexto();
});

describe('Ensino Primário: disciplinas que só existem em algumas classes', () => {
  // Esperança Nzinga está na 6.ª classe (MFD 4, exame 6 → CF 5 em todas). A 2.ª e a 4.ª vêm do histórico,
  // com Estudo do Meio (só na 2.ª e na 4.ª); Ciências da Natureza, História e EMC só existem na 6.ª.
  let esperanca;
  beforeAll(async () => {
    esperanca = await alunoPorNome(ctx, 'Esperança Nzinga');
    const escola = await ctx.um(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`);
    const em = await ctx.um(`INSERT INTO disciplinas (escola_id, nome, sigla) VALUES ($1, 'Estudo do Meio', 'EM') RETURNING id`, [escola.id]);
    const [lp, mat] = [await sigla('LDA-101', 'LP'), await sigla('LDA-101', 'MAT')];
    for (const [classe, ano, base] of [['2', '2022/2023', 6], ['4', '2024/2025', 7]]) {
      const r = await ctx.como(A.secretaria).put(`/alunos/${esperanca.id}/historico/${classe}`).send({ anoLectivo: ano,
        notas: [{ disciplina: lp, notaFinal: base }, { disciplina: mat, notaFinal: base + 1 }, { disciplina: em.id, notaFinal: base + 2 }] });
      expect(r.status).toBe(200);
    }
  });

  it('a média de cada disciplina conta só as classes em que ela existe', async () => {
    const r = await ctx.como(A.secretaria).get(`/alunos/${esperanca.id}/certificados/previa?ciclo=primario`);
    expect(r.status).toBe(200);
    // LP (6 + 7 + 5) / 3 = 6 · MAT (7 + 8 + 5) / 3 = 6,67 → 7 · Estudo do Meio (8 + 9) / 2 = 8,5 → 9 · CN, HIS e EMC: 5
    expect(porNome(r, 'Língua Portuguesa')).toMatchObject({ notas: [6, 7, 5], existe: [true, true, true], media: 6 });
    expect(porNome(r, 'Matemática')).toMatchObject({ notas: [7, 8, 5], media: 7 });
    expect(porNome(r, 'Estudo do Meio')).toMatchObject({ notas: [8, 9, null], existe: [true, true, false], media: 9 });
    expect(porNome(r, 'Ciências da Natureza')).toMatchObject({ notas: [null, null, 5], existe: [false, false, true], media: 5 });
    // (6 + 7 + 9 + 5 + 5 + 5) / 6 = 6,17 → 6
    expect(r.body).toMatchObject({ mediaGeral: 6, emFalta: [] });
  });

  it('emite o certificado do Ensino Primário com os dados completos', async () => {
    await ctx.como(A.secretaria).patch(`/alunos/${esperanca.id}`).send(DADOS_PESSOAIS);
    const r = await ctx.como(A.secretaria).post(`/alunos/${esperanca.id}/certificados`)
      .send({ ciclo: 'primario', livroRegisto: '12', folhaRegisto: '34' });
    expect(r.status).toBe(201);
    expect(ehPdf(await comoPdf(ctx.como(A.secretaria).get(`/documentos/${r.body.id}/pdf`)))).toBe(true);
    const lista = await ctx.como(A.secretaria).get(`/alunos/${esperanca.id}/documentos`);
    expect(lista.body[0]).toMatchObject({ tipo: 'certificado', ciclo: 'primario' });
  });
});

describe('II Ciclo técnico-profissional: MA, PAP, NEC e Classificação Final do Curso', () => {
  // Zacarias Mbumba está na 13.ª (estágio 15, TFC 14); a 10.ª, a 11.ª e a 12.ª vêm do histórico.
  let zacarias;
  beforeAll(async () => {
    zacarias = await alunoPorNome(ctx, 'Zacarias Mbumba');
    const ids = Object.fromEntries(await Promise.all(['LP', 'MAT', 'PROG', 'TIC', 'ING', 'EF'].map(async (s) => [s, await sigla('HBO-201', s)])));
    for (const [classe, ano, base] of [['10', '2023/2024', 11], ['11', '2024/2025', 12], ['12', '2025/2026', 13]]) {
      const notas = Object.entries(ids).map(([s, id]) => ({ disciplina: id, notaFinal: s === 'PROG' ? base + 3 : base }));
      expect((await ctx.como(B.secretaria).put(`/alunos/${zacarias.id}/historico/${classe}`).send({ anoLectivo: ano, notas })).status).toBe(200);
    }
  });

  // Desde a migração 042 a fórmula é da escola e, por omissão, a do modelo oficial: (2 × PC + PAP) / 3
  it('agrupa por componente de formação e, por omissão, calcula (2 × PC + PAP) / 3', async () => {
    const r = await ctx.como(B.secretaria).get(`/alunos/${zacarias.id}/certificados/previa?ciclo=ii_ciclo_tecnico`);
    expect(r.status).toBe(200);
    expect(r.body.curso).toEqual({ nome: 'Técnico de Informática', ramo: 'tecnico_profissional' });
    expect(r.body.disciplinas.map((d) => d.componente)).toEqual(['sociocultural', 'sociocultural', 'sociocultural', 'cientifica', 'tecnica', 'tecnica']);
    // Programação (14 + 15 + 16) / 3 = 15; as outras (11 + 12 + 13) / 3 = 12
    expect(porNome(r, 'Técnicas e Linguagens de Programação').media).toBe(15);
    // PC (= MA) = (5 × 12 + 15) / 6 = 12,5 → 13; CFC = (2 × 13 + 14) / 3 = 13,33 → 13
    expect(r.body.tecnico).toEqual({ ma: 13, pap: 14, nec: 15, cfc: 13, formula: '2pc_pap' });
    expect(r.body.mediaGeral).toBe(13);
    expect(r.body.emFalta).toEqual([]);
  });

  it('com a fórmula (4×MA + PAP + NEC) / 6 escolhida pela escola', async () => {
    expect((await ctx.como(B.director).patch('/escola').send({ formulaCfcTecnico: '4ma_pap_nec' })).status).toBe(200);
    const r = await ctx.como(B.secretaria).get(`/alunos/${zacarias.id}/certificados/previa?ciclo=ii_ciclo_tecnico`);
    // CFC = (4 × 13 + 14 + 15) / 6 = 13,5 → 14
    expect(r.body.tecnico).toEqual({ ma: 13, pap: 14, nec: 15, cfc: 14, formula: '4ma_pap_nec' });
    expect(r.body.mediaGeral).toBe(14);
    await ctx.como(B.director).patch('/escola').send({ formulaCfcTecnico: '2pc_pap' });
  });

  it('emite e imprime o certificado do técnico-profissional', async () => {
    await ctx.como(B.secretaria).patch(`/alunos/${zacarias.id}`).send(DADOS_PESSOAIS);
    const r = await ctx.como(B.secretaria).post(`/alunos/${zacarias.id}/certificados`)
      .send({ ciclo: 'ii_ciclo_tecnico', livroRegisto: '5', folhaRegisto: '18' });
    expect(r.status).toBe(201);
    expect(ehPdf(await comoPdf(ctx.como(B.secretaria).get(`/documentos/${r.body.id}/pdf`)))).toBe(true);
  });

  it('sem as notas do estágio e da PAP, diz o que falta; o certificado do geral não serve a um curso técnico', async () => {
    const albertina = await alunoPorNome(ctx, 'Albertina Sakaita');
    // A fórmula oficial não usa a nota do estágio; a outra pede-a
    let r = await ctx.como(B.secretaria).get(`/alunos/${albertina.id}/certificados/previa?ciclo=ii_ciclo_tecnico`);
    expect(r.body.emFalta).toContain('nota da prova de aptidão profissional (PAP: nota do TFC)');
    expect(r.body.emFalta).not.toContain('nota do estágio curricular (NEC)');
    await ctx.como(B.director).patch('/escola').send({ formulaCfcTecnico: '4ma_pap_nec' });
    r = await ctx.como(B.secretaria).get(`/alunos/${albertina.id}/certificados/previa?ciclo=ii_ciclo_tecnico`);
    await ctx.como(B.director).patch('/escola').send({ formulaCfcTecnico: '2pc_pap' });
    expect(r.body.emFalta).toEqual(expect.arrayContaining([
      'nota do estágio curricular (NEC)', 'nota da prova de aptidão profissional (PAP: nota do TFC)']));
    const geral = await ctx.como(B.secretaria).get(`/alunos/${zacarias.id}/certificados/previa?ciclo=ii_ciclo_geral`);
    expect(geral.body.emFalta).toContain('o curso Técnico de Informática é técnico-profissional: escolha o certificado do II Ciclo técnico-profissional');
    expect(geral.body.completo).toBe(false);
  });
});

describe('II Ciclo geral: área, Formação Geral / Específica / Opção', () => {
  // Um curso do ensino geral criado só para o teste: a 12.ª está no sistema, a 10.ª e a 11.ª no histórico.
  let aluno;
  beforeAll(async () => {
    const e = await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`);
    const ano = await ctx.um('SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo', [e.id]);
    const curso = await ctx.um(`INSERT INTO cursos (escola_id, nome, sigla, ramo) VALUES ($1, 'Ciências Económicas e Jurídicas', 'CEJ', 'geral')
                                RETURNING id`, [e.id]);
    const classe = await ctx.um(`INSERT INTO classes (escola_id, codigo, ramo, escala_maxima, nota_minima_aprovacao, minimo_negativa)
                                 VALUES ($1, '12', 'geral', 20, 10, 7) RETURNING id`, [e.id]);
    const plano = await ctx.um('INSERT INTO planos_curriculares (escola_id, classe_id, curso_id) VALUES ($1, $2, $3) RETURNING id',
      [e.id, classe.id, curso.id]);
    const d = Object.fromEntries(await Promise.all(['LP', 'MAT', 'PROG', 'TIC', 'ING', 'EF'].map(async (s) => [s, await sigla('HBO-201', s)])));
    // A Educação Física só existe na 10.ª e na 11.ª; TIC e PROG são de opção (o aluno escolheu TIC)
    for (const [s, componente] of [['LP', 'geral'], ['ING', 'geral'], ['MAT', 'especifica'], ['TIC', 'opcao'], ['PROG', 'opcao']]) {
      await ctx.um('INSERT INTO plano_disciplinas (escola_id, plano_id, disciplina_id, componente) VALUES ($1, $2, $3, $4)',
        [e.id, plano.id, d[s], componente]);
    }
    const turma = await ctx.um(`INSERT INTO turmas (escola_id, ano_lectivo_id, classe_id, curso_id, nome, turno, capacidade)
                                VALUES ($1, $2, $3, $4, 'G', 'tarde', 40) RETURNING id`, [e.id, ano.id, classe.id, curso.id]);
    aluno = (await ctx.como(B.secretaria).post('/alunos').send({ nome: 'Aluno Fictício do Geral', dataNascimento: '2008-05-05', sexo: 'M' })).body;
    const m = await ctx.um(`INSERT INTO matriculas (escola_id, aluno_id, turma_id, ano_lectivo_id, tipo)
                            VALUES ($1, $2, $3, $4, 'matricula') RETURNING id`, [e.id, aluno.id, turma.id, ano.id]);
    const lancador = await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'secretaria'`, [e.id]);
    for (const [s, v] of [['LP', 16], ['ING', 13], ['MAT', 16], ['TIC', 17]]) {
      for (const t of [1, 2, 3]) {
        await ctx.um(`INSERT INTO notas (escola_id, matricula_id, disciplina_id, trimestre, mac, npp, npt, lancada_por, ano)
                      VALUES ($1, $2, $3, $4, $5, $5, $5, $6, (SELECT ano FROM matriculas WHERE id = $2))`, [e.id, m.id, d[s], t, v, lancador.id]);
      }
    }
    for (const [classe, anoH, notas] of [['10', '2024/2025', { LP: 14, ING: 13, MAT: 12, EF: 16 }], ['11', '2025/2026', { LP: 15, ING: 13, MAT: 14, EF: 15 }]]) {
      const r = await ctx.como(B.secretaria).put(`/alunos/${aluno.id}/historico/${classe}`).send({ anoLectivo: anoH,
        notas: Object.entries(notas).map(([s, notaFinal]) => ({ disciplina: d[s], notaFinal })) });
      expect(r.status).toBe(200);
    }
  });

  it('a área é o curso; as disciplinas vêm agrupadas e a opção não escolhida não conta', async () => {
    const r = await ctx.como(B.secretaria).get(`/alunos/${aluno.id}/certificados/previa?ciclo=ii_ciclo_geral`);
    expect(r.status).toBe(200);
    expect(r.body.curso).toEqual({ nome: 'Ciências Económicas e Jurídicas', ramo: 'geral' });
    expect(r.body.disciplinas.map((x) => [x.nome, x.componente, x.media])).toEqual([
      ['Inglês', 'geral', 13],
      ['Língua Portuguesa', 'geral', 15],                       // (14 + 15 + 16) / 3
      ['Matemática', 'especifica', 14],                          // (12 + 14 + 16) / 3
      ['Tecnologias de Informação e Comunicação', 'opcao', 17],   // só na 12.ª
      ['Técnicas e Linguagens de Programação', 'opcao', null],    // opção não escolhida: «—»
      ['Educação Física', null, 16],                              // (16 + 15) / 2 = 15,5 → 16; só na 10.ª e na 11.ª
    ]);
    expect(porNome(r, 'Técnicas e Linguagens de Programação').naoFrequentada).toBe(true);
    expect(porNome(r, 'Educação Física').existe).toEqual([true, true, false]);
    // (15 + 13 + 14 + 17 + 16) / 5 = 15
    expect(r.body).toMatchObject({ mediaGeral: 15, emFalta: [], dadosEmFalta: expect.arrayContaining(['nome do pai']) });
  });

  it('emite o certificado do II Ciclo geral, e a nacionalidade fica na ficha do aluno', async () => {
    const p = await ctx.como(B.secretaria).patch(`/alunos/${aluno.id}`).send({ ...DADOS_PESSOAIS, nacionalidade: 'Angolana' });
    expect(p.body.nacionalidade).toBe('Angolana');
    const r = await ctx.como(B.secretaria).post(`/alunos/${aluno.id}/certificados`).send({ ciclo: 'ii_ciclo_geral', livroRegisto: '42' });
    expect(r.status).toBe(201);
    expect(ehPdf(await comoPdf(ctx.como(B.secretaria).get(`/documentos/${r.body.id}/pdf`)))).toBe(true);
  });
});

describe('Componentes de formação nos planos curriculares', () => {
  it('o plano guarda e devolve o componente de cada disciplina', async () => {
    const classe = await ctx.um(`SELECT c.id FROM classes c JOIN escolas e ON e.id = c.escola_id WHERE e.codigo = 'HBO-201' AND c.codigo = '10'`);
    const curso = await ctx.um(`SELECT cu.id FROM cursos cu JOIN escolas e ON e.id = cu.escola_id WHERE e.codigo = 'HBO-201' AND cu.sigla = 'TI'`);
    const r = await ctx.como(B.director).get(`/planos-curriculares?classe=${classe.id}&curso=${curso.id}`);
    expect(r.status).toBe(200);
    const lp = r.body[0].disciplinas.find((x) => x.sigla === 'LP');
    expect(lp.componente).toBe('sociocultural');
    const disciplinas = r.body[0].disciplinas.map((x) => ({ disciplina: x.disciplina, chave: x.chave, componente: x.sigla === 'EF' ? 'cientifica' : x.componente }));
    const put = await ctx.como(B.director).put(`/planos-curriculares/${r.body[0].id}`).send({ disciplinas });
    expect(put.status).toBe(200);
    expect(put.body.disciplinas.find((x) => x.sigla === 'EF').componente).toBe('cientifica');
    const mau = await ctx.como(B.director).put(`/planos-curriculares/${r.body[0].id}`)
      .send({ disciplinas: [{ disciplina: lp.disciplina, componente: 'inventado' }] });
    expect(mau.status).toBe(400);
  });
});

describe('Retirar e juntar disciplinas do plano curricular', () => {
  it('retirar uma disciplina não apaga as notas; ao juntá-la de novo, volta ao plano; tudo na auditoria', async () => {
    const escola = await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`);
    // Um plano da escola com uma disciplina que já tem notas lançadas
    const alvo = await ctx.um(`SELECT pd.plano_id, p.classe_id, pd.disciplina_id, count(n.id)::int AS notas
      FROM plano_disciplinas pd JOIN planos_curriculares p ON p.id = pd.plano_id
      JOIN turmas t ON t.classe_id = p.classe_id AND t.curso_id IS NOT DISTINCT FROM p.curso_id
      JOIN matriculas m ON m.turma_id = t.id JOIN notas n ON n.matricula_id = m.id AND n.disciplina_id = pd.disciplina_id
      WHERE p.escola_id = $1 GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 1`, [escola.id]);
    expect(alvo?.notas).toBeGreaterThan(0);
    const antes = (await ctx.como(B.director).get(`/planos-curriculares?classe=${alvo.classe_id}`)).body.find((p) => p.id === alvo.plano_id);
    const linha = (x) => ({ disciplina: x.disciplina, chave: x.chave, cargaHorariaSemanal: x.cargaHorariaSemanal ?? undefined, componente: x.componente ?? undefined });
    const ficam = antes.disciplinas.filter((x) => x.disciplina !== alvo.disciplina_id).map(linha);

    const sem = await ctx.como(B.director).put(`/planos-curriculares/${alvo.plano_id}`).send({ disciplinas: ficam });
    expect(sem.status).toBe(200);
    expect(sem.body.disciplinas.some((x) => x.disciplina === alvo.disciplina_id)).toBe(false);
    const notas = await ctx.um('SELECT count(*)::int AS n FROM notas WHERE disciplina_id = $1', [alvo.disciplina_id]);
    expect(notas.n).toBeGreaterThanOrEqual(alvo.notas);
    const a = await ctx.um(`SELECT antes, depois FROM auditoria WHERE entidade_id = $1 AND accao = 'substituir' ORDER BY criado_em DESC LIMIT 1`, [alvo.plano_id]);
    expect(a.antes.disciplinas.some((x) => x.disciplina === alvo.disciplina_id)).toBe(true);
    expect(a.depois.disciplinas.some((x) => x.disciplina === alvo.disciplina_id)).toBe(false);

    const de = await ctx.como(B.director).put(`/planos-curriculares/${alvo.plano_id}`).send({ disciplinas: antes.disciplinas.map(linha) });
    expect(de.status).toBe(200);
    expect(de.body.disciplinas.map((x) => x.disciplina).sort()).toEqual(antes.disciplinas.map((x) => x.disciplina).sort());
  });
});

