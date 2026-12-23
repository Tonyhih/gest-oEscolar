import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe, alunoPorNome } from './contexto.js';

// Acesso dos encarregados ao portal: a conta fica activa ao gerar as credenciais (telemóvel e código),
// entrar com o telemóvel, trocar a palavra-passe provisória, recuperação automática, uma conta para
// todos os educandos, folhas da turma e pedidos de acesso.
let ctx, graca, helder, isabel, turmaA7, joana, telJoana;
const CODIGO = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const RECUPERACAO = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

const entrar = async (email, palavraPasse, perfil = 'encarregado') =>
  ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });
const comToken = (token) => ({
  get: (url) => ctx.anonimo().get(`/api/v1${url}`).set('Authorization', `Bearer ${token}`),
  post: (url, corpo) => ctx.anonimo().post(`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(corpo),
});
beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
  helder = await alunoPorNome(ctx, 'Hélder Cassoma');
  isabel = await alunoPorNome(ctx, 'Isabel Ndala');
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  joana = await ctx.um(`SELECT id, telefone, telefone_normalizado FROM encarregados WHERE nome = 'Joana Lukeny'`);
  telJoana = joana.telefone_normalizado.slice(3); // escrito sem o indicativo: 9xxxxxxxx
  for (const a of [graca, isabel]) {
    a.numero_processo = (await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [a.id])).numero_processo;
  }
});

describe('Credenciais e conta do encarregado', () => {
  let codigo, recuperacao;

  it('a secretaria gera as credenciais na ficha do aluno: a conta fica logo activa, por estrear', async () => {
    const r = await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`);
    expect(r.status).toBe(201);
    expect(r.body.codigo).toMatch(CODIGO);
    expect(r.body).toMatchObject({
      expiraEm: null,
      encarregado: { nome: 'Joana Lukeny', telefoneNormalizado: joana.telefone_normalizado, contaActiva: true },
      escola: { nome: expect.any(String) },
    });
    expect(r.body.alunos.map((a) => a.nome)).toContain('Graça Lukeny');
    codigo = r.body.codigo;
    const conta = await ctx.um(`SELECT u.estado, u.trocar_palavra_passe, u.telefone FROM encarregados e
      JOIN utilizadores u ON u.id = e.utilizador_id WHERE e.id = $1`, [joana.id]);
    expect(conta).toEqual({ estado: 'activo', trocar_palavra_passe: true, telefone: joana.telefone_normalizado });
    const ficha = await ctx.como(A.secretaria).get(`/alunos/${graca.id}`);
    expect(ficha.body.encarregados[0].encarregado).toMatchObject({ acessoPortal: true, estadoAcesso: 'codigo' });
  });

  it('um professor que não dirige a turma do educando não gera credenciais; outra escola não vê o encarregado', async () => {
    // A Graça é da 7.ª A, dirigida pelo Adão: a Lurdes não a dirige (o Adão pode: ver direccao-turma.test.js)
    expect((await ctx.como(A.lurdes).post(`/encarregados/${joana.id}/codigo-acesso`)).status).toBe(404);
    expect((await ctx.como(B.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).status).toBe(404);
  });

  it('telemóvel ou código errados: a mesma mensagem de sempre', async () => {
    const outroNumero = await entrar('923 000 999', codigo);
    const outroCodigo = await entrar(telJoana, 'AAAA-BBBB');
    expect(outroNumero.status).toBe(401);
    expect(outroCodigo.status).toBe(401);
    expect(outroCodigo.body.mensagem).toBe('Telemóvel ou palavra-passe incorrectos.');
    expect(outroNumero.body.mensagem).toBe(outroCodigo.body.mensagem);
  });

  it('entra no ecrã de entrada com o telemóvel e o código (em minúsculas ou sem o hífen), vê logo o portal e muda a palavra-passe quando quer', { timeout: 30000 }, async () => {
    for (const escrito of [codigo.toLowerCase(), codigo.replace('-', ''), codigo.replace('-', ' ')]) {
      const r = await entrar(telJoana, escrito);
      expect(r.status).toBe(200);
      expect(r.body.utilizador).toMatchObject({ perfil: 'encarregado', telefone: joana.telefone_normalizado, trocarPalavraPasse: false });
    }
    const r = await entrar(telJoana, codigo);
    // O portal abre logo, com a palavra-passe da escola, e a ficha mostra que ela já entrou
    expect((await comToken(r.body.token).get('/portal/educandos')).status).toBe(200);
    expect((await ctx.como(A.secretaria).get(`/alunos/${graca.id}`)).body.encarregados[0].encarregado).toMatchObject({ estadoAcesso: 'activo' });
    // Quando muda a palavra-passe, recebe o código de recuperação (uma só vez)
    const t = await comToken(r.body.token).post('/auth/palavra-passe', { actual: codigo, nova: 'Familia#2026' });
    expect(t.status).toBe(200);
    const educandos = await comToken(t.body.token).get('/portal/educandos');
    expect(educandos.body.map((a) => a.nome)).toEqual(['Graça Lukeny']);
    expect(t.body.utilizador.trocarPalavraPasse).toBe(false);
    expect(t.body.codigoRecuperacao).toMatch(RECUPERACAO);
    recuperacao = t.body.codigoRecuperacao;
    // O código já não serve, e a próxima troca não dá outro código de recuperação
    expect((await entrar(telJoana, codigo)).status).toBe(401);
    const outra = await comToken(t.body.token).post('/auth/palavra-passe', { actual: 'Familia#2026', nova: 'Familia#2027' });
    expect(outra.body.codigoRecuperacao).toBeUndefined();
    await comToken(outra.body.token).post('/auth/palavra-passe', { actual: 'Familia#2027', nova: 'Familia#2026' });
    const ficha = await ctx.como(A.secretaria).get(`/alunos/${graca.id}`);
    expect(ficha.body.encarregados[0].encarregado).toMatchObject({ acessoPortal: true, estadoAcesso: 'activo' });
  });

  it('entra com o telemóvel, escrito de qualquer forma; a mensagem de erro não revela nada', async () => {
    for (const tel of [telJoana, `+244 ${telJoana}`, `00244${telJoana}`]) {
      expect((await entrar(tel, 'Familia#2026')).status).toBe(200);
    }
    const errada = await ctx.anonimo().post('/api/v1/auth/login').send({ email: telJoana, palavraPasse: 'Errada#2026' });
    const inexistente = await ctx.anonimo().post('/api/v1/auth/login').send({ email: '923999888', palavraPasse: 'Errada#2026' });
    expect(errada.status).toBe(401);
    expect(errada.body.mensagem).toBe('Telemóvel ou palavra-passe incorrectos.');
    expect(inexistente.body.mensagem).toBe(errada.body.mensagem);
  });

  it('esqueceu a palavra-passe: repõe-na sozinho com o código de recuperação, que muda a cada uso', async () => {
    const recuperar = (corpo) => ctx.anonimo().post('/api/v1/auth/recuperar').send(corpo);
    expect((await recuperar({ telefone: telJoana, codigo: 'AAAA-BBBB-CCCC', palavraPasse: 'Nova#20261' })).status).toBe(400);
    expect((await recuperar({ telefone: '923999888', codigo: recuperacao, palavraPasse: 'Nova#20261' })).status).toBe(400);
    const r = await recuperar({ telefone: telJoana, codigo: recuperacao, palavraPasse: 'Nova#20261' });
    expect(r.status).toBe(200);
    expect(r.body.codigoRecuperacao).toMatch(RECUPERACAO);
    expect(r.body.codigoRecuperacao).not.toBe(recuperacao);
    expect((await recuperar({ telefone: telJoana, codigo: recuperacao, palavraPasse: 'Outra#20261' })).status).toBe(400);
    expect((await entrar(telJoana, 'Nova#20261')).status).toBe(200);
    expect((await entrar(telJoana, 'Familia#2026')).status).toBe(401);
  });

  it('um código antigo (de antes desta versão) ainda por usar serve no ecrã de entrada e cria a conta', async () => {
    const e = await ctx.um(`SELECT e.id, e.telefone_normalizado, e.escola_id FROM encarregados e
      JOIN aluno_encarregados ae ON ae.encarregado_id = e.id WHERE ae.aluno_id = $1`, [isabel.id]);
    const sec = await ctx.um(`SELECT id FROM utilizadores WHERE perfil = 'secretaria' AND escola_id = $1 LIMIT 1`, [e.escola_id]);
    // O código guardado como antes: só o HMAC, a caducar daqui a 30 dias
    const { createHmac } = await import('node:crypto');
    const chave = createHmac('sha256', ctx.config.jwt.segredo).update('pjschool:codigos-acesso').digest();
    const hmac = (c) => createHmac('sha256', chave).update(c.replace(/-/g, '')).digest('hex');
    const inserir = (cod, prazo) => ctx.um(`INSERT INTO codigos_acesso (escola_id, encarregado_id, codigo_hash, criado_por, expira_em)
      VALUES ($1, $2, $3, $4, now() + $5::interval) RETURNING id`, [e.escola_id, e.id, hmac(cod), sec.id, prazo]);
    await inserir('KKKK-2222', '-1 day');
    await inserir('MMMM-3333', '30 days');
    expect((await entrar(e.telefone_normalizado, 'KKKK-2222')).status).toBe(401); // caducado
    expect((await entrar('923 000 111', 'MMMM-3333')).status).toBe(401); // de outro número
    expect((await entrar(e.telefone_normalizado, 'MMMM-3333', 'aluno')).status).toBe(401); // de outro perfil
    const r = await entrar(e.telefone_normalizado, 'mmmm3333');
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ perfil: 'encarregado', trocarPalavraPasse: false });
    // Entra outra vez com o mesmo código, enquanto não mudar a palavra-passe
    expect((await entrar(e.telefone_normalizado, 'MMMM-3333')).status).toBe(200);
    expect(await ctx.um('SELECT count(*)::int AS n FROM codigos_acesso WHERE encarregado_id = $1 AND usado_em IS NULL', [e.id]))
      .toEqual({ n: 0 });
  });
});

