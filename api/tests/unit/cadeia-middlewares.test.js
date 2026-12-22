import { describe, it, expect } from 'vitest';
import { criarRotas } from '../../src/routes/index.js';
import { ETAPAS, naEtapa } from '../../src/middleware/cadeia.js';

// F5.2: a ordem da cadeia de middlewares (Chain of Responsibility), lida das rotas montadas de verdade. A ordem e
// o porquê estão em src/middleware/cadeia.js. Se uma rota nova puser um elo fora do sítio (validar antes da
// permissão, um limite por utilizador antes da autenticação) ou esquecer a permissão, este teste falha.

const config = {
  producao: false,
  jwt: { segredo: 'segredo-de-teste-com-mais-de-32-caracteres', expira: '1h' },
  corsOrigens: [],
  limiteLogin: 10,
};

// As rotas autenticadas que não pedem uma permissão do perfil: são da própria sessão (quem sou, renovar, sair,
// mudar a palavra-passe, confirmar o email). Uma rota nova nesta situação tem de entrar aqui de propósito.
const SO_SESSAO = ['GET /auth/eu', 'POST /auth/renovar', 'POST /auth/sair', 'POST /auth/palavra-passe', 'POST /auth/email/enviar-confirmacao'];
// As rotas sem autenticação nem entrada pública: só leituras do sistema
const SEM_GUARDA = ['GET /saude', 'GET /auth/email/estado'];

const ORDEM = [ETAPAS.ENTRADA_PUBLICA, ETAPAS.AUTENTICACAO, ETAPAS.PERMISSAO, ETAPAS.VALIDACAO];
const ESCRITAS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function montadas() {
  const camadas = criarRotas(config).stack;
  const rotas = camadas.filter((c) => c.route).flatMap((c) => Object.keys(c.route.methods)
    .filter((m) => c.route.methods[m])
    .map((m) => ({ chave: `${m.toUpperCase()} ${c.route.path}`, metodo: m.toUpperCase(), etapas: c.route.stack.map((l) => l.handle.etapa ?? null) })));
  return { camadas, rotas };
}

describe('Cadeia de middlewares (Chain of Responsibility, F5.2)', () => {
  const { camadas, rotas } = montadas();

  it('o limite geral é o primeiro elo, antes de todas as rotas', () => {
    expect(camadas[0].route).toBeUndefined();
    expect(camadas[0].handle.etapa).toBe(ETAPAS.LIMITE_GERAL);
    expect(rotas.length > 100).toBe(true);
  });

  it('cada rota acaba num só controlador, depois de todos os elos', () => {
    for (const r of rotas) {
      expect([r.chave, r.etapas.at(-1)]).toEqual([r.chave, null]);
      expect([r.chave, r.etapas.filter((e) => e === null).length]).toEqual([r.chave, 1]);
    }
  });

  it('entrada pública → autenticação → permissão → validação, nunca por outra ordem', () => {
    for (const r of rotas) {
      const posicoes = r.etapas.filter((e) => ORDEM.includes(e)).map((e) => ORDEM.indexOf(e));
      expect([r.chave, posicoes]).toEqual([r.chave, [...posicoes].sort((a, b) => a - b)]);
      expect([r.chave, r.etapas.includes(ETAPAS.ENTRADA_PUBLICA) && r.etapas.includes(ETAPAS.AUTENTICACAO)]).toEqual([r.chave, false]);
    }
  });

  it('o limite por utilizador (PDF, importações) vem depois da autenticação e da permissão', () => {
    const comLimite = rotas.filter((r) => r.etapas.includes(ETAPAS.LIMITE_UTILIZADOR));
    expect(comLimite.length > 0).toBe(true);
    for (const r of comLimite) {
      const i = r.etapas.indexOf(ETAPAS.LIMITE_UTILIZADOR);
      expect([r.chave, r.etapas.indexOf(ETAPAS.AUTENTICACAO) < i, r.etapas.indexOf(ETAPAS.PERMISSAO) < i]).toEqual([r.chave, true, true]);
    }
  });

  it('toda a rota autenticada pede uma permissão, menos as da própria sessão', () => {
    const semPermissao = rotas.filter((r) => r.etapas.includes(ETAPAS.AUTENTICACAO) && !r.etapas.includes(ETAPAS.PERMISSAO)).map((r) => r.chave);
    expect(semPermissao.sort()).toEqual([...SO_SESSAO].sort());
  });

  it('toda a escrita passa pela autenticação (com a idempotência no fim) ou é uma entrada pública com limite', () => {
    const semGuarda = rotas.filter((r) => !r.etapas.includes(ETAPAS.AUTENTICACAO) && !r.etapas.includes(ETAPAS.ENTRADA_PUBLICA)).map((r) => r.chave);
    expect(semGuarda.sort()).toEqual([...SEM_GUARDA].sort());
    for (const r of rotas.filter((x) => ESCRITAS.has(x.metodo))) {
      expect([r.chave, r.etapas.includes(ETAPAS.AUTENTICACAO) || r.etapas.includes(ETAPAS.ENTRADA_PUBLICA)]).toEqual([r.chave, true]);
    }
  });

  it('naEtapa recusa uma etapa que não existe', () => {
    expect(() => naEtapa('depois_do_controlador', () => {})).toThrow(/Etapa desconhecida/);
  });
});
