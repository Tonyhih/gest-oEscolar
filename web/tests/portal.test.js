import { describe, expect, it } from 'vitest';
import {
  agruparAvisos, colunasMiniPauta, colunasProvas, contagemFaltasMes, linhasTrimestre, dividirPropinas, faltasPorMes, iniciaisNome, notasUltimoTrimestre, partesPropinas, resumoTrimestres, textoPosicao, valorMiniPauta,
} from '@/util/portal.js';

describe('portal do encarregado', () => {
  it('média e negativas de cada trimestre publicado', () => {
    const d = [{ trimestres: [14, 9, null] }, { trimestres: [8, 12, null] }, { trimestres: [null, 10, null] }];
    expect(resumoTrimestres(d, [1, 2], 10)).toEqual([
      { trimestre: 1, media: 11, negativas: 1, disciplinas: 2 },
      { trimestre: 2, media: 10.3, negativas: 1, disciplinas: 3 },
    ]);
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
    expect(textoAlvo(alvo).texto).toBe('Precisa de pelo menos 10,5 no 3.º trimestre.');
    expect(textoAlvo({ precisa: 0, quando: 'trimestres', faltam: 1, estado: 'garantida' }).texto).toBe('Já tem a positiva garantida.');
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

describe('dashboard do portal (gráficos e ranking)', () => {
  it('faltas por mês: do mais antigo para o mais recente, vermelhas à parte, só os últimos meses', () => {
    const lista = [
      { data: '2027-03-10', estado: 'injustificada', tipo: 'normal' },
      { data: '2027-03-02', estado: 'justificada', tipo: 'normal' },
      { data: '2027-02-20', estado: 'injustificada', tipo: 'disciplinar' },
      { data: '2026-10-01', estado: 'injustificada', tipo: 'normal' },
    ];
    expect(contagemFaltasMes(lista)).toEqual([
      { chave: '2026-10', rotulo: 'Out 26', justificadas: 0, injustificadas: 1, vermelhas: 0, total: 1 },
      { chave: '2027-02', rotulo: 'Fev 27', justificadas: 0, injustificadas: 0, vermelhas: 1, total: 1 },
      { chave: '2027-03', rotulo: 'Mar 27', justificadas: 1, injustificadas: 1, vermelhas: 0, total: 2 },
    ]);
    expect(contagemFaltasMes(lista, { meses: 1 }).map((m) => m.chave)).toEqual(['2027-03']);
    expect(contagemFaltasMes([])).toEqual([]);
  });

  it('notas por disciplina: o último trimestre publicado, da mais alta para a mais baixa, sem as que não têm nota', () => {
    const d = [
      { sigla: 'LP', nome: 'Língua Portuguesa', trimestres: [12, 9, null] },
      { sigla: 'MAT', nome: 'Matemática', trimestres: [8, 14.5, null] },
      { sigla: 'EF', nome: 'Educação Física', trimestres: [15, null, null] },
    ];
    expect(notasUltimoTrimestre(d, [1, 2])).toEqual({ trimestre: 2, linhas: [
      { sigla: 'MAT', nome: 'Matemática', nota: 14.5 }, { sigla: 'LP', nome: 'Língua Portuguesa', nota: 9 },
    ] });
    expect(notasUltimoTrimestre(d, [])).toBeNull();
  });

  it('propinas: pago, em atraso e por vencer (o que falta pagar menos o atrasado)', () => {
    const p = partesPropinas({ pago: 30000, emAtraso: 10000, pendente: 20000 });
    expect(p.total).toBe(50000);
    expect(p.partes.map((x) => [x.id, x.valor, x.parte])).toEqual([['pago', 30000, 0.6], ['atraso', 10000, 0.2], ['porVencer', 10000, 0.2]]);
    expect(partesPropinas({ pago: 0, emAtraso: 0, pendente: 0 }).total).toBe(0);
    expect(partesPropinas(null)).toBeNull();
  });

  it('posição e iniciais', () => {
    expect(textoPosicao({ posicao: 3, total: 28 })).toBe('3.º de 28');
    expect(textoPosicao(null)).toBe('—');
    expect(iniciaisNome('Graça Maria Lukeny')).toBe('GL');
  });
});

describe('mini pauta do trimestre no portal', () => {
  it('MAC, as duas provas e a MT de cada disciplina; nulos onde não há nota', () => {
    const d = [
      { sigla: 'LP', nome: 'Língua Portuguesa', trimestres: [12.5, null, null],
        avaliacoes: [{ ac: [12, 11, null, 13, null], mac: 12, npp: 13, npt: 12.5, mt: 12.5, soMac: false }, null, null] },
      { sigla: 'MAT', nome: 'Matemática', trimestres: [null, null, null], avaliacoes: [null, null, null] },
    ];
    expect(linhasTrimestre(d, 1)).toEqual([
      { sigla: 'LP', nome: 'Língua Portuguesa', ac: [12, 11, null, 13, null], mac: 12, npp: 13, npt: 12.5, mt: 12.5, soMac: false },
      { sigla: 'MAT', nome: 'Matemática', ac: [null, null, null, null, null], mac: null, npp: null, npt: null, mt: null, soMac: false },
    ]);
    expect(linhasTrimestre(d, 2)[0]).toMatchObject({ mac: null, mt: null });
  });

  it('sem o detalhe (respostas antigas), fica a MT', () => {
    expect(linhasTrimestre([{ sigla: 'LP', nome: 'LP', trimestres: [11, null, null] }], 1)[0]).toMatchObject({ mac: null, mt: 11 });
  });

  it('nomes das provas: PP e PT no geral, CP1 e CP2 no técnico', () => {
    expect(colunasProvas().map((p) => p.curto)).toEqual(['PP', 'PT']);
    expect(colunasProvas(['NPP', 'NPT'])[0].longo).toBe('Prova do professor');
    expect(colunasProvas(['CP1', 'CP2']).map((p) => p.curto)).toEqual(['CP1', 'CP2']);
  });

  it('colunas da mini pauta iguais às do professor: AV1–AV5 e as provas (nenhuma quando é só MAC)', () => {
    expect(colunasMiniPauta().map((c) => c.nome)).toEqual(['AV1', 'AV2', 'AV3', 'AV4', 'AV5', 'NPP', 'NPT']);
    expect(colunasMiniPauta(['CP1', 'CP2']).slice(5).map((c) => c.nome)).toEqual(['CP1', 'CP2']);
    expect(colunasMiniPauta(['NPP', 'NPT'], { soMac: true }).map((c) => c.nome)).toEqual(['AV1', 'AV2', 'AV3', 'AV4', 'AV5']);
  });

  it('valor de cada coluna numa linha', () => {
    const l = { ac: [12, null, 9, null, null], npp: 13, npt: null };
    expect(['ac1', 'ac2', 'ac3', 'npp', 'npt'].map((c) => valorMiniPauta(l, c))).toEqual([12, null, 9, 13, null]);
    expect(valorMiniPauta({}, 'ac1')).toBeNull();
  });
});
