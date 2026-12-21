import { describe, it, expect } from 'vitest';
import { lerAmbiente, problemasProducao } from '../../src/config/ambiente.js';

// Revisão de segurança, etapa 11: em produção, a API recusa arrancar com configurações inseguras
const base = { NODE_ENV: 'production', JWT_SECRET: 'Zk3v9QpX2mL7tR4wN8yB1cH6dF0gJ5sAeU', CORS_ORIGENS: 'https://tonyhih.github.io' };

describe('Configuração de produção', () => {
  it('a configuração actual de produção passa', () => {
    expect(problemasProducao(base)).toEqual([]);
  });
  it('recusa o segredo de exemplo do .env.example e o dos testes', () => {
    for (const JWT_SECRET of ['troque-por-um-segredo-com-pelo-menos-32-caracteres', 'segredo-de-teste-com-mais-de-32-caracteres']) {
      const p = problemasProducao({ ...base, JWT_SECRET });
      expect(p).toHaveLength(1);
      expect(p[0]).not.toContain(JWT_SECRET); // nunca escreve o segredo
    }
  });
  it.each(['*', 'https://tonyhih.github.io,*', 'http://localhost:5173', 'https://tonyhih.github.io, http://127.0.0.1:4173', 'http://tonyhih.github.io'])(
    'recusa CORS_ORIGENS=%s', (CORS_ORIGENS) => {
      expect(problemasProducao({ ...base, CORS_ORIGENS }).length).toBeGreaterThan(0);
    });
  it('em desenvolvimento não verifica nada', () => {
    expect(problemasProducao({ ...base, NODE_ENV: 'development', CORS_ORIGENS: 'http://localhost:5173', JWT_SECRET: 'troque-por-um-segredo-com-pelo-menos-32-caracteres' })).toEqual([]);
  });
  it('os valores de email vazios (Compose sem segredo) contam como não definidos', () => {
    const c = lerAmbiente({ DATABASE_URL: 'x', JWT_SECRET: base.JWT_SECRET, CORS_ORIGENS: 'https://pjschool.tech', RESEND_API_KEY: '', EMAIL_REMETENTE: '', APP_URL: '' });
    expect(c.email).toEqual({ chave: null, remetente: 'PJschool <nao-responder@mail.pjschool.tech>' });
    expect(c.urlApp).toBe('https://pjschool.tech');
  });
  it('recusa APP_URL sem https em produção', () => {
    expect(problemasProducao({ ...base, APP_URL: 'http://pjschool.tech' })).toEqual(['APP_URL: use um endereço https://']);
  });
});
