import { describe, it, expect, beforeAll } from 'vitest';
import { createHmac } from 'node:crypto';
import { criarContexto, A, B, PALAVRA_PASSE, alunoPorNome, turmaDe } from './contexto.js';
import { problemaPalavraPasse } from '../../src/validacao/palavraPasse.js';

// Correcções do teste de segurança: cada teste repete um ataque que antes resultava.
let ctx;
const post = (url, corpo) => ctx.anonimo().post(`/api/v1${url}`).send(corpo);
const eu = (token) => ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${token}`);
const entrar = async (email, palavraPasse = PALAVRA_PASSE) => post('/auth/login', { email: await ctx.numero(email), palavraPasse });
/** Entra com as credenciais geradas pela escola e escolhe a palavra-passe (devolve a sessão nova). */
async function primeiraEntrada(identificador, codigo, nova) {
  const r = await entrar(identificador, codigo);
  expect(r.status).toBe(200);
  const t = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${r.body.token}`)
    .send({ actual: codigo, nova });
  expect(t.status).toBe(200);
  return t.body;
}

beforeAll(async () => { ctx = await criarContexto(); });

describe('Sessões: mudar a palavra-passe termina as sessões abertas', { timeout: 60000 }, () => {
  it('ao trocar a palavra-passe, o token roubado deixa de valer; o aparelho que trocou continua', async () => {
    const roubado = (await entrar(A.subPedagogico)).body.token;
    const meu = (await entrar(A.subPedagogico)).body.token;
    const r = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${meu}`)
      .send({ actual: PALAVRA_PASSE, nova: 'Mukanda#2027' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ token: expect.any(String), utilizador: { email: A.subPedagogico } });
    expect((await eu(roubado)).status).toBe(401);
    expect((await eu(meu)).status).toBe(401);
    expect((await eu(r.body.token)).status).toBe(200);
  });

  it('a reposição pelo director termina a sessão aberta do utilizador', async () => {
    const antigo = (await entrar(A.lurdes)).body.token;
    const { id } = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.lurdes]);
    expect((await ctx.como(A.director).post(`/utilizadores/${id}/repor-palavra-passe`)).status).toBe(200);
    expect((await eu(antigo)).status).toBe(401);
  });

  it('a recuperação pelo encarregado termina as sessões abertas noutros aparelhos', async () => {
    const joana = await ctx.um(`SELECT id, telefone_normalizado FROM encarregados WHERE nome = 'Joana Lukeny'`);
    const tel = joana.telefone_normalizado.slice(3);
    const codigo = (await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).body.codigo;
    const act = await primeiraEntrada(tel, codigo, 'Kilamba#2026');
    const outroAparelho = (await entrar(tel, 'Kilamba#2026')).body.token;
    expect((await eu(outroAparelho)).status).toBe(200);
    const rec = await post('/auth/recuperar', { telefone: tel, codigo: act.codigoRecuperacao, palavraPasse: 'Kilamba#2027' });
    expect(rec.status).toBe(200);
    expect((await eu(outroAparelho)).status).toBe(401);
    expect((await eu(rec.body.token)).status).toBe(200);
  });

  it('um token sem versão de sessão (emitido antes desta correcção) continua a valer até mudar a palavra-passe', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const { id } = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [B.marta]);
    const antigo = jwt.sign({}, ctx.config.jwt.segredo, { algorithm: 'HS256', subject: id, issuer: 'gestao-escolar-api', audience: 'gestao-escolar-web', expiresIn: '1h' });
    expect((await eu(antigo)).status).toBe(200);
  });
});

describe('Director de turma: só até a pessoa entrar no portal', { timeout: 60000 }, () => {
  let joana, graca;
  beforeAll(async () => {
    graca = await alunoPorNome(ctx, 'Graça Lukeny');
    joana = await ctx.um(`SELECT id FROM encarregados WHERE nome = 'Joana Lukeny'`);
  });

  it('depois de o encarregado entrar e escolher a palavra-passe, o director de turma não gera credenciais; a secretaria sim', async () => {
    // A Joana entrou e escolheu a palavra-passe no teste anterior; o Adão dirige a 7.ª A da Graça
    const r = await ctx.como(A.adao).post(`/encarregados/${joana.id}/codigo-acesso`);
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/já entrou no portal/);
    expect((await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).status).toBe(201);
  });

  it('um código antigo dado por um professor nunca repõe a palavra-passe de quem já entrou', async () => {
    // Defesa em profundidade: mesmo que sobrasse um código de activação do professor por usar
    const turma = await turmaDe(ctx, 'LDA-101', '7');
    const ee = await ctx.um(`SELECT e.id, e.escola_id, e.telefone_normalizado FROM encarregados e
      JOIN aluno_encarregados ae ON ae.encarregado_id = e.id JOIN matriculas m ON m.aluno_id = ae.aluno_id AND m.estado = 'activa'
      WHERE m.turma_id = $1 AND e.utilizador_id IS NULL AND e.id <> $2 ORDER BY e.nome LIMIT 1`, [turma, joana.id]);
    const t = ee.telefone_normalizado.slice(3);
    const daSecretaria = (await ctx.como(A.secretaria).post(`/encarregados/${ee.id}/codigo-acesso`)).body.codigo;
    await primeiraEntrada(t, daSecretaria, 'Familia#2026');
    const adao = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.adao]);
    const chave = createHmac('sha256', ctx.config.jwt.segredo).update('pjschool:codigos-acesso').digest();
    await ctx.um(`INSERT INTO codigos_acesso (escola_id, encarregado_id, codigo_hash, criado_por, expira_em)
      VALUES ($1, $2, $3, $4, now() + interval '30 days') RETURNING id`,
    [ee.escola_id, ee.id, createHmac('sha256', chave).update('PPPP2345').digest('hex'), adao.id]);
    expect((await entrar(t, 'PPPP-2345')).status).toBe(401);
    expect((await entrar(t, 'Familia#2026')).status).toBe(200);
  });

  it('o mesmo para a conta do aluno', async () => {
    const codigo = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/codigo-acesso`)).body.codigo;
    await primeiraEntrada('LDA-101-0007', codigo, 'Graca#2026');
    const r = await ctx.como(A.adao).post(`/alunos/${graca.id}/codigo-acesso`);
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/^O aluno já entrou no portal/);
    expect((await ctx.como(A.secretaria).post(`/alunos/${graca.id}/codigo-acesso`)).status).toBe(201);
  });
});

