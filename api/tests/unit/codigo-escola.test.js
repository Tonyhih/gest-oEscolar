import { describe, it, expect } from 'vitest';
import { CodigoEscola } from '../../src/dominio/plataforma/index.js';
import { PROVINCIAS, siglaDaProvincia } from '../../src/dominio/angola.js';

describe('Código da escola (sigla da província e número)', () => {
  it('cada uma das 21 províncias tem uma sigla própria de 3 letras', () => {
    const siglas = PROVINCIAS.map(siglaDaProvincia);
    for (const s of siglas) expect(s).toMatch(/^[A-Z]{3}$/);
    expect(new Set(siglas).size).toBe(21);
    expect(siglaDaProvincia('Huíla')).toBe('HLA');
    expect(siglaDaProvincia('Luanda')).toBe('LDA');
    expect(siglaDaProvincia('Inexistente')).toBeNull();
  });

  it('o número tem 2 algarismos e passa a 3 depois de 99', () => {
    expect(CodigoEscola.de('Huíla', 1).valor).toBe('HLA-01');
    expect(CodigoEscola.de('Huíla', 99).valor).toBe('HLA-99');
    expect(CodigoEscola.de('Huíla', 100).valor).toBe('HLA-100');
    expect(String(CodigoEscola.de('Luanda', 7))).toBe('LDA-07');
  });

  it('é imutável e recusa uma província ou um número inválidos', () => {
    const c = CodigoEscola.de('Cabinda', 3);
    expect(Object.isFrozen(c)).toBe(true);
    expect([c.sigla, c.numero]).toEqual(['CAB', 3]);
    expect(() => CodigoEscola.de('Kwanza', 1)).toThrow(/província da lista/);
    expect(() => new CodigoEscola('HLA', 0)).toThrow(/Número/);
    expect(() => new CodigoEscola('hl', 1)).toThrow(/Sigla/);
  });
});