describe('Um encarregado, todos os educandos', () => {
  it('a matrícula de um irmão com o mesmo telemóvel liga-se à mesma encarregada e à mesma conta', async () => {
    const r = await ctx.como(A.secretaria).post('/matriculas/novas').send({
      aluno: { nome: 'Kiluanji Lukeny', dataNascimento: '2013-05-05', sexo: 'M' },
      encarregado: { nome: 'Joana', telefone: `+244 ${telJoana.slice(0, 3)} ${telJoana.slice(3)}`, parentesco: 'Mãe' },
      turma: turmaA7, acessoPortal: true,
    });
    expect(r.status).toBe(201);
    // Já tinha conta: não há código novo, só a indicação de que a conta passa a ver o irmão
    expect(r.body.acesso).toMatchObject({ codigo: null, encarregado: { id: joana.id, nome: 'Joana Lukeny', contaActiva: true } });
    expect(r.body.acesso.alunos.map((a) => a.nome)).toEqual(['Graça Lukeny', 'Kiluanji Lukeny']);
    const login = await entrar(telJoana, 'Nova#20261');
    const educandos = await comToken(login.body.token).get('/portal/educandos');
    expect(educandos.body.map((a) => a.nome)).toEqual(['Graça Lukeny', 'Kiluanji Lukeny']);
  });

  it('a matrícula com acesso ao portal cria logo a conta de um encarregado novo', async () => {
    const r = await ctx.como(A.secretaria).post('/matriculas/novas').send({
      aluno: { nome: 'Nzinga Novo', dataNascimento: '2013-06-06', sexo: 'F' },
      encarregado: { nome: 'Teresa Novo', telefone: '923 444 555', parentesco: 'Mãe' },
      turma: turmaA7, acessoPortal: true,
    });
    expect(r.status).toBe(201);
    expect(r.body.acesso.codigo).toMatch(CODIGO);
    expect(r.body.acesso.encarregado).toMatchObject({ nome: 'Teresa Novo', telefoneNormalizado: '244923444555', contaActiva: true });
    expect((await entrar('923 444 555', r.body.acesso.codigo)).status).toBe(200);
  });

  it('acrescentar um encarregado com um número que já existe devolve o mesmo encarregado', async () => {
    const r = await ctx.como(A.secretaria).post('/encarregados').send({ nome: 'J. Lukeny', telefone: telJoana });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: joana.id, nome: 'Joana Lukeny', reutilizado: true });
    const p = await ctx.como(A.secretaria).get(`/encarregados/por-telefone?telefone=${encodeURIComponent(`+244${telJoana}`)}`);
    expect(p.body.encarregado).toMatchObject({ id: joana.id, acessoPortal: true });
    expect(p.body.encarregado.alunos.map((a) => a.nome)).toContain('Kiluanji Lukeny');
    expect((await ctx.como(A.secretaria).get('/encarregados/por-telefone?telefone=923123123')).body).toEqual({ encarregado: null });
  });

  it('fichas repetidas antigas do mesmo encarregado ficam todas ligadas à conta ao gerar as credenciais', async () => {
    const e = await ctx.um(`SELECT e.id, e.nome, e.telefone, e.telefone_normalizado, e.escola_id FROM encarregados e
      JOIN aluno_encarregados ae ON ae.encarregado_id = e.id WHERE ae.aluno_id = $1`, [helder.id]);
    // Uma segunda ficha com o mesmo número, ligada à Isabel, como as que se criavam antes desta versão
    const dup = await ctx.um(`INSERT INTO encarregados (escola_id, nome, telefone) VALUES ($1, $2, $3) RETURNING id`,
      [e.escola_id, e.nome, e.telefone.replace(/\s/g, '')]);
    await ctx.um(`INSERT INTO aluno_encarregados (escola_id, aluno_id, encarregado_id, parentesco) VALUES ($1, $2, $3, 'Pai')`,
      [e.escola_id, isabel.id, dup.id]);
    const c = await ctx.como(A.secretaria).post(`/encarregados/${e.id}/codigo-acesso`);
    expect(c.status).toBe(201);
    const r = await entrar(e.telefone_normalizado, c.body.codigo);
    expect(r.status).toBe(200);
    const t = await comToken(r.body.token).post('/auth/palavra-passe', { actual: c.body.codigo, nova: 'Familia#2026' });
    const educandos = await comToken(t.body.token).get('/portal/educandos');
    expect(educandos.body.map((a) => a.nome)).toEqual(expect.arrayContaining(['Hélder Cassoma', 'Isabel Ndala']));
  });

  it('o mesmo número com conta noutra escola: a secretaria fica a saber ao gerar as credenciais', async () => {
    const outra = await ctx.um(`SELECT e.id FROM encarregados e JOIN escolas es ON es.id = e.escola_id
      WHERE es.codigo = 'HBO-201' ORDER BY e.nome LIMIT 1`);
    await ctx.um(`UPDATE encarregados SET telefone = $2 WHERE id = $1`, [outra.id, joana.telefone]);
    const c = await ctx.como(B.secretaria).post(`/encarregados/${outra.id}/codigo-acesso`);
    expect(c.status).toBe(409);
    expect(c.body.mensagem).toMatch(/outra escola/);
    expect(await ctx.um('SELECT utilizador_id FROM encarregados WHERE id = $1', [outra.id])).toEqual({ utilizador_id: null });
  });
});

