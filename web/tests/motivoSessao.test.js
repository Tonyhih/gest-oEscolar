import { describe, it, expect } from 'vitest';
import { lerMotivo, guardarMotivo, apagarMotivo, motivoValido, MOTIVOS_COMUNS, MINIMO_MOTIVO } from '../src/util/motivoSessao.js';

const armazem = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

describe('motivo da sessão', () => {
  it('guarda e volta a ler o motivo (vale para as grelhas seguintes)', () => {
    const a = armazem();
    expect(lerMotivo(a)).toBe('');
    guardarMotivo('Erro de transcrição da pauta', a);
    expect(lerMotivo(a)).toBe('Erro de transcrição da pauta');
  });

  it('apaga com texto vazio ou ao terminar a sessão', () => {
    const a = armazem();
    guardarMotivo('Decisão de recurso', a);
    guardarMotivo('   ', a);
    expect(lerMotivo(a)).toBe('');
    guardarMotivo('Decisão de recurso', a);
    apagarMotivo(a);
    expect(lerMotivo(a)).toBe('');
  });

  it('o motivo tem de ter 10 caracteres ou mais, como pede a API', () => {
    expect(motivoValido('curto')).toBe(false);
    expect(motivoValido('  Recurso   ')).toBe(false);
    expect(motivoValido('Decisão de recurso')).toBe(true);
    for (const m of MOTIVOS_COMUNS) expect(m.length).toBeGreaterThanOrEqual(MINIMO_MOTIVO);
  });

  it('sem armazenamento, não falha', () => {
    expect(lerMotivo(null)).toBe('');
    expect(() => guardarMotivo('Decisão de recurso', null)).not.toThrow();
  });
});
