import { describe, it, expect } from 'vitest';
import { InicioDaEscola } from '../../src/aplicacao/inicio/Inicio.js';
import { Inicio } from '../../src/dominio/inicio/index.js';

// Fase 3: o início da escola com consultas falsas (sem base de dados). O teste de integração do início continua
// a provar a rota de fora.

const turma = (id, extra = {}) => ({
  id, designacao: id, turno: 'manha', sala: '1', estado: 'activo', totalAlunos: 30, capacidade: 35, directorTurmaNome: 'Rui',
  avaliacao: { apenasEstagio: false, avaliacaoQualitativa: false }, ...extra,
});

function inicioFalso({ ano = { id: 'a1', designacao: '2026/2027' }, blocos = [], facturas = null } = {}) {
  const consultas = {
    anoActivo: async () => ano,
    trimestres: async () => [
      { numero: 1, inicio: '2026-09-01', fim: '2026-12-15', aberto: false },
      { numero: 2, inicio: '2027-01-05', fim: '2027-04-10', aberto: true },
    ],
    professoresActivos: async () => 7,
    disciplinasPorAtribuir: async () => new Map([['t2', 2]]),
    publicados: async () => new Map([['t1', [1, 2]]]),
    resumoFinancas: async () => ({ recebido_mes: '1500.00', pagamentos_mes: 3, em_atraso: '200', alunos_em_divida: 2 }),
  };
  return new InicioDaEscola({
    repositorio: { consultas },
    turmas: { listar: async () => [turma('t1'), turma('t2', { directorTurmaNome: null, totalAlunos: 35 }), turma('t3', { estado: 'fechado' }),
      turma('t4', { avaliacao: { apenasEstagio: false, avaliacaoQualitativa: true } })] },
    pedidos: { acesso: async () => 4, documentos: async () => ({ pendentes: 1, prontos: 2 }) },
    facturas: async () => facturas,
    perfil: { blocos: () => blocos },
    camel: (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_(\w)/g, (_, l) => l.toUpperCase()), v])),
    hoje: () => '2027-02-10',
  });
}

describe('Início da escola', () => {
  it('trimestre em curso, totais das turmas activas e pendências (sem pedidos nem finanças para este perfil)', async () => {
    const r = await inicioFalso().executar({ escolaId: 'e1', perfil: 'coordenador' });
    expect(r.trimestre).toEqual({ numero: 2, inicio: '2027-01-05', fim: '2027-04-10', aberto: true });
    expect(r.totais).toEqual({ alunos: 95, turmas: 3, professores: 7 });
    expect(r.turmas.map((t) => [t.id, t.avaliacao, t.disciplinasPorAtribuir, t.publicados])).toEqual([
      ['t1', 'numerica', 0, [1, 2]], ['t2', 'numerica', 2, []], ['t4', 'descritiva', 0, []]]);
    expect(r.pendencias).toEqual({
      turmasSemDirector: 1, disciplinasPorAtribuir: 2, turmasCheias: 1, porPublicar: 1,
      pedidosAcesso: 0, pedidosDocumentos: { pendentes: 0, prontos: 0 },
    });
    expect(r.financas).toBe(null);
  });

  it('a secretaria vê os pedidos e o resumo das propinas; sem ano activo, a resposta vazia com as finanças', async () => {
    const blocos = ['resumoFinancas', 'pedidosAcesso', 'pedidosDocumentos'];
    const r = await inicioFalso({ blocos }).executar({ escolaId: 'e1' });
    expect([r.pendencias.pedidosAcesso, r.pendencias.pedidosDocumentos]).toEqual([4, { pendentes: 1, prontos: 2 }]);
    const financas = { mes: '2027-02', recebidoMes: 1500, pagamentosMes: 3, emAtraso: 200, alunosEmDivida: 2 };
    expect(r.financas).toEqual(financas);
    expect(await inicioFalso({ ano: null, blocos }).executar({ escolaId: 'e1' })).toEqual(Inicio.semAno(financas));
  });

  it('as facturas por resolver só aparecem a quem as resolve, e só quando as há', async () => {
    const facturas = { rejeitados: 1, atrasados: 0, paragens: 0 };
    expect((await inicioFalso({ blocos: ['facturasPorResolver'], facturas }).executar({ escolaId: 'e1' })).pendencias.facturas).toEqual(facturas);
    expect((await inicioFalso({ blocos: ['facturasPorResolver'] }).executar({ escolaId: 'e1' })).pendencias).not.toHaveProperty('facturas');
    expect((await inicioFalso({ facturas }).executar({ escolaId: 'e1' })).pendencias).not.toHaveProperty('facturas');
  });

  it('fora das datas: o último trimestre aberto, senão o último que já começou, senão nenhum', () => {
    const t = [{ numero: 1, inicio: '2026-09-01', fim: '2026-12-15', aberto: false }, { numero: 2, inicio: '2027-01-05', fim: '2027-04-10', aberto: false }];
    expect(Inicio.trimestreEmCurso(t, '2026-12-20').numero).toBe(1);
    expect(Inicio.trimestreEmCurso(t, '2026-08-01')).toBe(null);
  });
});
