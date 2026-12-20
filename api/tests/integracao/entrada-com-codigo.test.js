import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, alunoPorNome } from './contexto.js';

// O aluno (ou o encarregado) escreve no ecrã de entrada o n.º de processo (ou o telemóvel) e o código de
// activação que a escola lhe deu, no lugar da palavra-passe. Antes recebia «N.º de processo ou
// palavra-passe incorrectos.» e não percebia porquê. Agora a API diz que é o código de activação e o
// ecrã leva-o à página «Activar a conta», já preenchida. Nada é criado sem ele escolher a palavra-passe.
let ctx, graca, joana, telJoana;
const entrar = (email, palavraPasse, perfil) => ctx.anonimo().post('/api/v1/auth/login').send({ email, palavraPasse, perfil });

beforeAll(async () => {
  ctx = await criarContexto();
  graca = await alunoPorNome(ctx, 'Graça Lukeny'); // 7.ª A, sem conta, n.º de processo LDA-101-0007
  joana = await ctx.um(`SELECT id, telefone_normalizado FROM encarregados WHERE nome = 'Joana Lukeny'`);
  telJoana = joana.telefone_normalizado.slice(3);
});

describe('Código de activação escrito no lugar da palavra-passe', () => {
  it('aluno: responde CODIGO_ACTIVACAO com o n.º de processo e o código, e não cria a conta', async () => {
    const { codigo } = (await ctx.como(A.secretaria).post(`/alunos/${graca.id}/codigo-acesso`)).body;
    const r = await entrar('lda 101 0007', codigo.toLowerCase(), 'aluno');
    expect(r.status).toBe(409);
    expect(r.body.codigo).toBe('CODIGO_ACTIVACAO');
    expect(r.body.detalhes).toEqual({ quem: 'aluno', numeroProcesso: 'LDA-101-0007', codigo });
    expect(r.body.mensagem).toContain('código de activação');
    expect(await ctx.um('SELECT utilizador_id FROM alunos WHERE id = $1', [graca.id])).toEqual({ utilizador_id: null });
    // Depois de activar, o mesmo código já não abre nada: volta a ser «incorrectos»
    expect((await ctx.anonimo().post('/api/v1/auth/activar-aluno')
      .send({ numeroProcesso: 'LDA-101-0007', codigo, palavraPasse: 'Graca#2026' })).status).toBe(200);
    expect((await entrar('LDA-101-0007', codigo, 'aluno')).status).toBe(401);
    expect((await entrar('LDA-101-0007', 'Graca#2026', 'aluno')).status).toBe(200);
  });

  it('o código de outro aluno ou um código inventado continuam a dar 401', async () => {
    const helder = await alunoPorNome(ctx, 'Isabel Ndala');
    const { codigo } = (await ctx.como(A.secretaria).post(`/alunos/${helder.id}/codigo-acesso`)).body;
    const r = await entrar('LDA-101-0007', codigo, 'aluno');
    expect(r.status).toBe(401);
    expect(r.body.mensagem).toBe('N.º de processo ou palavra-passe incorrectos.');
    expect((await entrar('LDA-101-0007', 'AAAA-BBBB', 'aluno')).status).toBe(401);
  });

  it('encarregado: o telemóvel e o código levam à activação', async () => {
    const { codigo } = (await ctx.como(A.secretaria).post(`/encarregados/${joana.id}/codigo-acesso`)).body;
    const r = await entrar(telJoana, codigo, 'encarregado');
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigo: 'CODIGO_ACTIVACAO', detalhes: { quem: 'encarregado', telefone: telJoana, codigo } });
    expect(await ctx.um('SELECT utilizador_id FROM encarregados WHERE id = $1', [joana.id])).toEqual({ utilizador_id: null });
  });

  it('a equipa da escola não recebe esta resposta (só alunos e encarregados têm códigos)', async () => {
    const isabel = await alunoPorNome(ctx, 'Isabel Ndala');
    const processo = (await ctx.um('SELECT numero_processo FROM alunos WHERE id = $1', [isabel.id])).numero_processo;
    const { codigo } = (await ctx.como(A.secretaria).post(`/alunos/${isabel.id}/codigo-acesso`)).body;
    expect((await entrar(processo, codigo, 'professor')).status).toBe(401);
  });
});
