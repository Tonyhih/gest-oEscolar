import { describe, it, expect } from 'vitest';
import { CATALOGO } from '../../src/pdf/documentos/catalogo.js';
import { DOCUMENTOS, geradorPdf } from '../../src/pdf/gerador.js';
import * as documentos from '../../src/pdf/documentos.js';

// Fase 3 (F3.1): cada documento em PDF está no seu ficheiro e o catálogo junta-os. O gerador (thread principal) pede
// os documentos ao trabalhador pelo nome; os nomes têm de ser os mesmos dos dois lados.

describe('Catálogo dos documentos em PDF', () => {
  it('tem os 18 documentos, todos funções', () => {
    expect(Object.keys(CATALOGO).length).toBe(18);
    expect(Object.values(CATALOGO).every((f) => typeof f === 'function')).toBe(true);
  });

  it('o gerador pede exactamente os documentos do catálogo', () => {
    expect([...DOCUMENTOS].sort()).toEqual(Object.keys(CATALOGO).sort());
    expect(Object.keys(geradorPdf(null)).sort()).toEqual(Object.keys(CATALOGO).sort());
  });

  it('o gerador põe em pausa a ligação que recebe antes de esperar pelo trabalhador (F3.2)', async () => {
    let pausada = false;
    const pedido = geradorPdf({ pausar: async () => { pausada = true; throw new Error('parar aqui'); } }).recibo({});
    await expect(pedido).rejects.toThrow('parar aqui');
    expect(pausada).toBe(true);
  });

  it('pdf/documentos.js reexporta as mesmas funções do catálogo', () => {
    for (const [nome, f] of Object.entries(CATALOGO)) expect(documentos[nome]).toBe(f);
  });
});