describe('Força bruta', { timeout: 60000 }, () => {
  it('as entradas públicas partilham um só contador por IP', async () => {
    const c = await criarContexto({ limiteLogin: 5 });
    const p = (url, corpo) => c.anonimo().post(`/api/v1${url}`).send(corpo);
    for (let i = 0; i < 3; i++) expect((await p('/auth/login', { email: B.rui, palavraPasse: 'errada-123' })).status).toBe(401);
    for (let i = 0; i < 2; i++) {
      expect((await p('/auth/recuperar', { telefone: '923000000', codigo: 'AAAA-BBBB-CCCC', palavraPasse: 'Qualquer#123' })).status).toBe(400);
    }
    const sexta = await p('/auth/activar-aluno', { numeroProcesso: 'X-1', codigo: 'AAAA-BBBB', palavraPasse: 'Qualquer#123' });
    expect(sexta.status).toBe(429);
    expect(sexta.body.codigo).toBe('LIMITE');
  });

  it('10 falhas com o mesmo utilizador bloqueiam essa conta 15 minutos, mesmo com a palavra-passe certa', async () => {
    for (let i = 0; i < 10; i++) expect((await entrar(B.rui, `errada-${i}xyz`)).status).toBe(401);
    const certa = await entrar(B.rui);
    expect(certa.status).toBe(429);
    expect(certa.body.codigo).toBe('BLOQUEADO');
    // As outras contas não são afectadas
    expect((await entrar(B.secretaria)).status).toBe(200);
    // Passado o tempo, entra e o contador volta a zero
    await ctx.um(`UPDATE tentativas_entrada SET bloqueado_ate = now() - interval '1 second' WHERE bloqueado_ate IS NOT NULL`);
    expect((await entrar(B.rui)).status).toBe(200);
    expect((await entrar(B.rui, 'errada-de-novo')).status).toBe(401);
    expect((await entrar(B.rui)).status).toBe(200);
  });

  it('um email sem conta bloqueia da mesma maneira (não revela se a conta existe)', async () => {
    for (let i = 0; i < 10; i++) expect((await entrar('ninguem@lda101.test', `errada-${i}xyz`)).status).toBe(401);
    const r = await entrar('ninguem@lda101.test', 'outra-xyz-1');
    expect(r.status).toBe(429);
    expect(r.body.codigo).toBe('BLOQUEADO');
  });

  it('login com o telemóvel e recuperação somam no mesmo contador', async () => {
    const tel = '923 555 101';
    for (let i = 0; i < 5; i++) expect((await entrar(tel, `errada-${i}xyz`)).status).toBe(401);
    for (let i = 0; i < 5; i++) {
      expect((await post('/auth/recuperar', { telefone: '+244923555101', codigo: 'AAAA-BBBB-CCCC', palavraPasse: 'Qualquer#123' })).status).toBe(400);
    }
    expect((await post('/auth/activar', { telefone: '923555101', codigo: 'AAAA-BBBB', palavraPasse: 'Qualquer#123' })).body.codigo).toBe('BLOQUEADO');
  });
});

