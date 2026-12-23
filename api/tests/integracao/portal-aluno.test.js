import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { criarContexto, A, B, PALAVRA_PASSE, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';

// Portal do aluno: entrada com o n.º de processo, credenciais geradas pela escola, «quanto preciso?», aviso de faltas,
// datas das provas, propinas opcionais e boletim em PDF.
let ctx, helder, graca, turmaA7, fis, mat;

const HELDER = 'LDA-101-0008'; // conta de aluno do seed
const anonimo = () => request(ctx.app);
const entrar = async (email, palavraPasse, perfil) => anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });

beforeAll(async () => {
  ctx = await criarContexto();
  helder = await alunoPorNome(ctx, 'Hélder Cassoma');   // 7.ª A, FIS 9 e GEO 8
  graca = await alunoPorNome(ctx, 'Graça Lukeny');      // 7.ª A, sem conta
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  fis = await disciplinaDe(ctx, 'LDA-101', 'FIS');
  mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
});

describe('Entrada do aluno com o n.º de processo', () => {
  it('o Hélder entra com o n.º de processo (em minúsculas também) e a palavra-passe', async () => {
    let r = await entrar(HELDER, PALAVRA_PASSE, 'aluno');
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ perfil: 'aluno', nome: 'Hélder Cassoma' });
    r = await entrar('lda 101 0008', PALAVRA_PASSE);
    expect(r.status).toBe(200);
  });

  it('palavra-passe errada ou processo que não existe: a mesma mensagem', async () => {
    for (const id of [HELDER, 'LDA-101-9999']) {
      const r = await entrar(id, 'Errada#2026');
      expect(r.status).toBe(401);
      expect(r.body.mensagem).toBe('N.º de processo ou palavra-passe incorrectos.');
    }
  });
});

