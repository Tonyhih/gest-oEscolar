import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, alunoPorNome } from './contexto.js';

// Encarregado sem telemóvel: a ficha fica sem número e a escola gera o acesso ao portal com um utilizador
// (n.º de processo do educando, um hífen e dois algarismos) e uma palavra-passe que o encarregado troca
// no primeiro acesso. Com telemóvel, o utilizador é o número e a palavra-passe provisória é o código.
let ctx, graca, turmaA7, avo, tio;
const entrar = async (email, palavraPasse, perfil = 'encarregado') => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });
const comToken = (token) => ({
  get: (url) => ctx.anonimo().get(`/api/v1${url}`).set('Authorization', `Bearer ${token}`),
  post: (url, corpo) => ctx.anonimo().post(`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(corpo),
});

/** Cria um encarregado sem telemóvel e liga-o à Graça (mantendo os que ela já tem). */
async function encarregadoSemTelefone(nome, parentesco) {
  const novo = await ctx.como(A.secretaria).post('/encarregados').send({ nome });
  expect(novo.status).toBe(201);
  expect(novo.body.telefone).toBeNull();
  const ficha = await ctx.como(A.secretaria).get(`/alunos/${graca.id}`);
  const lista = ficha.body.encarregados.map((x) => ({ encarregado: x.encarregado.id, parentesco: x.parentesco, principal: x.principal }));
  lista.push({ encarregado: novo.body.id, parentesco, principal: false });
  expect((await ctx.como(A.secretaria).put(`/alunos/${graca.id}/encarregados`).send(lista)).status).toBe(200);
  return novo.body;
}

beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny'); // LDA-101-0007, 7.ª A (dirigida pelo Adão)
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  avo = await encarregadoSemTelefone('Rosa Lukeny', 'Avó');
});

describe('Encarregado sem telemóvel', () => {
  let palavraPasse;

  it('o código de activação não serve sem telemóvel: a API manda criar o utilizador', async () => {
    const r = await ctx.como(A.secretaria).post(`/encarregados/${avo.id}/codigo-acesso`);
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toContain('Criar utilizador');
  });

  it('a secretaria cria o utilizador: n.º de processo da Graça + 01 e uma palavra-passe gerada', async () => {
    const r = await ctx.como(A.secretaria).post(`/encarregados/${avo.id}/utilizador-portal`).send({ aluno: graca.id });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: 'utilizador', utilizador: 'LDA-101-0007-01', nova: false,
      encarregado: { id: avo.id, nome: 'Rosa Lukeny', contaActiva: true }, escola: { nome: expect.any(String) } });
    expect(r.body.palavraPasse).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(r.body.alunos.map((a) => a.nome)).toEqual(['Graça Lukeny']);
    palavraPasse = r.body.palavraPasse;
    const ficha = await ctx.como(A.secretaria).get(`/alunos/${graca.id}`);
    const rosa = ficha.body.encarregados.find((x) => x.encarregado.id === avo.id).encarregado;
    expect(rosa).toMatchObject({ acessoPortal: true, estadoAcesso: 'codigo' }); // activa, ainda por estrear
  });

  it('entra com o utilizador (em minúsculas também) e vê logo a Graça; muda a palavra-passe quando quer', async () => {
    expect((await entrar('LDA-101-0007-01', 'Errada#2026')).body.mensagem).toBe('Utilizador ou palavra-passe incorrectos.');
    const r = await entrar('lda-101-0007-01', palavraPasse);
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ perfil: 'encarregado', nome: 'Rosa Lukeny', trocarPalavraPasse: false });
    expect((await comToken(r.body.token).get('/portal/educandos')).body.map((a) => a.nome)).toEqual(['Graça Lukeny']);
    // A actual também se aceita como foi copiada do papel (minúsculas, sem hífenes)
    const troca = await comToken(r.body.token).post('/auth/palavra-passe', { actual: palavraPasse.toLowerCase().replace(/-/g, ''), nova: 'Avozinha#2026' });
    expect(troca.status).toBe(200);
    const educandos = await comToken(troca.body.token).get('/portal/educandos');
    expect(educandos.body.map((a) => a.nome)).toEqual(['Graça Lukeny']);
    // Com outra opção do ecrã de entrada não entra
    expect((await entrar('LDA-101-0007-01', 'Avozinha#2026', 'aluno')).body.codigo).toBe('PERFIL_DIFERENTE');
  });

  it('um segundo encarregado sem telemóvel da mesma aluna fica com 02', async () => {
    tio = await encarregadoSemTelefone('Paulo Lukeny', 'Tio');
    const r = await ctx.como(A.secretaria).post(`/encarregados/${tio.id}/utilizador-portal`).send({});
    expect(r.status).toBe(201);
    expect(r.body.utilizador).toBe('LDA-101-0007-02');
  });

  it('carregar outra vez gera uma palavra-passe nova (a anterior deixa de servir)', async () => {
    const r = await ctx.como(A.secretaria).post(`/encarregados/${avo.id}/utilizador-portal`).send({});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ utilizador: 'LDA-101-0007-01', nova: true });
    expect((await entrar('LDA-101-0007-01', 'Avozinha#2026')).status).toBe(401);
    expect((await entrar('LDA-101-0007-01', r.body.palavraPasse)).status).toBe(200);
  });

  it('o director de turma dá o acesso até ela entrar, mas não repõe depois; outro professor e outra escola não', async () => {
    // Ela já entrou com a palavra-passe da escola: o director de turma não a substitui
    expect((await ctx.como(A.adao).post(`/encarregados/${avo.id}/utilizador-portal`).send({})).status).toBe(422);
    // A secretaria dá-lhe outra; enquanto ela não a usa, o director de turma ainda pode gerar uma nova
    expect((await ctx.como(A.secretaria).post(`/encarregados/${avo.id}/utilizador-portal`).send({})).status).toBe(201);
    const r = await ctx.como(A.adao).post(`/encarregados/${avo.id}/utilizador-portal`).send({});
    expect(r.status).toBe(201);
    expect((await entrar('LDA-101-0007-01', r.body.palavraPasse)).status).toBe(200);
    expect((await ctx.como(A.adao).post(`/encarregados/${avo.id}/utilizador-portal`).send({})).status).toBe(422);
    expect((await ctx.como(A.lurdes).post(`/encarregados/${avo.id}/utilizador-portal`).send({})).status).toBe(404);
    expect((await ctx.como(B.secretaria).post(`/encarregados/${avo.id}/utilizador-portal`).send({})).status).toBe(404);
  });

  it('quem tem telemóvel entra com o número e o código, não com um utilizador gerado', async () => {
    const joana = await ctx.um(`SELECT id, telefone_normalizado FROM encarregados WHERE nome = 'Joana Lukeny'`);
    const { codigo } = (await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).body;
    expect((await entrar(joana.telefone_normalizado, codigo)).status).toBe(200);
    const r = await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/utilizador-portal`).send({});
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toContain('telemóvel');
  });

  it('matrícula nova sem telemóvel e com acesso ao portal: devolve o utilizador e a palavra-passe', async () => {
    const r = await ctx.como(A.secretaria).post('/matriculas/novas').send({
      aluno: { nome: 'Mbala Sem Telefone', dataNascimento: '2013-07-07', sexo: 'M' },
      encarregado: { nome: 'Domingas Mbala', parentesco: 'Mãe' },
      turma: turmaA7, acessoPortal: true,
    });
    expect(r.status).toBe(201);
    const processo = (await ctx.um(`SELECT numero_processo FROM alunos WHERE nome = 'Mbala Sem Telefone'`)).numero_processo;
    expect(r.body.acesso).toMatchObject({ tipo: 'utilizador', utilizador: `${processo}-01`, codigo: null,
      encarregado: { nome: 'Domingas Mbala', contaActiva: true } });
    expect((await entrar(`${processo}-01`, r.body.acesso.palavraPasse)).status).toBe(200);
  });

  it('as folhas da turma não geram códigos para quem não tem telemóvel', async () => {
    await ctx.um(`UPDATE encarregados SET utilizador_id = NULL WHERE nome = 'Domingas Mbala'`);
    const r = await ctx.como(A.adao).post(`/turmas/${turmaA7}/acessos-encarregados`);
    expect(r.status).toBe(201);
    expect(r.body.semTelefone).toContainEqual({ encarregado: 'Domingas Mbala', aluno: 'Mbala Sem Telefone' });
    expect(r.body.folhas.every((f) => f.encarregado.telefoneNormalizado)).toBe(true);
  });
});
