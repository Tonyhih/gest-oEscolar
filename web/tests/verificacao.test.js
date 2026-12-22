import { describe, it, expect } from 'vitest';
import { normalizarCodigo } from '../src/util/verificacao.js';

describe('Verificação: o código escrito à mão', () => {
  it('fica no formato do documento', () => {
    expect(normalizarCodigo(' abcd efgh jkmn ')).toBe('ABCD-EFGH-JKMN');
    expect(normalizarCodigo('ABCD-EFGH-JKMN')).toBe('ABCD-EFGH-JKMN');
    expect(normalizarCodigo('ABCD-EFGH')).toBeNull();
    expect(normalizarCodigo(undefined)).toBeNull();
  });
});