describe('Credenciais do aluno: a conta fica logo activa', () => {
  let codigo, recuperacao;

  it('a secretaria gera as credenciais da Graça (conta já activa); o DT da turma também; outro professor não', async () => {
    const r = await ctx.como(A.secretaria).post(`/alunos/${graca.id}/codigo-acesso`);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ codigo: expect.any(String), expiraEm: null, aluno: { nome: 'Graça Lukeny', numeroProcesso: 'LDA-101-0007',
      turma: expect.stringContaining('7.ª'), contaActiva: true }, escola: { nome: expect.any(String) } });
    expect(await ctx.um(`SELECT u.perfil, u.estado, u.trocar_palavra_passe FROM alunos a JOIN utilizadores u ON u.id = a.utilizador_id
      WHERE a.id = $1`, [graca.id])).toEqual({ perfil: 'aluno', estado: 'activo', trocar_palavra_passe: true });
    // Enquanto a Graça não entra, o director de turma também pode dar-lhe uma folha nova
    expect((await ctx.como(A.adao).post(`/alunos/${graca.id}/codigo-acesso`)).status).toBe(201);
    expect((await ctx.como(A.lurdes).post(`/alunos/${graca.id}/codigo-acesso`)).status).toBe(404);
    expect((await ctx.como(B.secretaria).post(`/alunos/${graca.id}/codigo-acesso`)).status).toBe(404);
    const anterior = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/codigo-acesso`)).body.codigo;
    codigo = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/codigo-acesso`)).body.codigo;
    // A folha nova substitui a anterior
    expect((await entrar('LDA-101-0007', anterior, 'aluno')).status).toBe(401);
  });

  it('entra logo com o n.º de processo e o código; ao mudar a palavra-passe recebe o código de recuperação', async () => {
    expect((await entrar('LDA-101-0009', codigo, 'aluno')).status).toBe(401);
    let r = await entrar('lda-101-0007', codigo.toLowerCase(), 'aluno');
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ perfil: 'aluno', nome: 'Graça Lukeny', trocarPalavraPasse: false });
    expect((await anonimo().get('/api/v1/portal/educandos').set('Authorization', `Bearer ${r.body.token}`)).status).toBe(200);
    r = await anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${r.body.token}`)
      .send({ actual: codigo, nova: 'Graca#2026' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ utilizador: { trocarPalavraPasse: false }, codigoRecuperacao: expect.any(String) });
    recuperacao = r.body.codigoRecuperacao;
    expect((await entrar('LDA-101-0007', codigo, 'aluno')).status).toBe(401);
    expect((await entrar('LDA-101-0007', 'Graca#2026', 'aluno')).status).toBe(200);
    // Depois de ela entrar, só a secretaria lhe dá credenciais novas
    expect((await ctx.como(A.adao).post(`/alunos/${graca.id}/codigo-acesso`)).status).toBe(422);
  });

  it('com o código de recuperação o aluno escolhe outra palavra-passe', async () => {
    let r = await anonimo().post('/api/v1/auth/recuperar-aluno').send({ numeroProcesso: 'LDA-101-0007', codigo: 'ERRADO-0000', palavraPasse: 'Nova#20261' });
    expect(r.status).toBe(400);
    r = await anonimo().post('/api/v1/auth/recuperar-aluno').send({ numeroProcesso: 'LDA-101-0007', codigo: recuperacao, palavraPasse: 'Nova#20261' });
    expect(r.status).toBe(200);
    expect(r.body.codigoRecuperacao).not.toBe(recuperacao);
    expect((await entrar('LDA-101-0007', 'Graca#2026')).status).toBe(401);
    expect((await entrar('LDA-101-0007', 'Nova#20261')).status).toBe(200);
  });

  it('credenciais da turma: só para quem ainda não entrou no portal, e cada folha entra logo', async () => {
    const r = await ctx.como(A.adao).post(`/turmas/${turmaA7}/acessos-alunos`);
    expect(r.status).toBe(201);
    const nomes = r.body.folhas.map((f) => f.aluno.nome);
    expect(nomes).not.toContain('Hélder Cassoma');
    expect(nomes).not.toContain('Graça Lukeny');
    expect(r.body.jaActivos).toBe(2);
    const f = r.body.folhas[0];
    expect(f.aluno.contaActiva).toBe(true);
    expect((await entrar(f.aluno.numeroProcesso, f.codigo, 'aluno')).status).toBe(200);
    // Folhas novas para a turma: não substituem a palavra-passe de quem já entrou com a da folha, sem a mudar
    const outra = await ctx.como(A.adao).post(`/turmas/${turmaA7}/acessos-alunos`);
    expect(outra.body.folhas.map((x) => x.aluno.id)).not.toContain(f.aluno.id);
    expect(outra.body.jaActivos).toBe(3);
    expect((await entrar(f.aluno.numeroProcesso, f.codigo.toLowerCase(), 'aluno')).status).toBe(200);
    expect((await ctx.como(A.lurdes).post(`/turmas/${turmaA7}/acessos-alunos`)).status).toBe(403);
  });
});

describe('O que o aluno vê no portal', () => {
  const resumo = () => ctx.como(HELDER).get(`/portal/alunos/${helder.id}`);

  it('o aluno só vê os seus dados', async () => {
    const r = await ctx.como(HELDER).get('/portal/educandos');
    expect(r.body.map((a) => a.nome)).toEqual(['Hélder Cassoma']);
    expect((await ctx.como(HELDER).get(`/portal/alunos/${graca.id}`)).status).toBe(404);
  });

  it('boletim: só depois de publicar', async () => {
    const r = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}/boletim`);
    expect(r.status).toBe(422);
  });

  it('«Quanto preciso?»: com o 1.º e o 2.º trimestre publicados, FIS 9 e 9 → precisa de 10,5 no 3.º', async () => {
    for (const t of [1, 2]) expect((await ctx.como(A.director).post(`/turmas/${turmaA7}/trimestres/${t}/publicar`)).status).toBe(200);
    const r = await resumo();
    const d = Object.fromEntries(r.body.disciplinas.map((x) => [x.sigla, x]));
    expect(d.FIS.alvo).toMatchObject({ precisa: 10.5, quando: 'trimestres', faltam: 1, estado: 'esforco' });
    expect(d.GEO.alvo).toMatchObject({ precisa: 12.5, estado: 'esforco' });
    expect(['garantida', 'folga']).toContain(d.MAT.alvo.estado);
  });

  it('boletim do trimestre em PDF (o último publicado, ou o pedido)', async () => {
    let r = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}/boletim`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/pdf');
    expect(r.headers['content-disposition']).toContain('boletim-2-trimestre-helder-cassoma.pdf');
    r = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}/boletim?trimestre=1`);
    expect(r.status).toBe(200);
    expect((await ctx.como(HELDER).get(`/portal/alunos/${helder.id}/boletim?trimestre=3`)).status).toBe(422);
  });

  it('aviso de faltas: a uma falta do limite da escola na disciplina', async () => {
    const t = (await resumo()).body.trimestreEmCurso;
    const datas = (await ctx.bd.query(`SELECT to_char(inicio + 20, 'YYYY-MM-DD') AS a, to_char(inicio + 21, 'YYYY-MM-DD') AS b
      FROM trimestres tr JOIN turmas tu ON tu.ano_lectivo_id = tr.ano_lectivo_id WHERE tu.id = $1 AND tr.numero = $2`, [turmaA7, t])).rows[0];
    for (const data of [datas.a, datas.b]) {
      await ctx.bd.query(`INSERT INTO faltas (escola_id, matricula_id, disciplina_id, data, trimestre, registada_por, ano)
        SELECT m.escola_id, m.id, $2, $3, $4, (SELECT id FROM utilizadores WHERE email = $5), m.ano FROM matriculas m WHERE m.id = $1`,
      [helder.matricula, mat, data, t, A.adao]);
    }
    const r = await resumo();
    const aviso = r.body.alertasFaltas.find((x) => x.sigla === 'MAT');
    expect(aviso).toMatchObject({ limite: 3, faltam: expect.any(Number) });
    expect(aviso.injustificadas).toBeGreaterThanOrEqual(2);
    expect(aviso.faltam).toBe(Math.max(0, 3 - aviso.injustificadas));
  });
});

