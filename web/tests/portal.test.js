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

describe('portal do aluno', () => {
  it('«Quanto preciso?» trata o aluno por tu e o encarregado pelo nome do educando', async () => {
    const { textoAlvo } = await import('@/util/portal.js');
    const alvo = { precisa: 10.5, quando: 'trimestres', faltam: 1, estado: 'esforco' };
    expect(textoAlvo(alvo, { aluno: true })).toMatchObject({ etiqueta: 'em perigo', emPerigo: true,
      texto: 'Precisas de pelo menos 10,5 no 3.º trimestre.' });
    expect(textoAlvo(alvo, { nome: 'Hélder' }).texto).toBe('Hélder precisa de pelo menos 10,5 no 3.º trimestre.');
    expect(textoAlvo({ precisa: 6, quando: 'trimestres', faltam: 2, estado: 'folga' }, { aluno: true }).texto)
      .toBe('Precisas de pelo menos 6 de média nos 2 trimestres que faltam.');
    expect(textoAlvo({ precisa: 0, quando: 'trimestres', faltam: 1, estado: 'garantida' }, { aluno: true }).texto).toBe('Já tens a positiva garantida.');
    expect(textoAlvo({ precisa: 12.4, quando: 'exame', faltam: 0, estado: 'esforco' }, { aluno: true }).texto)
      .toBe('Precisas de pelo menos 12,4 na prova de exame.');
    expect(textoAlvo({ precisa: 23, quando: 'trimestres', faltam: 1, estado: 'impossivel' }, { aluno: true }).emPerigo).toBe(true);
    expect(textoAlvo(null)).toBeNull();
  });

  it('ordena as disciplinas pelo perigo', async () => {
    const { disciplinasPorPerigo } = await import('@/util/portal.js');
    const d = [
      { nome: 'A', alvo: { estado: 'folga', precisa: 6 } }, { nome: 'B', alvo: { estado: 'esforco', precisa: 10.5 } },
      { nome: 'C', alvo: null }, { nome: 'D', alvo: { estado: 'esforco', precisa: 12.5 } }, { nome: 'E', alvo: { estado: 'garantida', precisa: 0 } },
    ];
    expect(disciplinasPorPerigo(d).map((x) => x.nome)).toEqual(['D', 'B', 'A', 'E']);
  });

  it('evolução entre os dois últimos trimestres publicados', async () => {
    const { evolucaoDisciplinas } = await import('@/util/portal.js');
    const d = [{ sigla: 'MAT', nome: 'Matemática', trimestres: [9, 11, null] }, { sigla: 'LP', nome: 'LP', trimestres: [12, 10.5, null] },
      { sigla: 'FIS', nome: 'Física', trimestres: [9, 9, null] }];
    expect(evolucaoDisciplinas(d, [1])).toBeNull();
    const e = evolucaoDisciplinas(d, [1, 2]);
    expect(e.de).toBe(1);
    expect(e.linhas.map((l) => [l.sigla, l.diferenca, l.sentido])).toEqual([['MAT', 2, 'sobe'], ['LP', -1.5, 'desce'], ['FIS', 0, 'igual']]);
  });

  it('pontos do gráfico: os trimestres ficam sempre no mesmo sítio e a escala começa no zero', async () => {
    const { pontosEvolucao } = await import('@/util/portal.js');
    const g = pontosEvolucao([{ trimestre: 1, media: 10 }, { trimestre: 2, media: 20 }], { largura: 248, altura: 120, margem: 24, maximo: 20 });
    expect(g.pontos.map((p) => [p.x, p.y])).toEqual([[24, 60], [124, 24]]);
    expect(g.eixo.map((p) => p.x)).toEqual([24, 124, 224]);
    expect(g.y(0)).toBe(96);
  });

  it('aviso de faltas e quanto falta para a prova', async () => {
    const { textoAlertaFaltas, quandoE } = await import('@/util/portal.js');
    const a = { sigla: 'MAT', nome: 'Matemática', injustificadas: 2, limite: 3, faltam: 1 };
    expect(textoAlertaFaltas(a, { aluno: true })).toBe('Estás a 1 falta do limite em Matemática (2 de 3 injustificadas neste trimestre).');
    expect(textoAlertaFaltas({ ...a, injustificadas: 3, faltam: 0 }, { nome: 'Graça' })).toMatch(/^Graça chegou ao limite/);
    const hoje = new Date(2026, 11, 16);
    expect(quandoE('2026-12-16', hoje)).toBe('hoje');
    expect(quandoE('2026-12-17', hoje)).toBe('amanhã');
    expect(quandoE('2027-01-05', hoje)).toBe('daqui a 20 dias');
  });
});
