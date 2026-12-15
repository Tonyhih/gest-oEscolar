import { describe, expect, it } from 'vitest';
import { agruparAvisos, aulasDoDia, dividirPropinas, faltasPorMes, proximosDias, resumoTrimestres } from '@/util/portal.js';

describe('portal do encarregado', () => {
  it('média e negativas de cada trimestre publicado', () => {
    const d = [{ trimestres: [14, 9, null] }, { trimestres: [8, 12, null] }, { trimestres: [null, 10, null] }];
    expect(resumoTrimestres(d, [1, 2], 10)).toEqual([
      { trimestre: 1, media: 11, negativas: 1, disciplinas: 2 },
      { trimestre: 2, media: 10.3, negativas: 1, disciplinas: 3 },
    ]);
  });

  it('hoje e amanhã nos dias úteis; ao fim-de-semana, os próximos dias com aulas', () => {
    const aulas = [1, 2, 3, 4, 5].map((dia) => ({ dia, tempo: 1 }));
    expect(proximosDias(aulas, new Date(2027, 2, 10))).toEqual([{ dia: 3, rotulo: 'Hoje' }, { dia: 4, rotulo: 'Amanhã' }]); // quarta
    expect(proximosDias(aulas, new Date(2027, 2, 12))).toEqual([{ dia: 5, rotulo: 'Hoje' }, { dia: 1, rotulo: 'Segunda-feira' }]); // sexta
    expect(proximosDias(aulas, new Date(2027, 2, 13))).toEqual([{ dia: 1, rotulo: 'Segunda-feira' }, { dia: 2, rotulo: 'Terça-feira' }]); // sábado
    expect(proximosDias([], new Date(2027, 2, 10))).toEqual([]);
  });

  it('aulas do dia por ordem, com as horas', () => {
    const h = { tempos: [{ numero: 1, inicio: '07:00', fim: '07:45' }, { numero: 2, inicio: '07:50', fim: '08:35' }],
      aulas: [{ dia: 1, tempo: 2, disciplina: { sigla: 'LP' } }, { dia: 1, tempo: 1, disciplina: { sigla: 'MAT' } }, { dia: 2, tempo: 1 }] };
    expect(aulasDoDia(h, 1).map((a) => [a.disciplina.sigla, a.inicio])).toEqual([['MAT', '07:00'], ['LP', '07:50']]);
  });

  it('propinas: em atraso, a próxima e as futuras', () => {
    const p = dividirPropinas([
      { id: 'a', emAtraso: true, vencimento: '2027-01-10' },
      { id: 'c', emAtraso: false, vencimento: '2027-04-10' },
      { id: 'b', emAtraso: false, vencimento: '2027-03-10' },
    ]);
    expect([p.atraso.map((c) => c.id), p.proxima.id, p.futuras.map((c) => c.id)]).toEqual([['a'], 'b', ['c']]);
    expect(dividirPropinas([]).proxima).toBeNull();
  });

  it('faltas agrupadas por mês', () => {
    const g = faltasPorMes([{ data: '2027-03-12' }, { data: '2027-03-02' }, { data: '2027-02-20T00:00:00.000Z' }]);
    expect(g.map((x) => [x.titulo, x.faltas.length])).toEqual([['Março de 2027', 2], ['Fevereiro de 2027', 1]]);
  });

  it('junta as propinas em atraso de cada aluno num só aviso', () => {
    const avisos = [
      { id: 1, tipo: 'propina_atraso', alunoId: 'g', titulo: 'Em atraso: Propina de Fevereiro', lido: false },
      { id: 2, tipo: 'notas_publicadas', alunoId: 'g', titulo: 'Notas', lido: false },
      { id: 3, tipo: 'propina_atraso', alunoId: 'g', titulo: 'Em atraso: Propina de Março', lido: false },
      { id: 4, tipo: 'propina_atraso', alunoId: 'h', titulo: 'Em atraso: Propina de Março', lido: false },
      { id: 5, tipo: 'propina_atraso', alunoId: 'g', titulo: 'Em atraso: Propina de Janeiro', lido: true },
    ];
    const r = agruparAvisos(avisos);
    expect(r.map((a) => a.ids)).toEqual([[1, 3, 5], [2], [4]]);
    expect(r[0]).toMatchObject({ titulo: '3 propinas em atraso', lido: false,
      mensagem: 'Propina de Fevereiro, Propina de Março, Propina de Janeiro. Veja os valores e como pagar em «Propinas».' });
    expect(agruparAvisos(avisos.map((a) => ({ ...a, lido: true })))[0].lido).toBe(true);
  });
});