describe('Datas das provas', () => {
  let futura, trimestre;

  beforeAll(async () => {
    const t = (await ctx.bd.query(`SELECT numero, to_char(greatest(tr.inicio, current_date + 1), 'YYYY-MM-DD') AS data,
      to_char(tr.fim + 1, 'YYYY-MM-DD') AS depois
      FROM trimestres tr JOIN turmas tu ON tu.ano_lectivo_id = tr.ano_lectivo_id
      WHERE tu.id = $1 AND tr.fim >= current_date + 1 ORDER BY numero LIMIT 1`, [turmaA7])).rows[0];
    trimestre = t.numero;
    futura = t.data;
  });

  it('o professor da disciplina marca as datas; outro professor não; fora do trimestre não', async () => {
    const url = `/turmas/${turmaA7}/disciplinas/${fis}/provas?trimestre=${trimestre}`;
    let r = await ctx.como(A.adao).put(url).send({ npp: futura });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ npp: futura, npt: null });
    expect((await ctx.como(A.lurdes).put(url).send({ npp: futura })).status).toBe(403);
    expect((await ctx.como(A.director).put(url).send({ npp: futura })).status).toBe(403);
    expect((await ctx.como(A.adao).put(url).send({ npt: '2020-01-10' })).status).toBe(422);
    expect((await ctx.como(A.adao).put(url).send({ npp: 'amanhã' })).status).toBe(400);
    // A direcção lê as datas
    r = await ctx.como(A.director).get(url);
    expect(r.body).toEqual({ npp: futura, npt: null });
  });

  it('o aluno vê as próximas provas no portal', async () => {
    const r = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}`);
    expect(r.body.proximasProvas).toEqual([expect.objectContaining({ data: futura, sigla: 'FIS', prova: 'npp', nome: 'Prova do professor', trimestre })]);
  });

  it('uma data vazia apaga a marcação', async () => {
    const url = `/turmas/${turmaA7}/disciplinas/${fis}/provas?trimestre=${trimestre}`;
    expect((await ctx.como(A.adao).put(url).send({ npp: null })).body).toEqual({ npp: null, npt: null });
    expect((await ctx.como(HELDER).get(`/portal/alunos/${helder.id}`)).body.proximasProvas).toEqual([]);
  });
});

describe('Propinas no portal do aluno', () => {
  it('por omissão o aluno vê as propinas; a direcção pode guardá-las só para o encarregado', async () => {
    let r = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}`);
    expect(r.body.financas).not.toBeNull();
    expect((await ctx.como(A.director).get('/escola')).body.propinasNoPortalAluno).toBe(true);
    r = await ctx.como(A.director).patch('/escola').send({ propinasNoPortalAluno: false });
    expect(r.status).toBe(200);
    expect(r.body.propinasNoPortalAluno).toBe(false);
    r = await ctx.como(HELDER).get(`/portal/alunos/${helder.id}`);
    expect(r.body.financas).toBeNull();
    expect(r.body.disciplinas.length).toBeGreaterThan(0);
    const pagamento = await ctx.um('SELECT id FROM pagamentos LIMIT 1');
    if (pagamento) expect((await ctx.como(HELDER).get(`/portal/pagamentos/${pagamento.id}/recibo`)).status).toBe(404);
    await ctx.como(A.director).patch('/escola').send({ propinasNoPortalAluno: true });
  });
});
