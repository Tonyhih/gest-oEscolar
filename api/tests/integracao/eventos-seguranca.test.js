import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { criarContexto, A, PALAVRA_PASSE } from './contexto.js';
import { definirDestinoEventos } from '../../src/util/eventosSeguranca.js';
import { MAX_FALHAS } from '../../src/dominio/autenticacao/index.js';

// Etapa 08: os eventos de segurança ficam no registo, numa linha JSON cada, sem dados pessoais.
let ctx;
let linhas;
let repor;
const eventos = () => linhas.map((l) => JSON.parse(l));
const entrar = async (email, palavraPasse) => ctx.anonimo().post('/api/v1/auth/login').send({ email: await ctx.numero(email), palavraPasse });

beforeAll(async () => {
  ctx = await criarContexto();
  repor = definirDestinoEventos((l) => linhas.push(l));
});
afterAll(() => repor());
beforeEach(() => { linhas = []; });

describe('Eventos de segurança no registo', { timeout: 60000 }, () => {
  it('uma entrada falhada fica registada sem o email nem a palavra-passe', async () => {
    const senha = 'Errada#2026xyz';
    expect((await entrar(A.lurdes, senha)).status).toBe(401);
    const [e] = eventos();
    expect(e).toMatchObject({ seguranca: 'entrada_falhada', metodo: 'POST', rota: '/api/v1/auth/login', identificador: expect.stringMatching(/^[0-9a-f]{12}$/) });
    expect(e.ip).toBeTruthy();
    const texto = linhas.join('\n');
    expect(texto).not.toContain(A.lurdes);
    expect(texto).not.toContain(senha);
  });

  it('o mesmo identificador dá sempre o mesmo resumo; outro dá outro', async () => {
    await entrar(A.adao, 'Errada#1');
    await entrar(A.adao.toUpperCase(), 'Errada#2');
    await entrar(A.secretaria, 'Errada#3');
    const [a, b, c] = eventos().map((e) => e.identificador);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('o bloqueio do identificador e as tentativas seguintes ficam registados', async () => {
    const alvo = 'ninguem-bloqueado@exemplo.test';
    for (let i = 0; i < MAX_FALHAS; i += 1) await entrar(alvo, 'Errada#2026');
    expect((await entrar(alvo, 'Errada#2026')).status).toBe(429);
    const tipos = eventos().map((e) => e.seguranca);
    expect(tipos.filter((t) => t === 'entrada_falhada')).toHaveLength(MAX_FALHAS - 1);
    expect(tipos.at(-2)).toBe('identificador_bloqueado');
    expect(tipos.at(-1)).toBe('entrada_recusada_bloqueado');
    expect(linhas.join('\n')).not.toContain(alvo);
  });

  it('uma sessão inválida fica registada, sem o token', async () => {
    const falso = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.assinatura-falsa';
    const r = await ctx.anonimo().get('/api/v1/auth/eu').set('Authorization', `Bearer ${falso}`);
    expect(r.status).toBe(401);
    expect(eventos()).toEqual([expect.objectContaining({ seguranca: 'sessao_invalida', rota: '/api/v1/auth/eu' })]);
    expect(linhas.join('\n')).not.toContain(falso);
  });

  it('um acesso recusado fica registado com o id do utilizador e a rota sem ids', async () => {
    const { id } = await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.adao]);
    const turma = await ctx.um('SELECT id FROM turmas LIMIT 1');
    const r = await ctx.como(A.adao).delete(`/turmas/${turma.id}?x=1`);
    expect(r.status).toBe(403);
    expect(eventos()).toEqual([expect.objectContaining({ seguranca: 'acesso_recusado', utilizador: id, rota: '/api/v1/turmas/:id' })]);
  });

  it('pedidos normais e erros de regra não geram eventos', async () => {
    expect((await entrar(A.director, PALAVRA_PASSE)).status).toBe(200);
    expect((await ctx.como(A.director).get('/turmas')).status).toBe(200);
    expect((await ctx.como(A.director).get('/turmas/00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect(linhas).toEqual([]);
  });
});

describe('Pesquisa de encarregados (etapa 10)', { timeout: 60000 }, () => {
  const pesquisar = (q) => ctx.como(A.secretaria).get(`/encarregados?pesquisa=${encodeURIComponent(q)}`);

  it('«%» e «_» procuram essas letras, em vez de devolverem todos os encarregados', async () => {
    const todos = (await pesquisar('a')).body.length;
    expect(todos).toBeGreaterThan(1);
    expect((await pesquisar('%')).body).toEqual([]);
    expect((await pesquisar('_')).body).toEqual([]);
  });

  it('a pesquisa normal continua a funcionar', async () => {
    const r = await pesquisar('lukeny');
    expect(r.status).toBe(200);
    expect(r.body.some((e) => e.nome === 'Joana Lukeny')).toBe(true);
  });
});
