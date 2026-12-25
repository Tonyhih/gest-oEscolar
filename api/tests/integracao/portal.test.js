import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, alunoPorNome, CAL } from './contexto.js';

let ctx, graca, isabel, helder, turmaA7, joana;

/** Entra com a palavra-passe provisória e troca-a, como no primeiro acesso. */
async function primeiroAcesso(email, provisoria) {
  const token = await ctx.token(email, provisoria);
  const r = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${token}`)
    .send({ actual: provisoria, nova: 'PortalNovo#1' });
  expect(r.status).toBe(200);
  // As sessões abertas antes da troca terminam: continua com o token novo
  ctx.guardarToken(email, r.body.token);
}

beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny');      // 7.ª A, todas as notas 14
  isabel = await alunoPorNome(ctx, 'Isabel Ndala');     // 7.ª A, outro aluno
  helder = await alunoPorNome(ctx, 'Hélder Cassoma');   // 7.ª A
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  joana = await ctx.um(`SELECT e.id FROM encarregados e WHERE e.nome = 'Joana Lukeny'`); // encarregada da Graça
});

describe('Contas do portal', () => {
  it('a secretaria dá acesso ao encarregado; não se cria duas vezes', async () => {
    const r = await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/acesso-portal`).send({ email: 'joana@familia.test' });
    expect(r.status).toBe(201);
    expect(r.body.utilizador).toMatchObject({ perfil: 'encarregado', email: 'joana@familia.test' });
    await primeiroAcesso('joana@familia.test', r.body.palavraPasseProvisoria);
    expect((await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/acesso-portal`).send({ email: 'outro@familia.test' })).status).toBe(409);
    const ficha = await ctx.como(A.secretaria).get(`/alunos/${graca.id}`);
    expect(ficha.body.encarregados[0].encarregado.acessoPortal).toBe(true);
  });

  it('um professor não cria contas do portal; outra escola não vê o encarregado', async () => {
    expect((await ctx.como(A.adao).post(`/alunos/${helder.id}/acesso-portal`).send({ email: 'x@y.test' })).status).toBe(403);
    expect((await ctx.como(B.secretaria).post(`/encarregados/${joana.id}/acesso-portal`).send({ email: 'x@y.test' })).status).toBe(404);
  });
});

describe('O que o encarregado vê', () => {
  it('só os seus educandos', async () => {
    const r = await ctx.como('joana@familia.test').get('/portal/educandos');
    expect(r.body.map((a) => a.nome)).toEqual(['Graça Lukeny']);
    expect((await ctx.como('joana@familia.test').get(`/portal/alunos/${isabel.id}`)).status).toBe(404);
  });

  it('não acede ao resto do sistema', async () => {
    for (const caminho of ['/turmas', '/alunos', `/alunos/${graca.id}`, '/matriculas', '/painel']) {
      expect((await ctx.como('joana@familia.test').get(caminho)).status).toBe(403);
    }
  });

  it('antes da publicação, não vê nenhuma nota (mas vê as faltas)', async () => {
    const r = await ctx.como('joana@familia.test').get(`/portal/alunos/${graca.id}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ tipo: 'notas', trimestresPublicados: [], situacao: null,
      matricula: { turma: '7.ª A', directorTurma: 'Adão Ngola (fictício)' } });
    expect(r.body.disciplinas.every((d) => d.trimestres.every((t) => t === null))).toBe(true);
    expect(r.body.faltas.length).toBeGreaterThan(0); // a Graça tem faltas no seed
  });

  it('vê cada falta com a data e os contactos da escola com as instruções de pagamento', async () => {
    const r = await ctx.como('joana@familia.test').get(`/portal/alunos/${graca.id}`);
    const total = r.body.faltas.reduce((n, f) => n + f.justificadas + f.injustificadas, 0);
    expect(r.body.faltasLista).toHaveLength(total);
    expect(r.body.faltasLista[0]).toMatchObject({ data: expect.anything(), disciplina: expect.any(String), estado: expect.any(String) });
    const datas = r.body.faltasLista.map((f) => String(f.data).slice(0, 10));
    expect([...datas].sort().reverse()).toEqual(datas); // as mais recentes primeiro
    expect(r.body.escola).toMatchObject({ nome: 'Complexo Escolar Fictício n.º 101', telefone: '+244 222 000 101',
      horarioAtendimento: expect.any(String), instrucoesPagamento: expect.stringContaining('secretaria') });
  });

  it('a direcção altera os contactos da escola; um valor vazio apaga-o', async () => {
    const r = await ctx.como(A.director).patch('/escola').send({ telefone: '+244 923 000 000', emailContacto: 'Geral@Escola.test', morada: '' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ telefone: '+244 923 000 000', emailContacto: 'geral@escola.test', morada: null,
      horarioAtendimento: 'Segunda a sexta, das 8h00 às 15h00' });
    expect((await ctx.como(A.director).patch('/escola').send({ emailContacto: 'nao-e-email' })).status).toBe(400);
    expect((await ctx.como(A.secretaria).patch('/escola').send({ telefone: '+244 900 000 000' })).status).toBe(403);
    const portal = await ctx.como('joana@familia.test').get(`/portal/alunos/${graca.id}`);
    expect(portal.body.escola).toMatchObject({ telefone: '+244 923 000 000', morada: null });
  });

  it('depois de publicado o 1.º trimestre, vê as MT desse trimestre e mais nenhuma', async () => {
    expect((await ctx.como(A.adao).post(`/turmas/${turmaA7}/trimestres/1/publicar`)).status).toBe(200);
    const r = await ctx.como('joana@familia.test').get(`/portal/alunos/${graca.id}`);
    expect(r.body.trimestresPublicados).toEqual([1]);
    expect(r.body.disciplinas.find((d) => d.sigla === 'LP').trimestres).toEqual([14, null, null]);
    expect(r.body.situacao).toBeNull();
  });

  it('vê o MAC, a prova do professor, a prova trimestral e a MT de cada trimestre publicado (e nada dos outros)', async () => {
    const n = await ctx.um(`SELECT ac1, ac2, ac3, ac4, ac5, mac, npp, npt, mt FROM notas n JOIN disciplinas d ON d.id = n.disciplina_id
      WHERE n.matricula_id = $1 AND d.sigla = 'LP' AND n.trimestre = 1`, [graca.matricula]);
    const r = await ctx.como('joana@familia.test').get(`/portal/alunos/${graca.id}`);
    expect(r.body.nomesProvas).toEqual(['NPP', 'NPT']);
    const lp = r.body.disciplinas.find((d) => d.sigla === 'LP');
    const num = (v) => (v === null ? null : Number(v));
    expect(lp.avaliacoes[0]).toEqual({ ac: [n.ac1, n.ac2, n.ac3, n.ac4, n.ac5].map(num), mac: Number(n.mac), npp: Number(n.npp),
      npt: Number(n.npt), mt: Number(n.mt), soMac: false });
    expect(lp.avaliacoes[1]).toBeNull();
    expect(lp.avaliacoes[2]).toBeNull();
  });

  it('com o 3.º trimestre publicado, vê as notas finais e a situação', async () => {
    await ctx.como(A.director).post(`/turmas/${turmaA7}/trimestres/2/publicar`);
    await ctx.como(A.director).post(`/turmas/${turmaA7}/trimestres/3/publicar`);
    const r = await ctx.como('joana@familia.test').get(`/portal/alunos/${graca.id}`);
    expect(r.body.trimestresPublicados).toEqual([1, 2, 3]);
    expect(r.body.disciplinas.find((d) => d.sigla === 'MAT')).toMatchObject({ trimestres: [14, 14, 14], notaFinal: 14 });
    expect(r.body.situacao.situacao).toBe('transita');
  });
});

