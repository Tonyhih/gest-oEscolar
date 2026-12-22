import { describe, it, expect } from 'vitest';
import { ObservadorAvisos, criarPublicador } from '../../src/aplicacao/observadores/index.js';
import {
  PublicadorEventos, EventosDaOperacao, TrimestrePublicado, DadosAlterados, FaltasMarcadas, FaltaDisciplinarMarcada,
  PagamentoRegistado, PagamentoAnulado,
} from '../../src/dominio/partilhado/eventos.js';

const U = { id: 'u1', escolaId: 'e1' };

/** Um notificador falso: regista cada aviso com o cliente onde foi criado. */
function notificadorFalso() {
  const avisos = [];
  const notificador = (cliente) => ({
    notasPublicadas: async (escolaId, turmaId, trimestre) => avisos.push({ cliente, tipo: 'notas', escolaId, turmaId, trimestre }),
    verificarFaltas: async (escolaId, disciplinaId, trimestre, matriculas) =>
      avisos.push({ cliente, tipo: 'limite', escolaId, disciplinaId, trimestre, matriculas }),
    faltaDisciplinar: async (escolaId, falta) => avisos.push({ cliente, tipo: 'vermelha', escolaId, falta }),
    recibo: async (escolaId, dados) => avisos.push({ cliente, tipo: 'recibo', escolaId, dados }),
  });
  return { avisos, notificador };
}

describe('ObservadorAvisos (F4.3)', () => {
  it('trimestre publicado: avisa as famílias da turma com o cliente da transacção', async () => {
    const { avisos, notificador } = notificadorFalso();
    const p = new ObservadorAvisos(notificador).subscreverEm(new PublicadorEventos());
    await p.publicar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 2 }), { cliente: 'cliente' });
    expect(avisos).toEqual([{ cliente: 'cliente', tipo: 'notas', escolaId: 'e1', turmaId: 't1', trimestre: 2 }]);
  });

  it('faltas de uma aula: verifica o limite uma vez, para os alunos que faltaram', async () => {
    const { avisos, notificador } = notificadorFalso();
    const p = new ObservadorAvisos(notificador).subscreverEm(new PublicadorEventos());
    await p.publicar(new FaltasMarcadas(U, { turmaId: 't1', disciplinaId: 'd1', data: '2026-12-10', trimestre: 1, matriculas: ['m1', 'm2'] }),
      { cliente: 'c' });
    expect(avisos).toEqual([{ cliente: 'c', tipo: 'limite', escolaId: 'e1', disciplinaId: 'd1', trimestre: 1, matriculas: ['m1', 'm2'] }]);
  });

  it('falta vermelha: o aviso com a ocorrência e depois o limite da matrícula, uma vez cada', async () => {
    const { avisos, notificador } = notificadorFalso();
    const p = new ObservadorAvisos(notificador).subscreverEm(new PublicadorEventos());
    await p.publicar(new FaltaDisciplinarMarcada(U, {
      faltaId: 'f9', matriculaId: 'm1', alunoId: 'a1', aluno: 'Ana', disciplinaId: 'd1', disciplina: 'Matemática',
      data: '2026-12-10', trimestre: 1, ocorrencia: 'Indisciplina',
    }), { cliente: 'c' });
    expect(avisos).toEqual([
      { cliente: 'c', tipo: 'vermelha', escolaId: 'e1',
        falta: { id: 'f9', alunoId: 'a1', aluno: 'Ana', disciplina: 'Matemática', data: '2026-12-10', ocorrencia: 'Indisciplina' } },
      { cliente: 'c', tipo: 'limite', escolaId: 'e1', disciplinaId: 'd1', trimestre: 1, matriculas: ['m1'] },
    ]);
  });

  it('recibo emitido e anulado: um aviso ao encarregado em cada caso, com os dados de antes', async () => {
    const { avisos, notificador } = notificadorFalso();
    const p = new ObservadorAvisos(notificador).subscreverEm(new PublicadorEventos());
    await p.publicar(new PagamentoRegistado(U, { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', total: 5500, metodo: 'numerario' }),
      { cliente: 'c' });
    await p.publicar(new PagamentoAnulado(U, { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', total: 5500, motivo: 'Erro' }),
      { cliente: 'c' });
    expect(avisos).toEqual([
      { cliente: 'c', tipo: 'recibo', escolaId: 'e1', dados: { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', total: 5500 } },
      { cliente: 'c', tipo: 'recibo', escolaId: 'e1',
        dados: { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', anulado: true, motivo: 'Erro' } },
    ]);
  });

  it('precisa do notificador', () => {
    expect(() => new ObservadorAvisos(null)).toThrow(/notificador/);
  });

  it('o publicador da aplicação: um aviso e uma linha de auditoria por publicação, nem mais nem menos', async () => {
    const { avisos, notificador } = notificadorFalso();
    const auditoria = [];
    const p = criarPublicador({ notificador, registarAuditoria: async (bd, autor, r) => auditoria.push(r.accao) });
    const eventos = new EventosDaOperacao();
    eventos.registar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }));
    eventos.registar(new DadosAlterados(U, { entidade: 'turma', entidadeId: 't1', accao: 'exportar_pauta' }));
    await eventos.publicar(p, { cliente: 'c' });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toEqual({ cliente: 'c', tipo: 'notas', escolaId: 'e1', turmaId: 't1', trimestre: 1 });
    expect(auditoria).toEqual(['publicar', 'exportar_pauta']);
  });

  it('se o aviso falhar, a publicação não chega ao fim (a transacção volta atrás)', async () => {
    const auditoria = [];
    const p = criarPublicador({
      notificador: () => ({ notasPublicadas: async () => { throw new Error('sem ligação'); } }),
      registarAuditoria: async (bd, autor, r) => auditoria.push(r.accao),
    });
    const e = await p.publicar(new TrimestrePublicado(U, { turmaId: 't1', trimestre: 1 }), { cliente: 'c' }).catch((x) => x);
    expect(e.message).toBe('sem ligação');
    expect(auditoria).toEqual([]);
  });
});
