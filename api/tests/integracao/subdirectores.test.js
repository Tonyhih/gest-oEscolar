import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, PALAVRA_PASSE, turmaDe } from './contexto.js';

let ctx, t7;
beforeAll(async () => {
  ctx = await criarContexto();
  t7 = await turmaDe(ctx, 'LDA-101', '7');
});

const SP = () => ctx.como(A.subPedagogico);
const SA = () => ctx.como(A.subAdministrativo);

describe('Contas de subdirector', () => {
  it('o director cria um subdirector pedagógico e um administrativo, com utilizador PJ e palavra-passe gerados', async () => {
    for (const perfil of ['subdirector_pedagogico', 'subdirector_administrativo']) {
      const r = await ctx.como(A.director).post('/utilizadores')
        .send({ nome: `Subdirector ${perfil}`, email: `${perfil}@lda101.test`, perfil });
      expect(r.status).toBe(201);
      expect(r.body.utilizador).toMatchObject({ perfil });
      expect(r.body.palavraPasse).toBeTypeOf('string');
      expect(r.body.utilizador.nomeUtilizador).toMatch(/^[1-9]\d{3}$/);
    }
    const lista = await ctx.como(A.director).get('/utilizadores?perfil=subdirector_pedagogico');
    expect(lista.body.dados.map((u) => u.email)).toContain('subdirector_pedagogico@lda101.test');
  });

  it('só o director cria contas: os subdirectores não', async () => {
    for (const quem of [SP(), SA()]) {
      expect((await quem.get('/utilizadores')).status).toBe(403);
      expect((await quem.post('/utilizadores').send({ nome: 'Outra Pessoa', email: 'outra@lda101.test', perfil: 'secretaria' })).status).toBe(403);
    }
  });

  it('cada um entra pela sua opção do ecrã de entrada e não por outra', async () => {
    const entrar = async (email, perfil) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse: PALAVRA_PASSE, perfil });
    expect((await entrar(A.subPedagogico, 'subdirector_pedagogico')).status).toBe(200);
    expect((await entrar(A.subAdministrativo, 'subdirector_administrativo')).status).toBe(200);
    const r = await entrar(A.subAdministrativo, 'secretaria');
    expect(r.status).toBe(403);
    expect(r.body.mensagem).toContain('«Subdirector administrativo»');
    // A opção «Director» já não serve aos subdirectores: cada um tem a sua
    expect((await entrar(A.subPedagogico, 'director')).body.mensagem).toContain('«Subdirector pedagógico»');
    expect((await entrar(A.subAdministrativo, 'subdirector_pedagogico')).status).toBe(403);
  });
});

describe('Subdirector(a) pedagógico(a)', () => {
  it('vê o painel, o início sem propinas e as faltas da turma', async () => {
    expect((await SP().get('/painel')).status).toBe(200);
    const inicio = await SP().get('/inicio/escola');
    expect(inicio.status).toBe(200);
    expect(inicio.body.financas).toBeNull();
    expect((await SP().get(`/turmas/${t7}/faltas`)).status).toBe(200);
    expect((await SP().get(`/turmas/${t7}/faltas/resumo?trimestre=1`)).status).toBe(200);
  });

  it('publica o trimestre e gere o conselho de notas como o director', async () => {
    await ctx.um(`UPDATE trimestres SET aberto = true WHERE ano_lectivo_id = (SELECT ano_lectivo_id FROM turmas WHERE id = $1)`, [t7]);
    const r = await SP().post(`/turmas/${t7}/trimestres/1/publicar`);
    expect(r.status).not.toBe(403);
    const cn = await SP().get(`/turmas/${t7}/conselho`);
    expect(cn.status).toBe(200);
    expect(cn.body).toMatchObject({ podeGerir: true, podeReabrir: true });
  });

  it('muda o director de turma e as atribuições, e configura a avaliação', async () => {
    const turma = (await SP().get(`/turmas/${t7}`)).body;
    expect((await SP().patch(`/turmas/${t7}`).send({ directorTurma: turma.directorTurmaId })).status).toBe(200);
    const atribuicoes = (await SP().get(`/turmas/${t7}/atribuicoes`)).body;
    const r = await SP().put(`/turmas/${t7}/atribuicoes`).send(atribuicoes.map((a) => ({ disciplina: a.disciplina, professor: a.professor })));
    expect(r.status).toBe(200);
    const classe = (await ctx.um('SELECT classe_id FROM turmas WHERE id = $1', [t7])).classe_id;
    expect((await SP().patch(`/classes/${classe}`).send({ maxNegativas: 2 })).status).toBe(200);
  });

  it('não mexe em propinas, matrículas, dados da escola, auditoria nem no ano activo', async () => {
    expect((await SP().get('/financas/resumo')).status).toBe(403);
    expect((await SP().post('/financas/rubricas').send({ nome: 'X', tipo: 'emolumento', valor: 100 })).status).toBe(403);
    expect((await SP().post('/alunos').send({ nome: 'Aluno Novo', dataNascimento: '2012-01-01', sexo: 'M' })).status).toBe(403);
    expect((await SP().patch('/escola').send({ limiteAvisoFaltas: 4 })).status).toBe(403);
    expect((await SP().get('/auditoria')).status).toBe(403);
    const ano = (await ctx.um("SELECT a.id FROM anos_lectivos a JOIN escolas e ON e.id = a.escola_id WHERE e.codigo = 'LDA-101' AND a.activo")).id;
    expect((await SP().post(`/anos-lectivos/${ano}/activar`)).status).toBe(403);
  });
});

describe('Subdirector(a) administrativo(a)', () => {
  it('vê o início com as propinas e trata dos pagamentos, incluindo o preçário', async () => {
    const inicio = await SA().get('/inicio/escola');
    expect(inicio.status).toBe(200);
    expect(inicio.body.financas).toMatchObject({ emAtraso: expect.any(Number) });
    expect((await SA().get('/financas/resumo')).status).toBe(200);
    expect((await SA().post('/financas/rubricas').send({ nome: 'Cartão de estudante', tipo: 'emolumento', valor: 750 })).status).toBe(201);
  });

  it('regista alunos, actualiza os dados da escola e emite documentos', async () => {
    const novo = await SA().post('/alunos').send({ nome: 'Aluno do Subdirector', dataNascimento: '2012-01-01', sexo: 'F' });
    expect(novo.status).toBe(201);
    expect((await SA().patch('/escola').send({ limiteAvisoFaltas: 4 })).status).toBe(200);
    expect((await SA().get(`/alunos/${novo.body.id}/documentos`)).status).toBe(200);
  });

  it('não lança, publica nem corrige notas, e não vê o painel nem a auditoria', async () => {
    expect((await SA().post(`/turmas/${t7}/trimestres/1/publicar`)).status).toBe(403);
    expect((await SA().post('/notas/00000000-0000-4000-8000-000000000000/correccoes').send({ campo: 'npt', valor: 10, motivo: 'teste' })).status).toBe(403);
    expect((await SA().get('/painel')).status).toBe(403);
    expect((await SA().get('/auditoria')).status).toBe(403);
    expect((await SA().get(`/turmas/${t7}/conselho`)).body.podeGerir).toBe(false);
    const classe = (await ctx.um('SELECT classe_id FROM turmas WHERE id = $1', [t7])).classe_id;
    expect((await SA().patch(`/classes/${classe}`).send({ maxNegativas: 2 })).status).toBe(403);
  });
});
