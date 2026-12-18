import { describe, it, expect, beforeEach, vi } from 'vitest';
import { terminarSessao, enviarSaidasPendentes } from '@/api/cliente.js';

// «Sair» termina a sessão no servidor (revisão de segurança, etapa 01)
const JTI = '3f2b8c1e-0d4a-4c8e-9b7a-2e5f6a7b8c9d';
const TOKEN = `x.${btoa(JSON.stringify({ sub: 'u1', jti: JTI })).replace(/=+$/, '')}.assinatura`;
const ok = () => Promise.resolve({ ok: true, status: 204 });
const semRede = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe('«Sair»', () => {
  it('com rede, pede ao servidor que termine a sessão deste token', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok);
    await terminarSessao(TOKEN);
    expect(String(f.mock.calls[0][0])).toMatch(/\/auth\/sair$/);
    expect(f.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(localStorage.getItem('pjschool.saidas-pendentes')).toBeNull();
  });

  it('sem rede, guarda só o identificador da sessão (nunca o token) e envia-o quando a rede volta', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await terminarSessao(TOKEN);
    const guardado = localStorage.getItem('pjschool.saidas-pendentes');
    expect(JSON.parse(guardado)).toEqual([JTI]);
    expect(guardado).not.toContain('assinatura');
    vi.restoreAllMocks(); // o vitest 3+ reaproveita o mesmo espião: sem isto, a chamada anterior ficaria em mock.calls
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok);
    await enviarSaidasPendentes();
    expect(String(f.mock.calls[0][0])).toMatch(/\/auth\/sair-pendente$/);
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ jti: JTI });
    expect(f.mock.calls[0][1].headers.Authorization).toBeUndefined();
    expect(localStorage.getItem('pjschool.saidas-pendentes')).toBeNull();
  });
});
