import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, comAcessoRestrito, A, B, ADMIN, PALAVRA_PASSE } from './contexto.js';
import { MAX_FALHAS } from '../../src/dominio/autenticacao/index.js';

// Redefinir a palavra-passe do director (administração da plataforma, página Acesso restrito), quando ele a pede
const login = async (ctx, email, palavraPasse) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse });
const escolaId = async (ctx, codigo) => (await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo])).id;
const conta = (ctx, email) => ctx.um('SELECT id, nome, perfil, estado, trocar_palavra_passe, senha_gerida FROM utilizadores WHERE email = $1', [email]);
// Pedido assinado e carimbado: um PDF mínimo (só os primeiros bytes contam para o tipo)
const PDF_PEDIDO = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const PEDIDO = { ficheiro: `data:application/pdf;base64,${PDF_PEDIDO.toString('base64')}`, nome: 'pedido-assinado.pdf' };
const redefinir = async (ctx, quem, id, corpo = {}) => ctx.como(quem).post(`/plataforma/escolas/${id}/director/palavra-passe`)
  .send({ pedido: PEDIDO, ...corpo });
const binario = (req) => req.buffer(true).parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

describe('Redefinir a palavra-passe do director', () => {
  let ctx;
  let id;
  let r;
  let tokenAntigo;
  beforeAll(async () => {
    ctx = await comAcessoRestrito(await criarContexto());
    id = await escolaId(ctx, 'LDA-101');
    tokenAntigo = await ctx.token(A.director);
    r = await redefinir(ctx, ADMIN, id);
  });

  it('devolve uma palavra-passe provisória, que o director tem de trocar', async () => {
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ email: A.director, perfil: 'director' });
    expect(r.body.utilizador).not.toHaveProperty('palavraPasseHash');
    expect(r.body.palavraPasseProvisoria).toBeTypeOf('string');
    expect(await conta(ctx, A.director)).toMatchObject({ perfil: 'director', estado: 'activo', trocar_palavra_passe: true, senha_gerida: false });
  });

  it('a palavra-passe antiga deixa de servir e a sessão aberta termina', async () => {
    expect((await login(ctx, A.director, PALAVRA_PASSE)).status).toBe(401);
    expect((await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${tokenAntigo}`)).status).toBe(401);
  });

  it('o director entra com a provisória, escolhe outra e vê a redefinição na auditoria da escola', async () => {
    const entrada = await login(ctx, A.director, r.body.palavraPasseProvisoria);
    expect(entrada.status).toBe(200);
    const troca = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${entrada.body.token}`)
      .send({ actual: r.body.palavraPasseProvisoria, nova: 'DirectorNovo#2026' });
    expect(troca.status).toBe(200);
    const aud = await ctx.anonimo().get('/api/v1/auditoria').set('Authorization', `Bearer ${troca.body.token}`);
    expect(aud.status).toBe(200);
    const registo = aud.body.dados.find((a) => a.accao === 'redefinir_palavra_passe_director');
    expect(registo).toMatchObject({ utilizador: 'Administração da plataforma', entidade: 'utilizador' });
    expect(JSON.stringify(registo)).not.toContain(r.body.palavraPasseProvisoria);
  });

  it('só o administrador da plataforma pode redefinir', async () => {
    const director = await redefinir(ctx, B.director, await escolaId(ctx, 'HBO-201'));
    expect(director.status).toBe(403);
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(200);
  });
});

describe('Director bloqueado por tentativas falhadas', () => {
  let ctx;
  beforeAll(async () => { ctx = await comAcessoRestrito(await criarContexto()); });

  it('a redefinição desbloqueia a entrada do director', async () => {
    for (let i = 0; i < MAX_FALHAS; i += 1) await login(ctx, B.director, 'Errada#2026');
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(429);
    const r = await redefinir(ctx, ADMIN, await escolaId(ctx, 'HBO-201'));
    expect(r.status).toBe(200);
    expect((await login(ctx, B.director, r.body.palavraPasseProvisoria)).status).toBe(200);
  });
});

