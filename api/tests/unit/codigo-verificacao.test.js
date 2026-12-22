import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { CodigoVerificacao } from '../../src/dominio/documentos/index.js';
import { blocoVerificacao } from '../../src/pdf/documentos/comum.js';
import { declaracao } from '../../src/pdf/documentos/declaracao.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

// Código de verificação dos documentos (decisão 7; migração 046).

describe('Código de verificação', () => {
  it('doze símbolos em três grupos, sem os que se confundem', () => {
    for (let i = 0; i < 200; i += 1) {
      const c = CodigoVerificacao.gerar(randomBytes);
      expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(c).not.toMatch(/[ILO01]/);
      expect(CodigoVerificacao.valido(c)).toBe(true);
    }
  });

  it('descarta os bytes que tornariam uns símbolos mais prováveis', () => {
    const bytes = [255, 250, 248, ...Array.from({ length: 12 }, (_, i) => i)];
    let usado = false;
    const c = CodigoVerificacao.gerar(() => { if (usado) throw new Error('pediu mais'); usado = true; return Uint8Array.from([...bytes, 0]); });
    expect(c).toBe('ABCD-EFGH-JKMN');
  });

  it('aceita o código escrito à mão (minúsculas, espaços, sem traços) e recusa o resto', () => {
    expect(CodigoVerificacao.normalizar(' abcd efgh jkmn ')).toBe('ABCD-EFGH-JKMN');
    expect(CodigoVerificacao.normalizar('ABCDEFGHJKMN')).toBe('ABCD-EFGH-JKMN');
    expect(CodigoVerificacao.normalizar('ABCD-EFGH-JKM')).toBeNull();
    expect(CodigoVerificacao.normalizar('ABCD-EFGH-JKM0')).toBeNull(); // 0 não existe nos códigos
    expect(CodigoVerificacao.normalizar(null)).toBeNull();
  });
});

describe('QR no PDF', () => {
  it('a declaração com código leva o código e o sítio; sem código não leva nada', async () => {
    const d = {
      tipo: 'frequencia', modelo: 2, escola: { nome: 'Escola Teste', municipio: 'Luanda', director: 'Ana', provincia: 'Luanda' },
      aluno: { nome: 'Graça', numeroProcesso: 'P1' }, dataEmissao: '2026-12-22', numeroTexto: '1/2026',
      matricula: { anoLectivo: '2026/2027', turma: '7.ª A', turno: 'manha', classe: '7', curso: null },
    };
    const com = semEspacos(textoPdf(await declaracao({ ...d, codigoVerificacao: 'ABCD-EFGH-JKMN', enderecoVerificacao: 'https://pjschool.tech/#/verificar/ABCD-EFGH-JKMN' })));
    expect(com).toContain('ABCD-EFGH-JKMN');
    expect(com).toContain('Verificar:pjschool.tech');
    const sem = semEspacos(textoPdf(await declaracao(d)));
    expect(sem).not.toContain('Verificar:');
  });

  it('não falha sem código (rascunhos e documentos antigos)', () => {
    expect(blocoVerificacao({}, {})).toBeUndefined();
  });
});
