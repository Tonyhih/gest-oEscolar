import { describe, it, expect, beforeAll } from 'vitest';
import { createHmac } from 'node:crypto';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// Códigos de activação dados antes de as contas passarem a ser criadas logo ao gerar as credenciais:
// os que ainda estão por usar e dentro do prazo servem no ecrã de entrada como as credenciais novas
// (n.º de processo ou telemóvel e o código). A conta é criada nesse momento, com o código como
// palavra-passe provisória, e a pessoa escolhe logo a sua. A página antiga «Activar a conta» continua a servir.
let ctx, graca, isabel, chave, secretaria;
const entrar = async (email, palavraPasse, perfil) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse, perfil });
const hmac = (codigo) => createHmac('sha256', chave).update(codigo.replace(/-/g, '')).digest('hex');
/** Um código guardado como antes desta versão (só o HMAC, a caducar daqui a 30 dias). */
const codigoAntigo = (alunoId, codigo, prazo = '30 days', criadoPor = secretaria.id) => ctx.um(`
  INSERT INTO codigos_acesso (escola_id, aluno_id, codigo_hash, criado_por, expira_em)
  SELECT escola_id, id, $2, $3, now() + $4::interval FROM alunos WHERE id = $1 RETURNING id`, [alunoId, hmac(codigo), criadoPor, prazo]);

beforeAll(async () => {
  ctx = await criarContexto();
  chave = createHmac('sha256', ctx.config.jwt.segredo).update('pjschool:codigos-acesso').digest();
  graca = await alunoPorNome(ctx, 'Graça Lukeny'); // 7.ª A, sem conta, n.º de processo LDA-101-0007
  isabel = await alunoPorNome(ctx, 'Isabel Ndala');
  secretaria = await ctx.um(`SELECT u.id FROM utilizadores u JOIN escolas e ON e.id = u.escola_id
    WHERE u.perfil = 'secretaria' AND e.codigo = 'LDA-101' LIMIT 1`);
});

describe('Código de activação antigo no ecrã de entrada', () => {
  it('aluno: entra com o n.º de processo e o código, a conta é criada, e pode mudar a palavra-passe', async () => {
    await codigoAntigo(graca.id, 'QBM4-WFQZ');
    const r = await entrar('lda 101 0007', 'qbm4-wfqz', 'aluno');
    expect(r.status).toBe(200);
    expect(r.body.utilizador).toMatchObject({ perfil: 'aluno', nome: 'Graça Lukeny', trocarPalavraPasse: false });
    const t = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${r.body.token}`)
      .send({ actual: 'QBM4-WFQZ', nova: 'Graca#2026' });
    expect(t.status).toBe(200);
    expect(t.body.codigoRecuperacao).toEqual(expect.any(String));
    expect((await entrar('LDA-101-0007', 'QBM4-WFQZ', 'aluno')).status).toBe(401);
    expect((await entrar('LDA-101-0007', 'Graca#2026', 'aluno')).status).toBe(200);
  });

  it('o código de outro aluno, um caducado ou um inventado continuam a dar 401', async () => {
    await codigoAntigo(isabel.id, 'HHHH-2345');
    await codigoAntigo(isabel.id, 'JJJJ-2345', '-1 day');
    const r = await entrar('LDA-101-0007', 'HHHH-2345', 'aluno');
    expect(r.status).toBe(401);
    expect(r.body.mensagem).toBe('N.º de processo ou palavra-passe incorrectos.');
    const processo = (await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [isabel.id])).numero_processo;
    expect((await entrar(processo, 'JJJJ-2345', 'aluno')).status).toBe(401);
    expect((await entrar('LDA-101-0007', 'AAAA-BBBB', 'aluno')).status).toBe(401);
  });

  it('a equipa da escola não entra assim (só alunos e encarregados têm códigos)', async () => {
    const processo = (await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [isabel.id])).numero_processo;
    expect((await entrar(processo, 'HHHH-2345', 'professor')).status).toBe(401);
    expect(await ctx.um('SELECT utilizador_id FROM alunos WHERE id = $1', [isabel.id])).toEqual({ utilizador_id: null });
  });

  it('a página antiga «Activar a conta» continua a aceitar o código (QR das folhas antigas)', async () => {
    const processo = (await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [isabel.id])).numero_processo;
    const r = await ctx.anonimo().post('/api/v1/auth/activar-aluno')
      .send({ numeroProcesso: processo, codigo: 'HHHH-2345', palavraPasse: 'Isabel#2026' });
    expect(r.status).toBe(200);
    expect((await entrar(processo, 'Isabel#2026', 'aluno')).status).toBe(200);
  });
});