describe('Palavras-passe fracas', { timeout: 60000 }, () => {
  it.each(['12345678', '87654321', 'abcdefgh', 'aaaaaaaa', 'abababab', '12341234', 'password', 'Angola2026', 'Senha@123', 'pjschool1'])(
    '«%s» é recusada', (p) => { expect(problemaPalavraPasse(p)).toBeTruthy(); });

  it.each(['Teste#2026', 'Mukanda#2027', 'kianda-do-mar', 'Kilamba 2026'])('«%s» serve', (p) => {
    expect(problemaPalavraPasse(p)).toBeNull();
  });

  it('mais de 72 bytes é recusado (o bcrypt ignoraria o resto); os acentos contam 2 bytes', () => {
    expect(problemaPalavraPasse(`Kianda#${'x'.repeat(65)}`)).toBeNull(); // 72
    expect(problemaPalavraPasse(`Kianda#${'x'.repeat(66)}`)).toMatch(/máximo 72/);
    expect(problemaPalavraPasse(`Kianda#${'ã'.repeat(33)}`)).toMatch(/máximo 72/); // 73 bytes, 40 letras
  });

  it('a API recusa-as com o motivo', async () => {
    const r = await ctx.como(B.marta).post('/auth/palavra-passe').send({ actual: PALAVRA_PASSE, nova: '12345678' });
    expect(r.status).toBe(400);
    expect(r.body.detalhes[0].mensagem).toMatch(/sequências/);
  });
});

describe('Exportação CSV', { timeout: 60000 }, () => {
  it('um nome que começa por = não vira fórmula no Excel', async () => {
    const turma = await turmaDe(ctx, 'LDA-101', '9');
    const a = await ctx.um(`SELECT a.id FROM alunos a JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
      WHERE m.turma_id = $1 ORDER BY a.nome LIMIT 1`, [turma]);
    await ctx.um(`UPDATE alunos SET nome = '=HYPERLINK("http://mal.example";"Ver")' WHERE id = $1`, [a.id]);
    const r = await ctx.como(A.director).get(`/turmas/${turma}/pautas/final?formato=csv`).buffer(true).parse((res, cb) => {
      let d = ''; res.on('data', (x) => { d += x; }); res.on('end', () => cb(null, d));
    });
    expect(r.status).toBe(200);
    expect(r.body).toContain(`"'=HYPERLINK(""http://mal.example"";""Ver"")"`);
    expect(r.body).not.toMatch(/;=HYPERLINK/);
  });
});

