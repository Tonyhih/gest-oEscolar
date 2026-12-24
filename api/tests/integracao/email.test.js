import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarContexto, A, PALAVRA_PASSE } from './contexto.js';
import { caixaDeTeste } from '../../src/infra/email/index.js';

// Confirmação do email e recuperação da palavra-passe por email (sem chave do Resend: caixa em memória)
let ctx;
beforeAll(async () => { ctx = await criarContexto(); });
beforeEach(() => { caixaDeTeste().length = 0; });

const ultimo = (para) => caixaDeTeste().filter((m) => m.para === para).at(-1);
/** O código da ligação no email (o que vem depois de ?codigo=, sem a conta que o segue na de recuperação). */
const codigoDe = (m) => decodeURIComponent(m.texto.match(/\?codigo=([^\s&]+)/)[1]);
const entrar = async (email, palavraPasse) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse });

describe('email: estado do envio', () => {
  it('sem chave, fora de produção, o envio está disponível (caixa em memória)', async () => {
    const r = await ctx.anonimo().get('/api/v1/auth/email/estado');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ disponivel: true });
  });
});

describe('email: confirmação', () => {
  it('a conta criada com email recebe a ligação; confirmada, a sessão diz que está confirmado', async () => {
    const criar = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Rita Confirmação (fictícia)', email: 'rita.confirma@lda101.test', perfil: 'secretaria' });
    expect(criar.status).toBe(201);
    const m = ultimo('rita.confirma@lda101.test');
    expect(m.assunto).toBe('Confirme o seu email no PJschool');
    expect(m.texto).toContain('http://localhost:5173/#/confirmar-email?codigo=');
    expect(m.html).toContain('Confirmar o email');
    // A equipa entra com o utilizador, o telemóvel ou o email: o email lembra-lhe o número
    expect(m.texto).toContain(`use o seu utilizador, ${criar.body.utilizador.nomeUtilizador}, o seu telemóvel ou este email`);

    const antes = await entrar('rita.confirma@lda101.test', criar.body.palavraPasse);
    expect(antes.body.utilizador.emailConfirmado).toBe(false);

    const r = await ctx.anonimo().post('/api/v1/auth/email/confirmar').send({ codigo: codigoDe(m) });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ confirmado: true, email: 'rita.confirma@lda101.test' });
    const depois = await entrar('rita.confirma@lda101.test', criar.body.palavraPasse);
    expect(depois.body.utilizador.emailConfirmado).toBe(true);

    // A ligação só serve uma vez
    const outra = await ctx.anonimo().post('/api/v1/auth/email/confirmar').send({ codigo: codigoDe(m) });
    expect(outra.status).toBe(400);
    expect(outra.body.codigo).toBe('LIGACAO_INVALIDA');
    const a = await ctx.um(`SELECT accao FROM auditoria WHERE accao = 'confirmar_email' ORDER BY criado_em DESC LIMIT 1`);
    expect(a.accao).toBe('confirmar_email');
  });

  it('a conta sem email não recebe nada', async () => {
    const criar = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Sem Email (fictício)', perfil: 'secretaria' });
    expect(criar.status).toBe(201);
    expect(caixaDeTeste()).toHaveLength(0);
  });

  it('a pessoa pede a ligação no perfil; a anterior deixa de valer; ao fim de 3 numa hora, espera', async () => {
    const r1 = await ctx.como(A.lurdes).post('/auth/email/enviar-confirmacao');
    expect(r1.status).toBe(200);
    expect(r1.body).toEqual({ estado: 'enviado' });
    const primeira = codigoDe(ultimo(A.lurdes));
    await ctx.como(A.lurdes).post('/auth/email/enviar-confirmacao');
    const segunda = codigoDe(ultimo(A.lurdes));
    expect((await ctx.anonimo().post('/api/v1/auth/email/confirmar').send({ codigo: primeira })).status).toBe(400);
    await ctx.como(A.lurdes).post('/auth/email/enviar-confirmacao');
    const r4 = await ctx.como(A.lurdes).post('/auth/email/enviar-confirmacao');
    expect(r4.status).toBe(429);
    expect(caixaDeTeste().filter((m) => m.para === A.lurdes)).toHaveLength(3);
    // A última continua a valer
    const terceira = codigoDe(ultimo(A.lurdes));
    expect(terceira).not.toBe(segunda);
    expect((await ctx.anonimo().post('/api/v1/auth/email/confirmar').send({ codigo: terceira })).status).toBe(200);
    const r5 = await ctx.como(A.lurdes).post('/auth/email/enviar-confirmacao');
    expect(r5.body).toEqual({ estado: 'confirmado' });
  });

  it('mudar o email anula a confirmação', async () => {
    await ctx.bd.query(`UPDATE utilizadores SET email_confirmado_em = now() WHERE email = $1`, [A.adao]);
    await ctx.bd.query(`UPDATE utilizadores SET email = 'adao.novo@lda101.test' WHERE email = $1`, [A.adao]);
    const u = await ctx.um(`SELECT email_confirmado_em FROM utilizadores WHERE email = 'adao.novo@lda101.test'`);
    expect(u.email_confirmado_em).toBeNull();
    await ctx.bd.query(`UPDATE utilizadores SET email = $1 WHERE email = 'adao.novo@lda101.test'`, [A.adao]);
  });

  it('uma ligação inventada não confirma nada', async () => {
    const r = await ctx.anonimo().post('/api/v1/auth/email/confirmar').send({ codigo: 'x'.repeat(43) });
    expect(r.status).toBe(400);
  });
});

