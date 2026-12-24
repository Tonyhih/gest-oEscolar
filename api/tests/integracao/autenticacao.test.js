import { describe, it, expect, beforeAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { criarContexto, A, B, ADMIN, PALAVRA_PASSE } from './contexto.js';

let ctx;
beforeAll(async () => { ctx = await criarContexto(); });

const login = async (email, palavraPasse) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse });

describe('Login (RF05)', () => {
  it('devolve o token e os dados da sessão, sem o hash da palavra-passe', async () => {
    const r = await login(A.secretaria, PALAVRA_PASSE);
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTypeOf('string');
    expect(r.body.utilizador).toMatchObject({ email: A.secretaria, perfil: 'secretaria', escola: { nome: 'Complexo Escolar Fictício n.º 101' } });
    expect(JSON.stringify(r.body)).not.toContain('hash');
  });

  it('aceita o email com maiúsculas', async () => {
    expect((await login(A.secretaria.toUpperCase(), PALAVRA_PASSE)).status).toBe(200);
  });

  it('dá a mesma mensagem para palavra-passe errada e para utilizador inexistente', async () => {
    const errada = await login(A.secretaria, 'errada');  // entra com o número da secretaria
    const inexistente = await login('99999', 'errada');  // nenhuma conta tem 5 algarismos sem esgotar os de 4
    expect(errada.status).toBe(401);
    expect(inexistente.status).toBe(401);
    expect(errada.body.mensagem).toBe(inexistente.body.mensagem);
  });

  it('limita as tentativas falhadas por IP (429)', { timeout: 30000 }, async () => {  // também cria uma base de dados nova
    const c = await criarContexto({ limiteLogin: 2 });
    const tentar = async () => c.anonimo().post('/api/v1/auth/login').send({ email: await c.numero(A.secretaria), palavraPasse: 'errada' });
    expect((await tentar()).status).toBe(401);
    expect((await tentar()).status).toBe(401);
    expect((await tentar()).status).toBe(429);
  });

  it('recusa um corpo com tipos errados (400)', async () => {
    const r = await ctx.anonimo().post('/api/v1/auth/login').send({ email: 'não é email', palavraPasse: 123 });
    expect(r.status).toBe(400);
    expect(r.body.codigo).toBe('VALIDACAO');
  });
});

describe('Token (RFC 8725)', () => {
  it('sem token → 401', async () => {
    expect((await ctx.anonimo().get('/api/v1/auth/eu')).status).toBe(401);
  });

  it('token assinado com outro segredo → 401', async () => {
    const falso = jwt.sign({}, 'outro-segredo-qualquer-com-32-caracteres!!', {
      subject: 'x', issuer: 'gestao-escolar-api', audience: 'gestao-escolar-web' });
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${falso}`)).status).toBe(401);
  });

  it('token com alg "none" → 401', async () => {
    const semAssinatura = jwt.sign({ sub: 'x' }, null, { algorithm: 'none' });
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${semAssinatura}`)).status).toBe(401);
  });

  it('o perfil vem da base de dados e não do token', async () => {
    const r = await ctx.como(A.secretaria).get('/auth/eu');
    expect(r.body.perfil).toBe('secretaria');
  });
});

describe('Permissões e painel na sessão (Fase 2, F2.5)', () => {
  it('o /auth/eu e o login trazem as permissões e o painel do perfil', async () => {
    const eu = await ctx.como(A.secretaria).get('/auth/eu');
    expect(eu.status).toBe(200);
    expect(eu.body.permissoes).toEqual(expect.arrayContaining(['matriculas.gerir', 'financas.registar']));
    expect(eu.body.permissoes).not.toContain('utilizadores.gerir');
    expect(eu.body.painel).toMatchObject({ vista: 'escola', blocos: ['resumoFinancas', 'pedidosAcesso', 'pedidosDocumentos'] });
    expect(eu.body.painel.paginas).toEqual(expect.arrayContaining(['matriculas', 'pagamentos']));
    const professor = await ctx.como(A.lurdes).get('/auth/eu');
    expect(professor.body.painel.vista).toBe('professor');
    expect(professor.body.permissoes).toContain('faltas.marcar');
  });
});