describe('Pedidos que não servem', () => {
  let ctx;
  beforeAll(async () => { ctx = await comAcessoRestrito(await criarContexto()); });

  it('com utilizadorId, tem de ser o director activo da escola', async () => {
    const id = await escolaId(ctx, 'LDA-101');
    const professor = await redefinir(ctx, ADMIN, id, { utilizadorId: (await conta(ctx, A.lurdes)).id });
    expect(professor.status).toBe(422);
    expect((await login(ctx, A.lurdes, PALAVRA_PASSE)).status).toBe(200);
    const outraEscola = await redefinir(ctx, ADMIN, id, { utilizadorId: (await conta(ctx, B.director)).id });
    expect(outraEscola.status).toBe(422);
    const certo = await redefinir(ctx, ADMIN, id, { utilizadorId: (await conta(ctx, A.director)).id });
    expect(certo.status).toBe(200);
  });

  it('campos a mais são recusados', async () => {
    const r = await redefinir(ctx, ADMIN, await escolaId(ctx, 'HBO-201'), { palavraPasse: 'Escolhida#2026' });
    expect(r.status).toBe(400);
    expect((await login(ctx, B.director, PALAVRA_PASSE)).status).toBe(200);
  });

  it('sem o pedido assinado também redefine (o anexo é opcional), sem guardar nenhum pedido', async () => {
    const id = await escolaId(ctx, 'HBO-201');
    const r = await ctx.como(ADMIN).post(`/plataforma/escolas/${id}/director/palavra-passe`).send({});
    expect(r.status).toBe(200);
    expect(r.body.pedido).toBeNull();
    expect((await login(ctx, B.director, r.body.palavraPasseProvisoria)).status).toBe(200);
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${id}/director/pedidos`)).body).toEqual([]);
    const reg = await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'redefinir_palavra_passe_director' AND escola_id = $1
                              ORDER BY criado_em DESC LIMIT 1`, [id]);
    expect(reg.depois.pedidoAssinado).toBeNull();
  });

  it('escola sem director activo', async () => {
    const id = await escolaId(ctx, 'HBO-201');
    await ctx.um(`UPDATE utilizadores SET estado = 'inactivo' WHERE email = $1`, [B.director]);
    expect((await redefinir(ctx, ADMIN, id)).status).toBe(422);
  });

  it('escola inexistente', async () => {
    expect((await redefinir(ctx, ADMIN, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});

describe('Nota de pedido e pedido assinado', () => {
  let ctx;
  let id;
  let r;
  beforeAll(async () => {
    ctx = await comAcessoRestrito(await criarContexto());
    id = await escolaId(ctx, 'LDA-101');
    r = await redefinir(ctx, ADMIN, id);
  });

  it('o administrador descarrega a nota de pedido em PDF', async () => {
    const nota = await binario(ctx.como(ADMIN).get(`/plataforma/escolas/${id}/director/palavra-passe/nota`));
    expect(nota.status).toBe(200);
    expect(nota.headers['content-type']).toBe('application/pdf');
    expect(nota.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('o pedido assinado fica guardado com a redefinição e pode ser visto depois', async () => {
    expect(r.status).toBe(200);
    expect(r.body.pedido.id).toBeTypeOf('string');
    const lista = await ctx.como(ADMIN).get(`/plataforma/escolas/${id}/director/pedidos`);
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([expect.objectContaining({
      id: r.body.pedido.id, tipo: 'application/pdf', nomeFicheiro: 'pedido-assinado.pdf',
      tamanho: PDF_PEDIDO.length, director: (await conta(ctx, A.director)).nome, anexadoPor: 'Administração da Plataforma',
    })]);
    const ficheiro = await binario(ctx.como(ADMIN).get(`/plataforma/escolas/${id}/director/pedidos/${r.body.pedido.id}`));
    expect(ficheiro.status).toBe(200);
    expect(ficheiro.headers['content-type']).toBe('application/pdf');
    expect(Buffer.compare(ficheiro.body, PDF_PEDIDO)).toBe(0);
  });

  it('a auditoria da escola liga a redefinição ao pedido assinado', async () => {
    const reg = await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'redefinir_palavra_passe_director' ORDER BY criado_em DESC LIMIT 1`);
    expect(reg.depois.pedidoAssinado).toBe(r.body.pedido.id);
  });

  it('aceita uma fotografia do pedido', async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
    const foto = await redefinir(ctx, ADMIN, id, { pedido: { ficheiro: `data:image/jpeg;base64,${jpeg.toString('base64')}` } });
    expect(foto.status).toBe(200);
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${id}/director/pedidos`)).body).toHaveLength(2);
  });

  it('recusa ficheiros que não são PDF nem fotografia, ou que se fazem passar por PDF', async () => {
    const texto = await redefinir(ctx, ADMIN, id, { pedido: { ficheiro: `data:text/plain;base64,${Buffer.from('ola').toString('base64')}` } });
    expect(texto.status).toBe(422);
    const falso = await redefinir(ctx, ADMIN, id, { pedido: { ficheiro: `data:application/pdf;base64,${Buffer.from('MZ nao e pdf').toString('base64')}` } });
    expect(falso.status).toBe(422);
    expect((await ctx.como(ADMIN).get(`/plataforma/escolas/${id}/director/pedidos`)).body).toHaveLength(2);
  });

  it('recusa um pedido maior do que 800 KB', async () => {
    const grande = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(800001, 32)]);
    const g = await redefinir(ctx, ADMIN, id, { pedido: { ficheiro: `data:application/pdf;base64,${grande.toString('base64')}` } });
    expect([400, 413, 422]).toContain(g.status);
  });

  it('só o administrador da plataforma vê a nota e os pedidos', async () => {
    expect((await ctx.como(A.secretaria).get(`/plataforma/escolas/${id}/director/palavra-passe/nota`)).status).toBe(403);
    expect((await ctx.como(A.secretaria).get(`/plataforma/escolas/${id}/director/pedidos`)).status).toBe(403);
    expect((await ctx.como(A.secretaria).get(`/plataforma/escolas/${id}/director/pedidos/${r.body.pedido.id}`)).status).toBe(403);
  });

  it('um pedido de outra escola não aparece', async () => {
    const outra = await ctx.como(ADMIN).get(`/plataforma/escolas/${await escolaId(ctx, 'HBO-201')}/director/pedidos/${r.body.pedido.id}`);
    expect(outra.status).toBe(404);
  });

  it('nos outros pedidos, o limite do JSON continua nos 100 KB', async () => {
    const big = await ctx.como(ADMIN).post('/plataforma/escolas').send({ nome: 'x'.repeat(150000) });
    expect(big.status).toBe(413);
  });
});
