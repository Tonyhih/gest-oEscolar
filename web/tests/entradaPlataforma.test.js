import { describe, expect, it } from 'vitest';
import { entradaDoRegresso, entradaPlataformaLembrada, lembrarEntradaPlataforma, marcarIndexacao } from '@/util/entradaPlataforma.js';
import { rotas } from '@/router/index.js';
import { ORDEM_ENTRADA, PERFIS_ENTRADA } from '@/util/perfisEntrada.js';

const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

describe('Entrada da administração da plataforma', () => {
  it('tem a sua rota, pública e não indexada, fora das opções do ecrã da escola', () => {
    const r = rotas.find((x) => x.name === 'entrar-plataforma');
    expect(r.path).toBe('/plataforma/entrar');
    expect(r.meta).toMatchObject({ publica: true, semIndexar: true });
    expect(rotas.filter((x) => x.meta?.semIndexar).map((x) => x.name)).toEqual(['entrar-plataforma']);
    expect([...ORDEM_ENTRADA, ...Object.keys(PERFIS_ENTRADA)]).not.toContain('plataforma');
    expect(JSON.stringify(PERFIS_ENTRADA)).not.toMatch(/plataforma\/entrar/);
  });

  it('o aparelho lembra só um sim ou não, e os regressos da aplicação voltam à entrada certa', () => {
    const a = memoria();
    expect(entradaPlataformaLembrada(a)).toBe(false);
    lembrarEntradaPlataforma(true, a);
    expect(entradaPlataformaLembrada(a)).toBe(true);
    for (const query of [{ passo: 'formulario' }, { expirou: '1', r: '/plataforma/escolas' }, { bloqueio: 'tentativas' }]) {
      expect(entradaDoRegresso({ name: 'entrar', query }, true)).toEqual({ name: 'entrar-plataforma', query });
    }
    // O «Entrar» da página pública abre sempre o ecrã da escola; sem a marca, nada muda
    expect(entradaDoRegresso({ name: 'entrar', query: {} }, true)).toBe(true);
    expect(entradaDoRegresso({ name: 'entrar', query: { passo: 'formulario' } }, false)).toBe(true);
    expect(entradaDoRegresso({ name: 'inicio', query: { r: '/' } }, true)).toBe(true);
    lembrarEntradaPlataforma(false, a);
    expect(entradaPlataformaLembrada(a)).toBe(false);
  });

  it('põe e tira o noindex conforme a página', () => {
    marcarIndexacao(document, true);
    marcarIndexacao(document, true);
    const metas = document.querySelectorAll('meta[name="robots"]');
    expect([metas.length, metas[0].content]).toEqual([1, 'noindex, nofollow']);
    marcarIndexacao(document, false);
    expect(document.querySelectorAll('meta[name="robots"]').length).toBe(0);
  });
});
