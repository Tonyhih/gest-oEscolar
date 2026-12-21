import { describe, it, expect } from 'vitest';
import { CATALOGO } from '../../src/pdf/documentos/catalogo.js';
import * as gerador from '../../src/pdf/gerador.js';
import * as documentos from '../../src/pdf/documentos.js';

// Fase 3 (F3.1): cada documento em PDF está no seu ficheiro e o catálogo junta-os. O gerador (thread principal) pede
// os documentos ao trabalhador pelo nome; os nomes têm de ser os mesmos dos dois lados.

describe('Catálogo dos documentos em PDF', () => {
  it('tem os 16 documentos, todos funções', () => {
    expect(Object.keys(CATALOGO).length).toBe(16);
    expect(Object.values(CATALOGO).every((f) => typeof f === 'function')).toBe(true);
  });

  it('o gerador pede exactamente os documentos do catálogo', () => {
    expect(Object.keys(gerador).sort()).toEqual(Object.keys(CATALOGO).sort());
  });

  it('pdf/documentos.js reexporta as mesmas funções do catálogo', () => {
    for (const [nome, f] of Object.entries(CATALOGO)) expect(documentos[nome]).toBe(f);
  });
});