describe('email: recuperar a palavra-passe', () => {
  const respostaIgual = { enviado: true };

  it('com email por confirmar ou desconhecido, a resposta é a mesma e não sai nenhum email', async () => {
    await ctx.bd.query(`UPDATE utilizadores SET email_confirmado_em = NULL WHERE email = $1`, [A.secretaria]);
    for (const email of [A.secretaria, 'ninguem.aqui@lda101.test']) {
      const r = await ctx.anonimo().post('/api/v1/auth/email/esqueci').send({ email });
      expect(r.status).toBe(200);
      expect(r.body).toEqual(respostaIgual);
    }
    expect(caixaDeTeste()).toHaveLength(0);
  });

  it('com email confirmado: recebe a ligação, escolhe a palavra-passe e a antiga deixa de valer', async () => {
    await ctx.bd.query(`UPDATE utilizadores SET email_confirmado_em = now() WHERE email = $1`, [A.secretaria]);
    const tokenAntigo = await ctx.token(A.secretaria);
    const r = await ctx.anonimo().post('/api/v1/auth/email/esqueci').send({ email: 'SECRETARIA@lda101.test' });
    expect(r.body).toEqual(respostaIgual);
    const m = ultimo(A.secretaria);
    expect(m.assunto).toBe('Recuperar a palavra-passe do PJschool');
    expect(m.texto).toContain('#/repor-palavra-passe?codigo=');
    // A ligação leva o email da conta: o telemóvel guarda a palavra-passe nova na conta certa
    expect(m.texto).toContain(`&conta=${encodeURIComponent(m.para)}`);
    expect(m.texto).toContain(`use o seu utilizador, ${await ctx.numero(A.secretaria)},`);

    const curta = await ctx.anonimo().post('/api/v1/auth/email/repor').send({ codigo: codigoDe(m), palavraPasse: 'curta' });
    expect(curta.status).toBe(400);
    const nova = 'Nova#Palavra2026';
    const repor = await ctx.anonimo().post('/api/v1/auth/email/repor').send({ codigo: codigoDe(m), palavraPasse: nova });
    expect(repor.status).toBe(200);
    expect(repor.body).toEqual({ reposta: true });

    expect((await entrar(A.secretaria, PALAVRA_PASSE)).status).toBe(401);
    const depois = await entrar(A.secretaria, nova);
    expect(depois.status).toBe(200);
    expect(depois.body.utilizador.senhaGerida).toBe(false);
    // As sessões abertas noutros aparelhos terminam
    const eu = await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${tokenAntigo}`);
    expect(eu.status).toBe(401);
    // A ligação só serve uma vez
    const outra = await ctx.anonimo().post('/api/v1/auth/email/repor').send({ codigo: codigoDe(m), palavraPasse: 'Outra#Palavra2026' });
    expect(outra.status).toBe(400);
    const a = await ctx.um(`SELECT accao FROM auditoria WHERE accao = 'recuperar_palavra_passe_email' LIMIT 1`);
    expect(a.accao).toBe('recuperar_palavra_passe_email');
  });

  it('a ligação caducada não serve', async () => {
    await ctx.bd.query(`UPDATE utilizadores SET email_confirmado_em = now() WHERE email = $1`, [A.subPedagogico]);
    await ctx.anonimo().post('/api/v1/auth/email/esqueci').send({ email: A.subPedagogico });
    const m = ultimo(A.subPedagogico);
    await ctx.bd.query(`UPDATE ligacoes_email SET expira_em = now() - interval '1 minute' WHERE tipo = 'recuperar'`);
    const r = await ctx.anonimo().post('/api/v1/auth/email/repor').send({ codigo: codigoDe(m), palavraPasse: 'Nova#Palavra2026' });
    expect(r.status).toBe(400);
    expect((await entrar(A.subPedagogico, PALAVRA_PASSE)).status).toBe(200);
  });

  it('a base de dados guarda só o resumo do código', async () => {
    await ctx.bd.query(`UPDATE utilizadores SET email_confirmado_em = now() WHERE email = $1`, [A.subAdministrativo]);
    await ctx.anonimo().post('/api/v1/auth/email/esqueci').send({ email: A.subAdministrativo });
    const codigo = codigoDe(ultimo(A.subAdministrativo));
    const linhas = await ctx.todos(`SELECT resumo FROM ligacoes_email`);
    expect(linhas.some((l) => l.resumo === codigo)).toBe(false);
    expect(linhas.every((l) => /^[0-9a-f]{64}$/.test(l.resumo))).toBe(true);
  });
});