describe('Escola inactiva (RF03)', () => {
  // Cria uma base de dados nova dentro do teste (cerca de 4 s): o limite de 5 s por omissão é curto no GitHub Actions
  it('ao desactivar a escola, os utilizadores dela deixam de entrar e os tokens deixam de valer', { timeout: 30000 }, async () => {
    const c = await criarContexto();
    const tokenB = await c.token(B.director);
    const escolaB = await c.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`);
    const r = await c.como(ADMIN).patch(`/plataforma/escolas/${escolaB.id}`).send({ estado: 'inactivo' });
    expect(r.status).toBe(200);
    expect((await c.anonimo().post('/api/v1/auth/login').send({ email: await c.numero(B.director), palavraPasse: PALAVRA_PASSE })).status).toBe(401);
    expect((await c.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${tokenB}`)).status).toBe(401);
    // A Escola A continua a funcionar
    expect((await c.como(A.director).get('/auth/eu')).status).toBe(200);
  });
});

describe('Primeiro acesso com a palavra-passe gerada (RF02, RF06, RF07)', () => {
  it('entra directamente, sem ser obrigado a trocar a palavra-passe, e muda-a quando quer', async () => {
    // O director de uma escola nova, criado pela administração da plataforma, recebe uma palavra-passe gerada
    const escola = await ctx.como(ADMIN).post('/plataforma/escolas')
      .send({ nome: 'Escola Nova de Teste', codigo: 'ENT-900', provincia: 'Luanda', municipio: 'Belas', natureza: 'publica', ciclos: ['i_ciclo'] });
    expect(escola.status).toBe(201);
    const criado = await ctx.como(ADMIN).post(`/plataforma/escolas/${escola.body.id}/director`)
      .send({ nome: 'Nova Directora', email: 'nova@ent900.test' });
    expect(criado.status).toBe(201);
    const provisoria = criado.body.palavraPasseProvisoria;

    const token = (await login('nova@ent900.test', provisoria)).body.token;
    const comToken = (req) => req.set('Authorization', `Bearer ${token}`);

    expect((await comToken(ctx.anonimo().get('/api/v1/alunos'))).status).toBe(200);
    expect((await comToken(ctx.anonimo().get('/api/v1/auth/eu'))).body.trocarPalavraPasse).toBe(false);
    // Uma sessão aberta antes desta versão, ainda com a troca pendente, também passa
    await ctx.um(`UPDATE utilizadores SET trocar_palavra_passe = true, senha_gerida = false WHERE email = 'nova@ent900.test'`);
    expect((await comToken(ctx.anonimo().get('/api/v1/alunos'))).status).toBe(200);
    expect((await comToken(ctx.anonimo().get('/api/v1/auth/eu'))).body.trocarPalavraPasse).toBe(false);

    const curta = await comToken(ctx.anonimo().post('/api/v1/auth/palavra-passe')).send({ actual: provisoria, nova: '123' });
    expect(curta.status).toBe(400);
    const ok = await comToken(ctx.anonimo().post('/api/v1/auth/palavra-passe')).send({ actual: provisoria, nova: 'UmaNovaSenha#1' });
    expect(ok.status).toBe(200);
    // O token de antes da troca deixa de valer; o novo, devolvido pela API, entra
    expect((await comToken(ctx.anonimo().get('/api/v1/alunos'))).status).toBe(401);
    expect((await ctx.anonimo().get('/api/v1/alunos').set('Authorization', `Bearer ${ok.body.token}`)).status).toBe(200);
  });
});

