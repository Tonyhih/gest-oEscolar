import { describe, it, expect } from 'vitest';
import {
  EventoDominio, DadosAlterados, TrimestrePublicado, NotasLancadas, PagamentoRegistado, PublicadorEventos, EventosDaOperacao,
  FaltasMarcadas, FaltaDisciplinarMarcada, PagamentoAnulado,
} from '../../src/dominio/partilhado/eventos.js';

const U = { id: 'u1', escolaId: 'e1', nome: 'Não entra no evento' };

describe('Eventos do domínio (F4.1)', () => {
  it('um evento tem tipo, autor e dados, e não muda depois de criado', () => {
    const e = new TrimestrePublicado(U, { turmaId: 't1', trimestre: 2 });
    expect(e.tipo).toBe('TrimestrePublicado');
    expect(e.autor).toEqual({ id: 'u1', escolaId: 'e1' });
    expect(e.escolaId).toBe('e1');
    expect(e.dados).toEqual({ turmaId: 't1', trimestre: 2 });
    expect(Object.isFrozen(e)).toBe(true);
    expect(Object.isFrozen(e.dados)).toBe(true);
  });

  it('não há evento sem autor nem sem os dados de que precisa', () => {
    expect(() => new TrimestrePublicado(null, { turmaId: 't1', trimestre: 1 })).toThrow(/autor/);
    expect(() => new TrimestrePublicado(U, { turmaId: 't1' })).toThrow(/trimestre/);
    expect(() => new DadosAlterados(U, { entidade: 'turma' })).toThrow(/accao/);
    expect(() => new PagamentoRegistado(U, { alunoId: 'a1' })).toThrow(/pagamento/);
  });

  it('cada evento descreve-se para a auditoria como os casos de uso o fazem hoje', () => {
    expect(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 3 }).registoAuditoria())
      .toEqual({ entidade: 'nota', entidadeId: 't1', accao: 'publicar', depois: { trimestre: 3 } });
    expect(new NotasLancadas(U, { turmaId: 't1', disciplinaId: 'd1', trimestre: 1, itens: [{ a: 1 }], pesosAc: null,
      accao: 'lancar_mestre', justificacao: 'erro do professor' }).registoAuditoria())
      .toEqual({ entidade: 'nota', entidadeId: 't1', accao: 'lancar_mestre',
        depois: { disciplina: 'd1', trimestre: 1, pesosAc: null, itens: [{ a: 1 }] }, justificacao: 'erro do professor' });
    expect(new PagamentoRegistado(U, { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '12/2026', total: 5000, metodo: 'tpa' })
      .registoAuditoria())
      .toEqual({ entidade: 'aluno', entidadeId: 'a1', accao: 'registar_pagamento', depois: { recibo: '12/2026', total: 5000, metodo: 'tpa' } });
    expect(new DadosAlterados(U, { entidade: 'turma', entidadeId: 't1', accao: 'editar', depois: { sala: 'B2' } }).registoAuditoria())
      .toEqual({ entidade: 'turma', entidadeId: 't1', accao: 'editar', antes: null, depois: { sala: 'B2' }, justificacao: null });
  });

  it('a anulação de um pagamento descreve-se para a auditoria como antes', () => {
    expect(new PagamentoAnulado(U, { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', total: 5500, motivo: 'Erro' }).registoAuditoria())
      .toEqual({ entidade: 'aluno', entidadeId: 'a1', accao: 'anular_pagamento', antes: { recibo: '7/2026', total: 5500 }, justificacao: 'Erro' });
  });

  it('as faltas descrevem-se para a auditoria como antes', () => {
    const m = ['m1', 'm2'];
    const e = new FaltasMarcadas(U, { turmaId: 't1', disciplinaId: 'd1', data: '2026-12-10', trimestre: 1, matriculas: m });
    m.push('m3');
    expect(e.registoAuditoria()).toEqual({ entidade: 'falta', entidadeId: 't1', accao: 'marcar',
      depois: { disciplina: 'd1', data: '2026-12-10', matriculas: ['m1', 'm2'] } });
    expect(new FaltaDisciplinarMarcada(U, { faltaId: 'f1', matriculaId: 'm1', alunoId: 'a1', aluno: 'Ana', disciplinaId: 'd1',
      disciplina: 'Matemática', data: '2026-12-10', trimestre: 1, ocorrencia: 'Indisciplina' }).registoAuditoria())
      .toEqual({ entidade: 'falta', entidadeId: 'f1', accao: 'falta_disciplinar', depois: { data: '2026-12-10', ocorrencia: 'Indisciplina' } });
    expect(() => new FaltasMarcadas(U, { turmaId: 't1', matriculas: [] })).toThrow(/disciplina/);
  });

  it('um evento novo sem descrição de auditoria não fica na auditoria', () => {
    class AlgoAconteceu extends EventoDominio {}
    const e = new AlgoAconteceu(U);
    expect(e.tipo).toBe('AlgoAconteceu');
    expect(e.registoAuditoria()).toBeNull();
  });
});

describe('PublicadorEventos', () => {
  it('entrega a cada observador do tipo, pela ordem, e depois aos de todos os eventos', async () => {
    const vistos = [];
    const p = new PublicadorEventos()
      .subscrever(TrimestrePublicado, (e, c) => vistos.push(['funcao', e.tipo, c.cliente]))
      .subscrever('*', (e) => vistos.push(['todos', e.tipo]))
      .subscrever(TrimestrePublicado, { tratar(e) { vistos.push(['objecto', e.tipo, this instanceof Object]); } })
      .subscrever(PagamentoRegistado, () => vistos.push(['nunca']));
    await p.publicar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }), { cliente: 'c' });
    expect(vistos).toEqual([['funcao', 'TrimestrePublicado', 'c'], ['objecto', 'TrimestrePublicado', true], ['todos', 'TrimestrePublicado']]);
  });

  it('um observador que falha pára a entrega e o erro sobe', async () => {
    const vistos = [];
    const p = new PublicadorEventos()
      .subscrever('*', () => { throw new Error('auditoria em baixo'); })
      .subscrever('*', () => vistos.push('depois'));
    let erro = null;
    try { await p.publicar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }), {}); } catch (e) { erro = e; }
    expect(erro?.message).toBe('auditoria em baixo');
    expect(vistos).toEqual([]);
  });

  it('só aceita classes de evento e observadores válidos, e fecha depois de fixado', () => {
    const p = new PublicadorEventos();
    expect(() => p.subscrever(Object, () => {})).toThrow(/classe de evento/);
    expect(() => p.subscrever('*', {})).toThrow(/tratar/);
    p.fixar();
    expect(() => p.subscrever('*', () => {})).toThrow(/fixado/);
  });
});

describe('EventosDaOperacao (unidade de trabalho)', () => {
  it('publica os eventos pela ordem em que foram registados e depois fecha', async () => {
    const vistos = [];
    const p = new PublicadorEventos().subscrever('*', (e) => vistos.push(e.dados.trimestre));
    const eventos = new EventosDaOperacao();
    eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
    eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 2 }));
    expect(eventos.pendentes.length).toBe(2);
    await eventos.publicar(p, {});
    expect(vistos).toEqual([1, 2]);
    expect(() => eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 3 }))).toThrow(/dentro da transacção/);
  });

  it('só regista eventos do domínio', () => {
    expect(() => new EventosDaOperacao().registar({ tipo: 'Falso' })).toThrow(/EventoDominio/);
  });

  it('sem eventos não precisa de publicador; com eventos e sem publicador é um erro', async () => {
    await new EventosDaOperacao().publicar(null, {});
    const eventos = new EventosDaOperacao();
    eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
    let erro = null;
    try { await eventos.publicar(null, {}); } catch (e) { erro = e; }
    expect(erro?.message).toMatch(/TrimestrePublicado/);
  });
});
