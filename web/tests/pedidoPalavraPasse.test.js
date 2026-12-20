import { describe, it, expect } from 'vitest';
import { MAX_PEDIDO, ehPdf, escolherPedido, lerPedidoAssinado } from '../src/util/pedidoPalavraPasse.js';

const dataUrl = (tipo, bytes) => `data:${tipo};base64,${'A'.repeat(Math.ceil(bytes / 3) * 4)}`;

describe('Pedido assinado do director (redefinir a palavra-passe)', () => {
  it('reconhece um PDF pelo tipo ou, sem tipo, pela extensão', () => {
    expect(ehPdf({ type: 'application/pdf', name: 'x' })).toBe(true);
    expect(ehPdf({ type: '', name: 'Pedido.PDF' })).toBe(true);
    expect(ehPdf({ type: 'image/jpeg', name: 'foto.pdf' })).toBe(false);
  });

  it('escolhe o primeiro PDF ou JPEG que cabe nos 800 KB', () => {
    const grande = dataUrl('image/jpeg', MAX_PEDIDO + 3000);
    const cabe = dataUrl('image/jpeg', MAX_PEDIDO - 3000);
    expect(escolherPedido([grande, cabe])).toBe(cabe);
    expect(escolherPedido([dataUrl('image/png', 100)])).toBeNull();
    expect(escolherPedido([grande])).toBeNull();
  });

  it('recusa um PDF maior do que 800 KB e ficheiros que não são PDF nem fotografia', async () => {
    await expect(lerPedidoAssinado({ type: 'application/pdf', name: 'p.pdf', size: MAX_PEDIDO + 1 })).rejects.toThrow('800 KB');
    await expect(lerPedidoAssinado({ type: 'text/plain', name: 'p.txt', size: 10 })).rejects.toThrow('PDF ou uma fotografia');
  });
});