describe('Atribuição em massa (OWASP A04)', () => {
  it('o director não pode criar outro director pela rota de utilizadores', async () => {
    const r = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Outro Director', email: 'outro@lda101.test', perfil: 'director' });
    expect(r.status).toBe(400);
  });

  it('um escolaId enviado pelo cliente é ignorado: o utilizador fica na escola do director', async () => {
    const escolaB = await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`);
    const r = await ctx.como(A.director).post('/utilizadores')
      .send({ nome: 'Professor Novo', email: 'prof.novo@lda101.test', perfil: 'professor', escolaId: escolaB.id, escola_id: escolaB.id });
    expect(r.status).toBe(201);
    const u = await ctx.um(`SELECT e.codigo FROM utilizadores u JOIN escolas e ON e.id = u.escola_id WHERE u.email = 'prof.novo@lda101.test'`);
    expect(u.codigo).toBe('LDA-101');
    // E recebeu logo a ficha de professor
    expect(await ctx.um(`SELECT 1 AS ok FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id WHERE u.email = 'prof.novo@lda101.test'`))
      .toEqual({ ok: 1 });
  });
});

describe('Login com a opção escolhida no ecrã de entrada', () => {
  const entrarComo = async (email, palavraPasse, perfil) =>
    ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });

  it('entra quando a conta é do perfil escolhido', async () => {
    expect((await entrarComo(A.lurdes, PALAVRA_PASSE, 'professor')).status).toBe(200);
    expect((await entrarComo(A.secretaria, PALAVRA_PASSE, 'secretaria')).status).toBe(200);
    expect((await entrarComo(A.director, PALAVRA_PASSE, 'director')).status).toBe(200);
    // A coordenação tem a sua opção; a administração da plataforma tem a sua entrada própria
    expect((await entrarComo(B.coordenador, PALAVRA_PASSE, 'coordenador')).status).toBe(200);
    expect((await entrarComo(ADMIN, PALAVRA_PASSE, 'plataforma')).status).toBe(200);
  });

  it('a administração da plataforma só entra pela sua entrada, e essa entrada só aceita essa conta', async () => {
    // Pela entrada da escola (qualquer opção, ou nenhuma, como os clientes antigos), a resposta é a de uma conta
    // que não existe: não revela que há outra entrada
    for (const perfil of ['director', 'professor', undefined]) {
      const r = await entrarComo(ADMIN, PALAVRA_PASSE, perfil);
      expect([r.status, r.body.mensagem, r.body.token]).toEqual([401, 'Email ou palavra-passe incorrectos.', undefined]);
    }
    // A entrada da administração não abre as contas da escola, nem diz qual é a opção delas
    for (const email of [A.director, A.lurdes]) {
      const r = await entrarComo(email, PALAVRA_PASSE, 'plataforma');
      expect([r.status, r.body.codigo, r.body.token]).toEqual([401, 'NAO_AUTENTICADO', undefined]);
      expect(r.body.mensagem).toBe('Utilizador ou palavra-passe incorrectos.');
    }
  });

  it('não entra com uma conta de outro perfil e indica a opção certa, sem dar o token', async () => {
    const r = await entrarComo(A.director, PALAVRA_PASSE, 'professor');
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ codigo: 'PERFIL_DIFERENTE', mensagem: 'Esta conta não é de um professor. Para entrar com ela, escolha a opção «Director».' });
    const s = await entrarComo(A.secretaria, PALAVRA_PASSE, 'encarregado');
    expect(s.status).toBe(403);
    expect(s.body.mensagem).toContain('«Secretária»');
    expect((await entrarComo(A.lurdes, PALAVRA_PASSE, 'director')).body.mensagem).toContain('«Professor»');
    const c = await entrarComo(B.coordenador, PALAVRA_PASSE, 'director');
    expect(c.status).toBe(403);
    expect(c.body.mensagem).toBe('Esta conta não é do director. Para entrar com ela, escolha a opção «Coordenador».');
  });

  it('com a palavra-passe errada a resposta é a mesma de sempre: não revela o perfil da conta', async () => {
    const r = await ctx.anonimo().post('/api/v1/auth/login').send({ email: A.director, palavraPasse: 'errada', perfil: 'professor' });
    expect(r.status).toBe(401);
    expect(r.body.mensagem).toBe('Email ou palavra-passe incorrectos.');
  });

  it('recusa uma opção que não existe', async () => {
    expect((await entrarComo(A.lurdes, PALAVRA_PASSE, 'admin_plataforma')).status).toBe(400);
  });
});
