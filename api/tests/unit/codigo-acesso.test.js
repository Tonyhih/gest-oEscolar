import { describe, expect, it } from 'vitest';
import { CodigoAcesso } from '../../src/dominio/acessos/CodigoAcesso.js';

// F1.1: o formato dos códigos de acesso ao portal e as regras dos códigos de activação antigos (codigos_acesso).

const agora = new Date('2026-12-21T12:00:00Z');
const linha = (extra = {}) => ({ usado_em: null, expira_em: '2026-12-28T12:00:00Z', criador_perfil: 'secretaria', escola_estado: 'activo', ...extra });

describe('Formato dos códigos', () => {
  it('gera grupos de 4 com o alfabeto sem I, O, 0 e 1', () => {
    const bytes = Array.from({ length: 12 }, (_, i) => i * 7);
    const codigo = CodigoAcesso.deBytes(bytes, 3);
    expect(codigo).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(CodigoAcesso.deBytes([0, 1, 2, 3, 31, 32, 33, 255], 2)).toBe('ABCD-9AB9');
  });

  it('recusa bytes a menos ou um número de grupos inválido', () => {
    expect(() => CodigoAcesso.deBytes([1, 2, 3], 1)).toThrow(TypeError);
    expect(() => CodigoAcesso.deBytes([1, 2, 3, 4], 0)).toThrow(TypeError);
  });

  it('limpa espaços, hífenes e minúsculas', () => {
    expect(CodigoAcesso.limpar(' k7pq-4xzm ')).toBe('K7PQ4XZM');
  });

  it('reconhece a palavra-passe provisória (8 letras e algarismos) e recusa o resto', () => {
    expect(CodigoAcesso.comoPalavraPasseProvisoria('qbm4 wfqz')).toBe('QBM4-WFQZ');
    expect(CodigoAcesso.comoPalavraPasseProvisoria('QBM4-WFQZ')).toBe('QBM4-WFQZ');
    expect(CodigoAcesso.comoPalavraPasseProvisoria('Teste#2026')).toBeNull();
    expect(CodigoAcesso.comoPalavraPasseProvisoria('ABC')).toBeNull();
    expect(CodigoAcesso.comoPalavraPasseProvisoria(null)).toBeNull();
  });
});

describe('Código de activação antigo', () => {
  it('serve se não foi usado, não caducou e a escola está activa', () => {
    expect(CodigoAcesso.daLinha(linha()).serve(agora)).toBe(true);
    expect(CodigoAcesso.daLinha(linha({ usado_em: '2026-12-20T10:00:00Z' })).serve(agora)).toBe(false);
    expect(CodigoAcesso.daLinha(linha({ expira_em: '2026-12-21T12:00:00Z' })).serve(agora)).toBe(false);
    expect(CodigoAcesso.daLinha(linha({ escola_estado: 'suspensa' })).serve(agora)).toBe(false);
  });

  it('expirou conta a partir da hora em que caduca', () => {
    const c = CodigoAcesso.daLinha(linha({ expira_em: '2026-12-21T12:00:01Z' }));
    expect(c.expirou(agora)).toBe(false);
    expect(c.expirou(new Date('2026-12-21T12:00:01Z'))).toBe(true);
  });

  it('um código dado por um professor não repõe a palavra-passe de quem já escolheu a sua', () => {
    const daSecretaria = CodigoAcesso.daLinha(linha());
    const doProfessor = CodigoAcesso.daLinha(linha({ criador_perfil: 'professor' }));
    expect(daSecretaria.podeReporConta({ estado: 'activo' })).toBe(true);
    expect(daSecretaria.podeReporConta({ estado: 'inactivo' })).toBe(false);
    expect(doProfessor.podeReporConta({ estado: 'activo', trocarPalavraPasse: true })).toBe(false);
    expect(doProfessor.podeReporConta({ estado: 'activo', trocarPalavraPasse: true }, { aceitarProvisoria: true })).toBe(true);
    expect(doProfessor.podeReporConta({ estado: 'activo', trocarPalavraPasse: false }, { aceitarProvisoria: true })).toBe(false);
    expect(daSecretaria.podeReporConta(undefined)).toBe(false);
  });

  it('não se cria sem a data em que caduca, e não muda por fora', () => {
    expect(() => new CodigoAcesso({ escolaActiva: true })).toThrow(TypeError);
    expect(() => CodigoAcesso.daLinha(linha({ expira_em: 'ontem' }))).toThrow(TypeError);
    const c = CodigoAcesso.daLinha(linha());
    expect(() => { c.usado = true; }).toThrow();
    expect(c.paraLinha()).toEqual({ usado_em: null, expira_em: new Date('2026-12-28T12:00:00Z') });
  });
});