describe('Folhas de acesso da turma (reunião de pais)', () => {
  it('o director de turma gera as credenciais de quem ainda não entrou no portal; um outro professor não', async () => {
    expect((await ctx.como(A.lurdes).post(`/turmas/${turmaA7}/acessos-encarregados`)).status).toBe(403);
    const r = await ctx.como(A.adao).post(`/turmas/${turmaA7}/acessos-encarregados`);
    expect(r.status).toBe(201);
    expect(r.body.turma).toBe('7.ª A');
    expect(r.body.jaActivos).toBeGreaterThanOrEqual(2); // Graça e Kiluanji (a mesma conta), já entrou
    const nomes = r.body.folhas.map((f) => f.encarregado.nome);
    expect(nomes).not.toContain('Joana Lukeny');
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(r.body.folhas.every((f) => CODIGO.test(f.codigo) && f.encarregado.contaActiva)).toBe(true);
    // Cada folha entra logo
    const f = r.body.folhas[0];
    expect((await entrar(f.encarregado.telefoneNormalizado, f.codigo)).status).toBe(200);
  });

  it('o estado dos acessos da turma', async () => {
    const r = await ctx.como(A.secretaria).get(`/turmas/${turmaA7}/acessos-encarregados`);
    expect(r.status).toBe(200);
    expect(r.body.totais.activo).toBeGreaterThanOrEqual(2);
    expect(r.body.totais.codigo).toBeGreaterThanOrEqual(1); // contas activas, ainda por estrear
    expect(r.body.totais.semAcesso).toBe(0); // todos receberam a folha
    expect(r.body.alunos.find((l) => l.aluno === 'Graça Lukeny')).toMatchObject({ encarregado: 'Joana Lukeny', estado: 'activo' });
    expect((await ctx.como(B.secretaria).get(`/turmas/${turmaA7}/acessos-encarregados`)).status).toBe(404);
  });
});