describe('«Sair» termina a sessão no servidor (revisão de segurança, etapa 01)', { timeout: 60000 }, () => {
  const sair = (token) => ctx.anonimo().post('/api/v1/auth/sair').set('Authorization', `Bearer ${token}`);

  it('depois de «Sair», o mesmo token (mesmo copiado) é recusado; as outras sessões continuam', async () => {
    const telemovel = (await entrar(A.subAdministrativo)).body.token;
    const computador = (await entrar(A.subAdministrativo)).body.token;
    expect((await eu(telemovel)).status).toBe(200);
    expect((await sair(telemovel)).status).toBe(204);
    expect((await eu(telemovel)).status).toBe(401);
    expect((await eu(computador)).status).toBe(200);
    expect((await sair(telemovel)).status).toBe(401); // já terminada
  });

  it('cada sessão tem o seu identificador e a tabela não guarda sessões já expiradas', async () => {
    const { default: jwt } = await import('jsonwebtoken');
    const t = (await entrar(A.subAdministrativo)).body.token;
    expect(jwt.decode(t).jti).toMatch(/^[0-9a-f-]{36}$/);
    const { id } = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.subAdministrativo]);
    await ctx.bd.query(`INSERT INTO sessoes_terminadas (jti, utilizador_id, expira) VALUES (gen_random_uuid(), $1, now() - interval '1 day')`, [id]);
    expect((await sair(t)).status).toBe(204);
    expect((await ctx.um(`SELECT count(*)::int AS n FROM sessoes_terminadas WHERE expira < now()`)).n).toBe(0);
  });

  it('um token antigo, sem identificador, termina todas as sessões da conta', async () => {
    const { default: jwt } = await import('jsonwebtoken');
    const u = await ctx.um('SELECT id, sessao_versao FROM utilizadores WHERE email = $1', [B.director]);
    const antigo = jwt.sign({ sv: u.sessao_versao }, 'segredo-de-teste-com-mais-de-32-caracteres',
      { algorithm: 'HS256', subject: u.id, issuer: 'gestao-escolar-api', audience: 'gestao-escolar-web', expiresIn: '1h' });
    const outro = (await entrar(B.director)).body.token;
    expect((await eu(antigo)).status).toBe(200);
    expect((await sair(antigo)).status).toBe(204);
    expect((await eu(antigo)).status).toBe(401);
    expect((await eu(outro)).status).toBe(401);
    ctx.guardarToken(B.director, (await entrar(B.director)).body.token); // os outros testes continuam a entrar
  });

  it('«Sair» feito sem rede: o telemóvel envia só o jti quando a ligação volta', async () => {
    const { default: jwt } = await import('jsonwebtoken');
    const t = (await entrar(A.subAdministrativo)).body.token;
    const r = await post('/auth/sair-pendente', { jti: jwt.decode(t).jti });
    expect(r.status).toBe(204);
    expect((await eu(t)).status).toBe(401);
    expect((await post('/auth/sair-pendente', { jti: 'nao-e-uuid' })).status).toBe(400);
    expect((await post('/auth/sair-pendente', { jti: jwt.decode(t).jti, utilizador: 'x' })).status).toBe(400);
  });

  it('sem token, «Sair» responde 401', async () => {
    expect((await ctx.anonimo().post('/api/v1/auth/sair')).status).toBe(401);
  });
});

describe('A API usa um papel da base de dados só para os dados (revisão de segurança, etapa 03)', { timeout: 60000 }, () => {
  // Recusado à API (pjschool_app) e ao papel da plataforma
  const recusa = async (sql) => {
    await expect(ctx.bdApp.query(sql)).rejects.toThrow(/permission denied|must be owner/);
    await expect(ctx.bd.query(sql)).rejects.toThrow(/permission denied|must be owner/);
  };

  it('os testes correm como pjschool_app, que não é o dono das tabelas', async () => {
    const { quemSouEu } = await import('../../src/bd/permissoes.js');
    expect(await quemSouEu(ctx.bdApp)).toEqual({ utilizador: 'pjschool_app', dono: false });
  });

  it('não altera nem apaga a auditoria, nem lhe desliga o gatilho', async () => {
    await recusa(`DELETE FROM auditoria`);
    await recusa(`UPDATE auditoria SET accao = 'x'`);
    await recusa(`TRUNCATE auditoria`);
    await recusa(`ALTER TABLE auditoria DISABLE TRIGGER ALL`);
  });

  it('não cria, altera nem apaga tabelas, nem mexe no registo das migrações', async () => {
    await recusa(`CREATE TABLE intrusa (x int)`);
    await recusa(`DROP TABLE alunos`);
    await recusa(`ALTER TABLE utilizadores ADD COLUMN x int`);
    await recusa(`DELETE FROM migracoes`);
    await recusa(`CREATE ROLE intruso`);
  });

  it('sem o papel criado, as permissões não fazem nada (a API continua com a ligação de sempre)', async () => {
    const { concederPermissoes } = await import('../../src/bd/permissoes.js');
    expect(await concederPermissoes(ctx.bd, 'papel_que_nao_existe')).toBe(false);
    await expect(concederPermissoes(ctx.bd, 'x; DROP TABLE alunos')).rejects.toThrow(/inválido/);
  });
});

describe('Palavra-passe provisória do administrador (etapa 20)', { timeout: 60000 }, () => {
  it('conta o administrador enquanto a provisória não for trocada, e deixa de contar depois', async () => {
    const { administradoresPorTrocar } = await import('../../src/bd/admin.js');
    expect(await administradoresPorTrocar(ctx.bd)).toBe(0); // o administrador dos dados de teste já tem palavra-passe própria
    const { rows } = await ctx.bd.query(`UPDATE utilizadores SET trocar_palavra_passe = true WHERE perfil = 'admin_plataforma' RETURNING id`);
    expect(await administradoresPorTrocar(ctx.bd)).toBe(rows.length);
    await ctx.bd.query(`UPDATE utilizadores SET trocar_palavra_passe = false WHERE perfil = 'admin_plataforma'`);
    expect(await administradoresPorTrocar(ctx.bd)).toBe(0);
  });
});
