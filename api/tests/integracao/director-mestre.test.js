import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, PALAVRA_PASSE, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';
import { gerarSenha } from '../../src/infra/seguranca/credenciais.js';
import { problemaPalavraPasse } from '../../src/validacao/palavraPasse.js';

let ctx, turmaA7, turmaA9, fis, mat, graca;
beforeAll(async () => {
  ctx = await criarContexto();
  turmaA7 = await turmaDe(ctx, 'LDA-101', '7');
  turmaA9 = await turmaDe(ctx, 'LDA-101', '9');
  fis = await disciplinaDe(ctx, 'LDA-101', 'FIS');
  mat = await disciplinaDe(ctx, 'LDA-101', 'MAT');
  graca = await alunoPorNome(ctx, 'Graça Lukeny');
});

const login = async (email, palavraPasse, perfil) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });
const comoPdf = (pedido) => pedido.buffer(true)
  .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
const PJ = /^[1-9]\d{3}$/; // o utilizador gerado: 4 algarismos

describe('Utilizadores gerados (4 algarismos)', { timeout: 60000 }, () => {
  it('as contas da escola já existentes passaram a ter um utilizador de 4 algarismos; encarregados e alunos não', async () => {
    const equipa = await ctx.todos(`SELECT perfil, nome_utilizador FROM utilizadores WHERE escola_id IS NOT NULL`);
    for (const u of equipa) {
      if (['aluno', 'encarregado'].includes(u.perfil)) expect(u.nome_utilizador).toBeNull();
      else expect(u.nome_utilizador).toMatch(PJ);
    }
    expect(new Set(equipa.map((u) => u.nome_utilizador).filter(Boolean)).size)
      .toBe(equipa.filter((u) => u.nome_utilizador).length); // únicos
    // A função que os escolhe vê as outras escolas (corre sem RLS): senão podia repetir o número de outra escola
    expect((await ctx.um(`SELECT prosecdef FROM pg_proc WHERE proname = 'gerar_nome_utilizador'`)).prosecdef).toBe(true);
    // A base de dados recusa os antigos «PJ…»
    const um = equipa.find((u) => u.nome_utilizador);
    await expect(ctx.um(`UPDATE utilizadores SET nome_utilizador = 'PJ7K2M9Q' WHERE nome_utilizador = $1`, [um.nome_utilizador])).rejects.toThrow();
  });

  it('um aluno com um n.º de processo igual ao utilizador de alguém da equipa entra pela opção «Aluno»', async () => {
    const { nome_utilizador: numero } = await ctx.um('SELECT nome_utilizador FROM utilizadores WHERE email = $1', [A.lurdes]);
    const { id } = await ctx.um("SELECT a.id FROM alunos a JOIN escolas e ON e.id = a.escola_id WHERE e.codigo = 'LDA-101' ORDER BY a.numero_processo LIMIT 1");
    await ctx.um('UPDATE alunos SET numero_processo = $2 WHERE id = $1', [id, numero]);
    const c = await ctx.como(A.secretaria).post(`/alunos/${id}/codigo-acesso`);
    expect(c.status).toBe(201);
    for (const perfil of ['aluno', undefined]) {
      const r = await login(numero, c.body.codigo, perfil);
      expect(r.status).toBe(200);
      expect(r.body.utilizador.perfil).toBe('aluno');
    }
    // E a professora continua a entrar com o mesmo número
    expect((await login(numero, PALAVRA_PASSE, 'professor')).body.utilizador?.perfil).toBe('professor');
  });

  it('entra-se com o utilizador de 4 algarismos (com espaços à volta também) ou com o email', async () => {
    const { nome_utilizador: pj } = await ctx.um('SELECT nome_utilizador FROM utilizadores WHERE email = $1', [A.lurdes]);
    for (const id of [pj, ` ${pj} `, A.lurdes]) {
      const r = await login(id, PALAVRA_PASSE, 'professor');
      expect(r.status).toBe(200);
      expect(r.body.utilizador).toMatchObject({ nomeUtilizador: pj, senhaGerida: false });
    }
  });

  it('a mesma mensagem para um utilizador inexistente e para a palavra-passe errada', async () => {
    const { nome_utilizador: pj } = await ctx.um('SELECT nome_utilizador FROM utilizadores WHERE email = $1', [A.secretaria]);
    const errada = await login(pj, 'Errada#2026');
    const inexistente = await login(pj === '1111' ? '1112' : '1111', 'Errada#2026');
    expect(errada.status).toBe(401);
    expect(inexistente.status).toBe(401);
    expect(errada.body.mensagem).toBe('Utilizador ou palavra-passe incorrectos.');
    expect(inexistente.body.mensagem).toBe(errada.body.mensagem);
  });

  it('o director cria uma conta sem email: o sistema gera o utilizador e uma palavra-passe, que não obriga a trocar', async () => {
    const r = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Professora Sem Email', perfil: 'professor' });
    expect(r.status).toBe(201);
    expect(r.body.utilizador).toMatchObject({ email: null, perfil: 'professor', nomeUtilizador: expect.stringMatching(PJ) });
    const { palavraPasse } = r.body;
    const pj = r.body.utilizador.nomeUtilizador;
    expect(problemaPalavraPasse(palavraPasse)).toBeNull();

    // Só o hash fica guardado: ninguém, nem o director, a pode ler depois (revisão de segurança, etapa 05)
    const linha = await ctx.um('SELECT * FROM utilizadores WHERE id = $1', [r.body.utilizador.id]);
    expect(linha).toMatchObject({ senha_gerida: false, trocar_palavra_passe: true });
    expect(linha.palavra_passe_hash).toMatch(/^\$2[aby]\$12\$/);
    expect(linha).not.toHaveProperty('senha_cifrada');
    expect(JSON.stringify(linha)).not.toContain(palavraPasse);

    // Entra com a que o director lhe deu e usa logo o sistema; a primeira entrada fica na auditoria
    const s = await login(pj, palavraPasse, 'professor');
    expect(s.status).toBe(200);
    expect(s.body.utilizador).toMatchObject({ trocarPalavraPasse: false, senhaGerida: false });
    const auth = (req) => req.set('Authorization', `Bearer ${s.body.token}`);
    expect((await auth(ctx.anonimo().get('/api/v1/professores/eu'))).status).toBe(200);
    expect((await login(pj, palavraPasse, 'professor')).status).toBe(200);
    expect(await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE accao = 'primeira_entrada' AND entidade_id = $1`, [r.body.utilizador.id])).toEqual({ n: 1 });

    // Quando quiser, muda-a no perfil (a actual aceita-se como foi copiada do papel)
    const troca = await auth(ctx.anonimo().post('/api/v1/auth/palavra-passe')).send({ actual: palavraPasse.toLowerCase(), nova: 'MinhaSenha#77' });
    expect(troca.status).toBe(200);
    expect(troca.body.utilizador).toMatchObject({ trocarPalavraPasse: false, senhaGerida: false });
    expect((await ctx.anonimo().get('/api/v1/professores/eu').set('Authorization', `Bearer ${troca.body.token}`)).status).toBe(200);

    // Daí em diante entra com a sua (pelo utilizador) e a que o director lhe deu deixa de servir
    expect((await login(pj, 'MinhaSenha#77', 'professor')).status).toBe(200);
    expect((await login(pj, palavraPasse, 'professor')).status).toBe(401);
    expect((await login(pj, palavraPasse.toLowerCase(), 'professor')).status).toBe(401);
  });

  it('a palavra-passe gerada entra como foi copiada: minúsculas, espaços ou sem hífenes', async () => {
    const r = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Professor Que Copia à Mão', perfil: 'professor' });
    const { nomeUtilizador: pj } = r.body.utilizador;
    const { palavraPasse } = r.body;
    expect(palavraPasse).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    for (const escrita of [palavraPasse.toLowerCase(), palavraPasse.replace(/-/g, ''), palavraPasse.replace(/-/g, ' '), ` ${palavraPasse} `]) {
      expect((await login(pj.toLowerCase(), escrita, 'professor')).status, escrita).toBe(200);
    }
    const errada = palavraPasse.slice(0, -1) + (palavraPasse.endsWith('A') ? 'B' : 'A');
    expect((await login(pj, errada, 'professor')).status).toBe(401);
  });

  it('uma palavra-passe gerada antes (10 letras) entra com espaços copiados; a escolhida pela pessoa não', async () => {
    const { gerarHash } = await import('../../src/infra/seguranca/credenciais.js');
    const antiga = 'rUhsDYc2xx';
    const tresGrupos = 'K7PQ-4XZM-9TRB';
    const { id, nomeUtilizador: pj } = (await ctx.como(A.director).post('/utilizadores').send({ nome: 'Conta Com Senha Antiga', perfil: 'secretaria' })).body.utilizador;
    await ctx.um('UPDATE utilizadores SET palavra_passe_hash = $2 WHERE id = $1', [id, await gerarHash(antiga)]);
    expect((await login(pj, `${antiga} `, 'secretaria')).status).toBe(200);
    expect((await login(pj, antiga.toLowerCase(), 'secretaria')).status).toBe(401); // as maiúsculas destas contam
    // As de 3 grupos (geradas pouco antes de passarem a 2) também entram como foram copiadas
    await ctx.um('UPDATE utilizadores SET palavra_passe_hash = $2 WHERE id = $1', [id, await gerarHash(tresGrupos)]);
    expect((await login(pj, 'k7pq 4xzm 9trb', 'secretaria')).status).toBe(200);
    // Palavra-passe escolhida pela pessoa: o espaço a mais não é tirado
    expect((await login(A.secretaria, `${PALAVRA_PASSE} `, 'secretaria')).status).toBe(401);
  });

  it('um email vazio conta como sem email; um email inválido é recusado', async () => {
    expect((await ctx.como(A.director).post('/utilizadores').send({ nome: 'Secretária Dois', email: '', perfil: 'secretaria' })).status).toBe(201);
    expect((await ctx.como(A.director).post('/utilizadores').send({ nome: 'Secretária Três', email: 'nao-e-email', perfil: 'secretaria' })).status).toBe(400);
  });

  it('repor gera uma palavra-passe nova (a antiga deixa de entrar); a pessoa pode voltar a mudá-la', async () => {
    const { id, nome_utilizador: pj } = await ctx.um('SELECT id, nome_utilizador FROM utilizadores WHERE email = $1', [A.adao]);
    const r = await ctx.como(A.director).post(`/utilizadores/${id}/repor-palavra-passe`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ nomeUtilizador: pj, palavraPasse: expect.any(String) });
    expect((await login(A.adao, PALAVRA_PASSE)).status).toBe(401);
    const novo = await login(pj, r.body.palavraPasse);
    expect(novo.status).toBe(200);
    expect(novo.body.utilizador).toMatchObject({ trocarPalavraPasse: false, senhaGerida: false });
    const troca = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${novo.body.token}`)
      .send({ actual: r.body.palavraPasse, nova: 'AdaoNova#2026' });
    expect(troca.status).toBe(200);
    expect((await login(pj, 'AdaoNova#2026')).status).toBe(200);
    expect((await login(pj, r.body.palavraPasse)).status).toBe(401);
  });

  it('o director não repõe a sua própria conta, nem contas de alunos ou encarregados', async () => {
    const eu = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.director]);
    expect((await ctx.como(A.director).post(`/utilizadores/${eu.id}/repor-palavra-passe`)).status).toBe(422);
    const enc = await ctx.um(`SELECT id FROM utilizadores WHERE perfil = 'encarregado' LIMIT 1`);
    if (enc) expect((await ctx.como(A.director).post(`/utilizadores/${enc.id}/repor-palavra-passe`)).status).toBe(404);
  });

  it('a lista de acessos em PDF é só do director, não fica em cache e fica na auditoria', async () => {
    const r = await comoPdf(ctx.como(A.director).get('/utilizadores/credenciais/pdf'));
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
    for (const quem of [A.subPedagogico, A.secretaria, A.lurdes, B.director]) {
      const n = await ctx.como(quem).get('/utilizadores/credenciais/pdf');
      expect(n.status).toBe(quem === B.director ? 200 : 403);
    }
    const a = await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE accao = 'exportar_credenciais'`);
    expect(a.n).toBe(2); // director da escola A e da escola B (cada um a sua)
  });

  it('a lista de acessos não tem palavras-passe: diz só se está por usar, gerada ou própria, e só da escola do director', async () => {
    const { credenciais } = await import('../../src/aplicacao/utilizadores/index.js');
    const criada = await ctx.como(A.director).post('/utilizadores').send({ nome: 'Coordenadora Lista', perfil: 'coordenador' });
    const dir = await ctx.um('SELECT id, escola_id FROM utilizadores WHERE email = $1', [A.director]);
    const linhas = await credenciais(ctx.bd, { id: dir.id, escolaId: dir.escola_id, perfil: 'director' });
    expect(linhas.find((l) => l.utilizador === criada.body.utilizador.nomeUtilizador))
      .toMatchObject({ nome: 'Coordenadora Lista', perfil: 'Coordenador(a)', senha: 'Por usar', gerida: true });
    expect(JSON.stringify(linhas)).not.toContain(criada.body.palavraPasse);
    expect(linhas.find((l) => l.email === A.lurdes)).toMatchObject({ senha: 'Própria', gerida: false });
    expect(linhas.some((l) => l.email === A.director || l.email === B.director)).toBe(false);
  });
});

describe('Geração das palavras-passe', { timeout: 60000 }, () => {
  it('gera palavras-passe de 2 grupos de 4 maiúsculas e algarismos (sem I, O, 0 e 1) que passam a regra', () => {
    for (let i = 0; i < 300; i += 1) {
      const s = gerarSenha();
      expect(s).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(problemaPalavraPasse(s)).toBeNull();
    }
  });
});

describe('Botão mestre: o director altera qualquer grelha de notas', { timeout: 60000 }, () => {
  const notas = (turma, disciplina, t, j) =>
    `/turmas/${turma}/disciplinas/${disciplina}/notas?trimestre=${t}${j ? `&justificacao=${encodeURIComponent(j)}` : ''}`;

  it('com o trimestre aberto, lança em qualquer disciplina (sem ser o professor) e fica na auditoria', async () => {
    const r = await ctx.como(A.director).put(notas(turmaA7, fis, 1)).send([{ matricula: graca.matricula, ac: [11, 13, null, null, null], npp: 12, npt: 12 }]);
    expect(r.status).toBe(200);
    expect(r.body.find((l) => l.matricula === graca.matricula)).toMatchObject({ mac: 12, mt: 12 });
    const a = await ctx.um(`SELECT accao, justificacao FROM auditoria WHERE accao = 'lancar_director' ORDER BY criado_em DESC LIMIT 1`);
    expect(a).toEqual({ accao: 'lancar_director', justificacao: null });
  });

  it('com o trimestre fechado, exige a justificação (mínimo de 10 caracteres) e regista-a', async () => {
    const sem = await ctx.como(A.director).put(notas(turmaA7, fis, 2)).send([{ matricula: graca.matricula, npp: 14 }]);
    expect(sem.status).toBe(422);
    expect(sem.body.codigo).toBe('JUSTIFICACAO');
    expect((await ctx.como(A.director).put(notas(turmaA7, fis, 2, 'curta')).send([{ matricula: graca.matricula, npp: 14 }])).status).toBe(400);
    const j = 'Erro de transcrição da prova do professor';
    const ok = await ctx.como(A.director).put(notas(turmaA7, fis, 2, j)).send([{ matricula: graca.matricula, npp: 14 }]);
    expect(ok.status).toBe(200);
    expect((await ctx.um(`SELECT justificacao FROM auditoria WHERE accao = 'lancar_director' ORDER BY criado_em DESC LIMIT 1`)).justificacao).toBe(j);
    // O professor continua sem poder lançar no trimestre fechado
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, await disciplinaDe(ctx, 'LDA-101', 'LP'), 2)).send([{ matricula: graca.matricula, npp: 14 }])).status).toBe(422);
  });

  it('com o trimestre publicado, também com justificação', async () => {
    const dir = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.director]);
    await ctx.um(`INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por)
                  SELECT escola_id, id, 1, $2 FROM turmas WHERE id = $1 RETURNING turma_id`, [turmaA9, dir.id]);
    const paula = await alunoPorNome(ctx, 'Paula Samakuva');
    const sem = await ctx.como(A.director).put(notas(turmaA9, mat, 1)).send([{ matricula: paula.matricula, npp: 15 }]);
    expect(sem.status).toBe(422);
    expect(sem.body.mensagem).toMatch(/publicado/);
    const ok = await ctx.como(A.director).put(notas(turmaA9, mat, 1, 'Correcção decidida pela direcção')).send([{ matricula: paula.matricula, npp: 15 }]);
    expect(ok.status).toBe(200);
  });

  it('lança exames com o registo do director', async () => {
    const paula = await alunoPorNome(ctx, 'Paula Samakuva');
    const r = await ctx.como(A.director).put(`/turmas/${turmaA9}/disciplinas/${mat}/exame?justificacao=${encodeURIComponent('Pauta de exame recebida')}`)
      .send([{ matricula: paula.matricula, exame: 12 }]);
    expect(r.status).toBe(200);
    expect(await ctx.um(`SELECT justificacao FROM auditoria WHERE accao = 'lancar_exame_director' ORDER BY criado_em DESC LIMIT 1`))
      .toEqual({ justificacao: 'Pauta de exame recebida' });
  });

  it('os outros perfis da direcção não têm o acesso mestre, e o director não chega a outra escola', async () => {
    for (const quem of [A.subPedagogico, A.subAdministrativo, A.secretaria]) {
      expect((await ctx.como(quem).put(notas(turmaA7, fis, 1)).send([{ matricula: graca.matricula, npp: 10 }])).status).toBe(403);
    }
    expect((await ctx.como(A.lurdes).put(notas(turmaA7, fis, 1)).send([{ matricula: graca.matricula, npp: 10 }])).status).toBe(403);
    expect((await ctx.como(B.director).put(notas(turmaA7, fis, 1)).send([{ matricula: graca.matricula, npp: 10 }])).status).toBe(404);
  });
});
