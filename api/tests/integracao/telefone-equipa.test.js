import { describe, it, expect, beforeAll } from 'vitest';
import bcrypt from 'bcrypt';
import { criarContexto, A, B, PALAVRA_PASSE } from './contexto.js';

// A equipa da escola entra com o utilizador (4 algarismos) ou com o telemóvel, escrito sem o +244. O email fica
// na conta para a confirmar e recuperar a palavra-passe, mas já não abre a sessão. O mesmo telemóvel pode estar
// numa conta da equipa e numa de encarregado: a palavra-passe e a opção escolhida decidem qual abre.
let ctx;
const entrar = (identificador, palavraPasse, perfil) =>
  ctx.anonimo().post('/api/v1/auth/login').send({ email: identificador, palavraPasse, perfil });

beforeAll(async () => { ctx = await criarContexto(); });

describe('Telemóvel da equipa', () => {
  it('o director põe o telemóvel ao criar a conta; a pessoa entra com ele, com ou sem o +244', async () => {
    const r = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Professora Telemóvel Fictícia', perfil: 'professor', telefone: '923 100 200' });
    expect(r.status).toBe(201);
    expect(r.body.utilizador.telefone).toBe('244923100200');
    for (const escrito of ['923100200', '923 100 200', '+244 923 100 200']) {
      const e = await entrar(escrito, r.body.palavraPasse, 'professor');
      expect(e.status, escrito).toBe(200);
      expect(e.body.utilizador.id).toBe(r.body.utilizador.id);
    }
    // Também com o número, como antes
    expect((await entrar(r.body.utilizador.nomeUtilizador, r.body.palavraPasse, 'professor')).status).toBe(200);
  });

  it('a equipa entra também com o email (maiúsculas e espaços também); errada, a mensagem de sempre', async () => {
    const numero = await ctx.numero(A.secretaria);
    for (const escrito of [A.secretaria, ` ${A.secretaria.toUpperCase()} `]) {
      const certa = await entrar(escrito, PALAVRA_PASSE, 'secretaria');
      expect(certa.status, escrito).toBe(200);
      expect(certa.body.utilizador.nomeUtilizador).toBe(numero);
    }
    const errada = await entrar(A.secretaria, 'Errada#2026', 'secretaria');
    expect([errada.status, errada.body.mensagem]).toEqual([401, 'Email ou palavra-passe incorrectos.']);
    // A administração da plataforma continua a entrar com o email, pela sua entrada
    expect((await entrar('admin@plataforma.test', PALAVRA_PASSE, 'plataforma')).status).toBe(200);
  });

  it('um telemóvel só numa conta da equipa (também de outra escola), recusado com mensagem clara', async () => {
    await ctx.como(A.director).post('/utilizadores').send({ nome: 'Dono do Número Fictício', perfil: 'secretaria', telefone: '923300400' });
    const repetido = await ctx.como(B.director).post('/utilizadores').send({ nome: 'Outro Fictício', perfil: 'professor', telefone: '+244923300400' });
    expect([repetido.status, repetido.body.mensagem]).toEqual([409, 'O telemóvel 923 300 400 já está noutra conta da equipa.']);
    const invalido = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Número Mau Fictício', perfil: 'professor', telefone: '12' });
    expect(invalido.status).toBe(400);
  });

  it('a importação do Excel guarda o telemóvel e recusa o repetido', async () => {
    const r = await ctx.como(A.director).post('/utilizadores/importar').send({ linhas: [
      { nome: 'Coordenadora Importada Fictícia', perfil: 'coordenador', telefone: '923 500 600' },
      { nome: 'Repetida Fictícia', perfil: 'coordenador', telefone: '923500600' },
    ] });
    expect(r.status).toBe(201);
    expect(r.body.criados.map((c) => c.utilizador.telefone)).toEqual(['244923500600']);
    expect(r.body.recusadas).toEqual([{ linha: 2, nome: 'Repetida Fictícia', motivo: 'O telemóvel 923 500 600 repete-se no ficheiro.' }]);
  });

  it('o director põe, muda e tira o telemóvel de uma conta (fica na auditoria); a própria conta também', async () => {
    const lurdes = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.lurdes]);
    const posto = await ctx.como(A.director).patch(`/utilizadores/${lurdes.id}`).send({ telefone: '923 700 800' });
    expect([posto.status, posto.body.telefone]).toEqual([200, '244923700800']);
    expect((await entrar('923700800', PALAVRA_PASSE, 'professor')).status).toBe(200);
    const auditoria = await ctx.um(`SELECT antes->>'telefone' AS antes, depois->>'telefone' AS depois FROM auditoria
      WHERE entidade = 'utilizador' AND entidade_id = $1 AND accao = 'actualizar' ORDER BY criado_em DESC LIMIT 1`, [lurdes.id]);
    expect(auditoria).toEqual({ antes: null, depois: '244923700800' });
    const tirado = await ctx.como(A.director).patch(`/utilizadores/${lurdes.id}`).send({ telefone: '' });
    expect([tirado.status, tirado.body.telefone]).toEqual([200, null]);
    expect((await entrar('923700800', PALAVRA_PASSE, 'professor')).status).toBe(401);
    const director = await ctx.um(`SELECT id FROM utilizadores WHERE email = $1`, [A.director]);
    expect((await ctx.como(A.director).patch(`/utilizadores/${director.id}`).send({ telefone: '923 800 900' })).status).toBe(200);
    expect((await entrar('923800900', PALAVRA_PASSE, 'director')).status).toBe(200);
    expect((await ctx.como(A.director).get('/utilizadores')).body.dados.find((u) => u.id === director.id).telefone).toBe('244923800900');
  });

  it('o mesmo telemóvel num professor e num encarregado: cada palavra-passe abre a sua conta', async () => {
    const prof = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Professor Também Pai Fictício', perfil: 'professor', telefone: '923 900 100' });
    expect(prof.status).toBe(201);
    const escola = await ctx.um(`SELECT escola_id FROM utilizadores WHERE id = $1`, [prof.body.utilizador.id]);
    const hash = await bcrypt.hash('Portal#Pai2026', 4);
    const enc = await ctx.um(`INSERT INTO utilizadores (escola_id, nome, telefone, perfil, palavra_passe_hash)
      VALUES ($1, 'Professor Também Pai Fictício', '244923900100', 'encarregado', $2) RETURNING id`, [escola.escola_id, hash]);
    expect((await entrar('923900100', 'Portal#Pai2026', 'encarregado')).body.utilizador.id).toBe(enc.id);
    expect((await entrar('923900100', prof.body.palavraPasse, 'professor')).body.utilizador.id).toBe(prof.body.utilizador.id);
    // Pela opção errada, com a palavra-passe certa, diz qual é a opção
    expect((await entrar('923900100', 'Portal#Pai2026', 'professor')).body.codigo).toBe('PERFIL_DIFERENTE');
    // Na conta de encarregado, o telemóvel não se muda em «Utilizadores»
    expect((await ctx.como(A.director).patch(`/utilizadores/${enc.id}`).send({ telefone: '923000999' })).status).not.toBe(200);
  });
});
