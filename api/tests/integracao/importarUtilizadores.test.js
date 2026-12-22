import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';

let ctx;
beforeAll(async () => { ctx = await criarContexto(); });
const dir = () => ctx.como(A.director);

describe('Utilizadores: importar uma lista do Excel', { timeout: 60000 }, () => {
  it('cria as contas, põe o n.º de agente na ficha do professor e devolve as credenciais uma vez', async () => {
    const r = await dir().post('/utilizadores/importar').send({ linhas: [
      { nome: 'Professora Importada Um (fictícia)', numeroAgente: 'AG-9001', email: 'importada1@lda101.test' },
      { nome: 'Professor Importado Dois (fictício)', numeroAgente: 'AG-9002', email: '' },
      { nome: 'Coordenadora Importada (fictícia)', numeroAgente: '', perfil: 'coordenador' },
    ] });
    expect(r.status).toBe(201);
    expect(r.body.recusadas).toEqual([]);
    expect(r.body.criados).toHaveLength(3);
    for (const c of r.body.criados) {
      expect(c.utilizador.nomeUtilizador).toMatch(/^[1-9]\d{3}$/);
      expect(c.palavraPasse.length).toBeGreaterThanOrEqual(8);
    }
    const ficha = await ctx.um(`SELECT p.numero_agente, u.perfil, u.senha_gerida, u.trocar_palavra_passe FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id
                               WHERE u.id = $1`, [r.body.criados[0].utilizador.id]);
    expect(ficha).toMatchObject({ numero_agente: 'AG-9001', perfil: 'professor', senha_gerida: false, trocar_palavra_passe: true });
    const coord = await ctx.um(`SELECT perfil FROM utilizadores WHERE id = $1`, [r.body.criados[2].utilizador.id]);
    expect(coord.perfil).toBe('coordenador');
    // A palavra-passe devolvida entra
    const login = await ctx.anonimo().post('/api/v1/auth/login')
      .send({ email: r.body.criados[1].utilizador.nomeUtilizador, palavraPasse: r.body.criados[1].palavraPasse, perfil: 'professor' });
    expect(login.status).toBe(200);
    const audit = await ctx.um(`SELECT depois FROM auditoria WHERE entidade = 'utilizador' AND accao = 'importar' ORDER BY criado_em DESC LIMIT 1`);
    expect(audit.depois).toMatchObject({ contas: 3, recusadas: 0 });
  });

  it('deixa de fora as linhas com problemas, com o motivo, e cria as outras', async () => {
    const r = await dir().post('/utilizadores/importar').send({ linhas: [
      { nome: 'Sem Agente (fictício)', numeroAgente: '' },
      { nome: 'Agente Já Registado (fictício)', numeroAgente: 'ag-1002' },
      { nome: 'Email Já Usado (fictício)', numeroAgente: 'AG-9101', email: 'ADAO@lda101.test' },
      { nome: 'Repetido Um (fictício)', numeroAgente: 'AG-9102' },
      { nome: 'Repetido Dois (fictício)', numeroAgente: 'AG-9102' },
    ] });
    expect(r.status).toBe(201);
    expect(r.body.criados.map((c) => c.linha)).toEqual([4]);
    expect(r.body.recusadas.map((x) => [x.linha, x.motivo])).toEqual([
      [1, 'Falta o n.º de agente.'],
      [2, 'O n.º de agente ag-1002 já está registado.'],
      [3, 'O email adao@lda101.test já tem conta.'],
      [5, 'O n.º de agente AG-9102 repete-se no ficheiro.'],
    ]);
  });

  it('valida o ficheiro e só o director importa', async () => {
    expect((await dir().post('/utilizadores/importar').send({ linhas: [] })).status).toBe(400);
    expect((await dir().post('/utilizadores/importar').send({ linhas: [{ nome: 'X Y Z', numeroAgente: '1', perfil: 'director' }] })).status).toBe(400);
    expect((await ctx.como(A.secretaria).post('/utilizadores/importar').send({ linhas: [{ nome: 'Nome Qualquer', numeroAgente: '1' }] })).status).toBe(403);
    expect((await ctx.como(A.subPedagogico).post('/utilizadores/importar').send({ linhas: [{ nome: 'Nome Qualquer', numeroAgente: '1' }] })).status).toBe(403);
  });

  it('o n.º de agente é por escola: outra escola pode ter o mesmo', async () => {
    const r = await ctx.como(B.director).post('/utilizadores/importar').send({ linhas: [{ nome: 'Professor Da Outra Escola', numeroAgente: 'AG-1002' }] });
    expect(r.status).toBe(201);
    expect(r.body.criados).toHaveLength(1);
  });
});