describe('O que o aluno vê', () => {
  it('o aluno com conta (o Hélder, do seed) vê-se só a si próprio; não se cria outra conta', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${helder.id}/acesso-portal`).send({ email: 'helder@aluno.test' });
    expect(r.status).toBe(409);
    const HELDER = 'LDA-101-0008';
    expect((await ctx.como(HELDER).get('/portal/educandos')).body.map((a) => a.nome)).toEqual(['Hélder Cassoma']);
    const resumo = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}`);
    expect(resumo.body.situacao.situacao).toBe('transita'); // negativas 9 e 8, fora das disciplinas-chave
    expect((await ctx.como(HELDER).get(`/portal/alunos/${graca.id}`)).status).toBe(404);
    expect((await ctx.como(A.secretaria).get(`/alunos/${helder.id}`)).body.acessoPortal).toBe(true);
  });
});

describe('«Não transita» só aparece depois do conselho de notas', () => {
  const conselho = () => `/turmas/${turmaA7}/conselho`;
  const situacao = async () => (await ctx.como('isabel@aluno.test').get(`/portal/alunos/${isabel.id}`)).body.situacao;
  const espera = { situacao: 'pendente', negativas: 0, motivos: ['O resultado sai depois do conselho de notas.'], aguarda: 'conselho' };

  it('antes do conselho e com ele aberto, a Isabel (negativa 7) vê que falta o conselho, sem o resultado', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${isabel.id}/acesso-portal`).send({ email: 'isabel@aluno.test' });
    expect(r.status).toBe(201);
    await primeiroAcesso('isabel@aluno.test', r.body.palavraPasseProvisoria);
    expect(await situacao()).toEqual(espera);
    expect((await ctx.como(A.adao).post(conselho()).send({ data: CAL.dia3(80) })).status).toBe(201);
    expect(await situacao()).toEqual(espera);
  });

  it('com a acta fechada vê «não transita» e o motivo; reaberta, volta a esperar', async () => {
    expect((await ctx.como(A.adao).post(`${conselho()}/fechar`)).status).toBe(200);
    const s = await situacao();
    expect(s.situacao).toBe('nao_transita');
    expect(s.motivos.length).toBeGreaterThan(0);
    expect((await ctx.como(A.director).post(`${conselho()}/reabrir`).send({ motivo: 'Corrigir um voto' })).status).toBe(200);
    expect(await situacao()).toEqual(espera);
  });

  it('sem o fim do conselho, vale quando a escola passa a outro ano lectivo', async () => {
    await ctx.bd.query('UPDATE anos_lectivos SET activo = false WHERE id = (SELECT ano_lectivo_id FROM turmas WHERE id = $1)', [turmaA7]);
    expect((await situacao()).situacao).toBe('nao_transita');
  });
});