describe('Pedidos de acesso feitos pelo encarregado', () => {
  const pedir = (corpo) => ctx.anonimo().post('/api/v1/auth/pedido-acesso').send(corpo);

  it('a resposta é sempre a mesma; a secretaria vê o pedido com o encarregado do mesmo número', async () => {
    const e = await ctx.um(`SELECT e.telefone FROM encarregados e JOIN aluno_encarregados ae ON ae.encarregado_id = e.id
      JOIN alunos a ON a.id = ae.aluno_id WHERE a.nome = 'Graça Lukeny'`);
    const certo = await pedir({ nome: 'Joana Lukeny', numeroProcesso: graca.numero_processo.toLowerCase(), telefone: e.telefone });
    const inexistente = await pedir({ nome: 'Fulano', numeroProcesso: 'NAO-EXISTE-1', telefone: '923000111' });
    expect(certo.status).toBe(202);
    expect(inexistente.body).toEqual(certo.body);
    // Repetir o pedido não cria outro
    await pedir({ nome: 'Joana Lukeny', numeroProcesso: graca.numero_processo, telefone: e.telefone });
    const lista = await ctx.como(A.secretaria).get('/pedidos-acesso');
    expect(lista.status).toBe(200);
    const dela = lista.body.filter((p) => p.aluno === 'Graça Lukeny');
    expect(dela).toHaveLength(1);
    expect(dela[0]).toMatchObject({ nome: 'Joana Lukeny', turma: '7.ª A', encarregado: { nome: 'Joana Lukeny', acessoPortal: true } });
    expect((await ctx.como(B.secretaria).get('/pedidos-acesso')).body).toEqual([]);
    expect((await ctx.como(A.secretaria).get('/inicio/escola')).body.pendencias.pedidosAcesso).toBe(1);
    expect((await ctx.como(A.adao).get('/pedidos-acesso')).status).toBe(403);
  });

  it('aprovar gera as credenciais; um número que não está na ficha não se aprova, recusa-se', async () => {
    const [p] = (await ctx.como(A.secretaria).get('/pedidos-acesso')).body;
    const ok = await ctx.como(A.secretaria).post(`/pedidos-acesso/${p.id}`).send({ aprovar: true });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ estado: 'aprovado', acesso: { encarregado: { nome: 'Joana Lukeny' } } });
    expect(ok.body.acesso.codigo).toMatch(CODIGO);

    await pedir({ nome: 'Tio da Isabel', numeroProcesso: isabel.numero_processo, telefone: '923 777 666' });
    const [q] = (await ctx.como(A.secretaria).get('/pedidos-acesso')).body;
    expect(q.encarregado).toBeNull();
    const nao = await ctx.como(A.secretaria).post(`/pedidos-acesso/${q.id}`).send({ aprovar: true });
    expect(nao.status).toBe(422);
    expect((await ctx.como(A.secretaria).post(`/pedidos-acesso/${q.id}`).send({ aprovar: false })).body.estado).toBe('recusado');
    expect((await ctx.como(A.secretaria).get('/pedidos-acesso')).body).toEqual([]);
  });
});
