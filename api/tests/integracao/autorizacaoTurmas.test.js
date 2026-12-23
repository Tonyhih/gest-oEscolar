import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, turmaDe } from './contexto.js';

let ctx, base;
beforeAll(async () => {
  ctx = await criarContexto();
  const t = await turmaDe(ctx, 'LDA-101', '7');
  base = await ctx.um(`SELECT ano_lectivo_id, classe_id FROM turmas WHERE id = $1`, [t]);
});
const novaTurma = (nome) => ({ anoLectivo: base.ano_lectivo_id, classe: base.classe_id, nome, turno: 'noite', capacidade: 30 });

describe('O director autoriza os subdirectores a criar turmas', { timeout: 60000 }, () => {
  it('por omissão, os dois estão autorizados (as escolas continuam como estavam)', async () => {
    const e = (await ctx.como(A.director).get('/escola')).body;
    expect(e).toMatchObject({ subpedagogicoCriaTurmas: true, subadministrativoCriaTurmas: true });
    expect((await ctx.como(A.subPedagogico).post('/turmas').send(novaTurma('SP1'))).status).toBe(201);
    expect((await ctx.como(A.subAdministrativo).post('/turmas').send(novaTurma('SA1'))).status).toBe(201);
  });

  it('desligado, o subdirector recebe 403 com a explicação; o outro e o director continuam a criar', async () => {
    const r = await ctx.como(A.director).put('/escola/autorizacao-turmas').send({ pedagogico: false });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ pedagogico: false, administrativo: true, secretaria: false });
    const recusa = await ctx.como(A.subPedagogico).post('/turmas').send(novaTurma('SP2'));
    expect(recusa.status).toBe(403);
    expect(recusa.body.mensagem).toMatch(/não autorizou/);
    expect((await ctx.como(A.subAdministrativo).post('/turmas').send(novaTurma('SA2'))).status).toBe(201);
    expect((await ctx.como(A.director).post('/turmas').send(novaTurma('DR2'))).status).toBe(201);
    const audit = await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'autorizar_turmas' ORDER BY id DESC LIMIT 1`);
    expect(audit.depois).toEqual({ pedagogico: false, administrativo: true, secretaria: false });
    // Volta a ligar
    await ctx.como(A.director).put('/escola/autorizacao-turmas').send({ pedagogico: true });
    expect((await ctx.como(A.subPedagogico).post('/turmas').send(novaTurma('SP3'))).status).toBe(201);
  });

  it('só o director muda a autorização; cada escola tem a sua', async () => {
    expect((await ctx.como(A.subAdministrativo).put('/escola/autorizacao-turmas').send({ administrativo: true })).status).toBe(403);
    expect((await ctx.como(A.subPedagogico).put('/escola/autorizacao-turmas').send({ pedagogico: true })).status).toBe(403);
    expect((await ctx.como(A.director).put('/escola/autorizacao-turmas').send({})).status).toBe(400);
    await ctx.como(A.director).put('/escola/autorizacao-turmas').send({ administrativo: false });
    expect((await ctx.como(B.director).get('/escola')).body.subadministrativoCriaTurmas).toBe(true);
  });
});
