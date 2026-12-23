import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  PROVINCIAS, municipiosDe, provinciaOficial, municipioOficial, uniformizarLocal, chaveLocal,
} from '../../src/dominio/angola.js';
import { escola, localEscola } from '../../src/validacao/esquemas.js';

// Quadro 9 dos Resultados Definitivos do RGPH-2024 (INE): municípios por província segundo a Lei n.º 14/24
const MUNICIPIOS_INE = {
  Cabinda: 10, Zaire: 11, 'Uíge': 23, Bengo: 12, Luanda: 16, 'Icolo e Bengo': 7, 'Cuanza-Norte': 17, 'Cuanza-Sul': 24,
  Malanje: 27, 'Lunda-Norte': 19, 'Lunda-Sul': 14, Moxico: 12, 'Moxico Leste': 9, 'Bié': 19, Huambo: 17, Benguela: 23,
  Namibe: 9, 'Huíla': 23, Cunene: 14, Cubango: 11, Cuando: 9,
};

describe('Províncias e municípios de Angola (Lei n.º 14/24)', () => {
  it('21 províncias e 326 municípios, com as contagens do INE', () => {
    expect(PROVINCIAS).toHaveLength(21);
    expect([...PROVINCIAS].sort()).toEqual(Object.keys(MUNICIPIOS_INE).sort());
    for (const p of PROVINCIAS) expect([p, municipiosDe(p).length]).toEqual([p, MUNICIPIOS_INE[p]]);
    expect(PROVINCIAS.reduce((s, p) => s + municipiosDe(p).length, 0)).toBe(326);
  });

  it('nenhum município aparece duas vezes, mesmo escrito de outra maneira', () => {
    const chaves = PROVINCIAS.flatMap((p) => municipiosDe(p).map(chaveLocal));
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('as listas vêm por ordem alfabética', () => {
    expect(PROVINCIAS.slice(0, 3)).toEqual(['Bengo', 'Benguela', 'Bié']);
    expect(municipiosDe('Huíla')).toContain('Lubango');
    expect(municipiosDe('Inexistente')).toEqual([]);
  });

  it('a API e a web usam a mesma lista', () => {
    const api = readFileSync(new URL('../../src/dominio/angola.js', import.meta.url), 'utf8');
    const web = readFileSync(new URL('../../../web/src/util/angola.js', import.meta.url), 'utf8');
    expect(web).toBe(api);
  });

  it('reconhece a província e o município escritos de outra maneira', () => {
    expect(provinciaOficial('HUILA')).toBe('Huíla');
    expect(provinciaOficial(' kwanza sul ')).toBe('Cuanza-Sul');
    expect(provinciaOficial('Lunda Norte')).toBe('Lunda-Norte');
    expect(provinciaOficial('Cuando Cubango')).toBeNull();
    expect(municipioOficial('HUILA', 'lubango')).toBe('Lubango');
    expect(municipioOficial('Zaire', "M'Banza Kongo")).toBe('Mbanza Kongo');
    expect(municipioOficial('Namibe', 'Tombua')).toBe('Tômbwa');
    expect(municipioOficial('Huíla', 'Lobito')).toBeNull();
  });

  it('uniformiza o que estava gravado sem perder nada', () => {
    expect(uniformizarLocal('HUILA', 'Lubango')).toEqual({ provincia: 'Huíla', municipio: 'Lubango', completo: true });
    // Cuando Cubango deu duas províncias: decide o município
    expect(uniformizarLocal('Cuando Cubango', 'Menongue')).toEqual({ provincia: 'Cubango', municipio: 'Menongue', completo: true });
    // Município que não é da província: só a província muda
    expect(uniformizarLocal('huila', 'Benguela')).toEqual({ provincia: 'Huíla', municipio: 'Benguela', completo: false });
    // Nada reconhecido, ou sem província: fica igual
    expect(uniformizarLocal('Província X', 'Bairro Y')).toEqual({ provincia: 'Província X', municipio: 'Bairro Y', completo: false });
    expect(uniformizarLocal(null, 'Lubango')).toEqual({ provincia: null, municipio: 'Lubango', completo: false });
  });
});

describe('Registo da escola: local só da lista', () => {
  const base = { nome: 'Instituto Teste', codigo: 'hl-01', natureza: 'privada', ciclos: ['ii_ciclo_tecnico'] };

  it('grava o nome oficial', () => {
    const r = escola.safeParse({ ...base, provincia: 'HUILA', municipio: 'lubango' });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ provincia: 'Huíla', municipio: 'Lubango' });
    // O código gera-se ao gravar (sigla da província e número): o que vier no pedido não passa
    expect(r.data).not.toHaveProperty('codigo');
  });

  it('recusa uma província fora da lista ou um município de outra província', () => {
    const p = escola.safeParse({ ...base, provincia: 'Cuando Cubango', municipio: 'Menongue' });
    expect(p.success).toBe(false);
    expect(p.error.issues[0]).toMatchObject({ path: ['provincia'], message: 'Escolha a província da lista.' });
    const m = localEscola.safeParse({ provincia: 'Huíla', municipio: 'Lobito' });
    expect(m.success).toBe(false);
    expect(m.error.issues[0]).toMatchObject({ path: ['municipio'], message: 'Escolha um município da província Huíla.' });
  });
});
