import { describe, it, expect } from 'vitest';
import { ObservadorAuditoria, criarPublicador } from '../../src/aplicacao/observadores/index.js';
import { EventoDominio, TrimestrePublicado, DadosAlterados } from '../../src/dominio/partilhado/eventos.js';

const U = { id: 'u1', escolaId: 'e1' };

describe('ObservadorAuditoria (F4.2)', () => {
  it('grava o registo do evento com o cliente da transacção e o autor', async () => {
    const gravados = [];
    const o = new ObservadorAuditoria(async (bd, autor, registo) => gravados.push({ bd, autor, registo }));
    await o.tratar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }), { cliente: 'cliente' });
    expect(gravados).toEqual([{ bd: 'cliente', autor: { id: 'u1', escolaId: 'e1' },
      registo: { entidade: 'nota', entidadeId: 't1', accao: 'publicar', depois: { trimestre: 1 } } }]);
  });

  it('não grava os eventos que não são para auditar', async () => {
    class SoParaAvisos extends EventoDominio {}
    const gravados = [];
    await new ObservadorAuditoria(async (...a) => gravados.push(a)).tratar(new SoParaAvisos(U), { cliente: 'c' });
    expect(gravados).toEqual([]);
  });

  it('precisa da função que grava', () => {
    expect(() => new ObservadorAuditoria(null)).toThrow(/grava/);
  });

  it('o publicador da aplicação entrega todos os eventos à auditoria e já não aceita subscrições', async () => {
    const gravados = [];
    const p = criarPublicador({ registarAuditoria: async (bd, autor, r) => gravados.push(r.accao) });
    await p.publicar(new DadosAlterados(U, { entidade: 'turma', entidadeId: 't1', accao: 'exportar_pauta' }), { cliente: 'c' });
    expect(gravados).toEqual(['exportar_pauta']);
    expect(() => p.subscrever('*', () => {})).toThrow(/fixado/);
  });
});
