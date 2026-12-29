import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configurarCliente, descarregar } from '@/api/cliente.js';

// Imprimir uma factura gasta o original (facturação electrónica, entrega 10): é um POST, e sem rede não pode ficar na fila.
beforeEach(() => {
  configurarCliente({ token: () => 'x', sessaoInvalida: () => {} });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('Descarregar', () => {
  it('sem corpo é uma consulta; com corpo é um POST, sem chave de envio', async () => {
    const pedidos = [];
    vi.stubGlobal('fetch', vi.fn(async (url, o) => { pedidos.push([o.method, JSON.parse(o.body ?? 'null'), Object.keys(o.headers)]); return { ok: true, status: 200, blob: async () => new Blob(['pdf']) }; }));
    await descarregar('/a', 'a.pdf');
    await descarregar('/b', 'b.pdf', undefined, { formato: 'talao' });
    expect(pedidos).toEqual([['GET', null, ['Authorization']], ['POST', { formato: 'talao' }, ['Authorization', 'Content-Type']]]);
  });

  it('sem rede, avisa e não guarda nada para depois', async () => {
    const fila = vi.fn();
    window.addEventListener('pjschool:fila', fila);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('sem rede'); }));
    await expect(descarregar('/b', 'b.pdf', undefined, { formato: 'a4' })).rejects.toThrow(/precisam de internet/);
    expect(fila).not.toHaveBeenCalled();
    window.removeEventListener('pjschool:fila', fila);
  });
});
