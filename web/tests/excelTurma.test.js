import { describe, it, expect } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { colunasDoTrimestre, linhasComTexto, corpoGravacao, disciplinaDaFolha, mudouLinha, notasInvalidas } from '../src/util/excelTurma.js';
import { modeloTurmaInteira, lerLinhasMiniPauta, aplicarMiniPauta, nomeModeloTurma } from '../src/util/miniPautaExcel.js';
import { lerXlsxFolhas } from '../src/util/ficheiroLista.js';

const grelha = [
  { matricula: 'm1', aluno: { nome: 'Ana Silva', numeroProcesso: 'P1' }, ac: [10, null, null, null, null], npp: 12, npt: null },
  { matricula: 'm2', aluno: { nome: 'Bruno Lima', numeroProcesso: 'P2' }, ac: [null, null, null, null, null], npp: null, npt: null },
];
const disciplinas = [{ id: 'd1', sigla: 'MAT', nome: 'Matemática' }, { id: 'd2', sigla: 'LP', nome: 'Língua Portuguesa' }];

describe('Excel da turma inteira', () => {
  it('colunas: provas do geral, CP1/CP2 no técnico, só AV no 3.º trimestre da classe de exame', () => {
    expect(colunasDoTrimestre({}, 1).colunas.map((c) => c.nome)).toEqual(['AV1', 'AV2', 'AV3', 'AV4', 'AV5', 'NPP', 'NPT']);
    expect(colunasDoTrimestre({ tecnico: true, classeDeExame: true }, 3).colunas.map((c) => c.nome).slice(5)).toEqual(['CP1', 'CP2']);
    const exame = colunasDoTrimestre({ classeDeExame: true }, 3);
    expect(exame.semProvas).toBe(true);
    expect(exame.colunas).toHaveLength(5);
  });

  it('o livro tem uma folha por disciplina e lê-se de volta para a grelha certa', () => {
    const { colunas } = colunasDoTrimestre({}, 1);
    const linhas = linhasComTexto(grelha, colunas);
    const dados = (d) => ({ sigla: d.sigla, disciplina: d.nome, turma: '7.ª A', trimestre: 1, escola: 'Escola', anoLectivo: '2026/2027',
      colunas, linhas, escala: 20, minima: 10, pesos: [20, 20, 20, 20, 20], soMac: false, tecnico: false });
    const xlsx = modeloTurmaInteira(disciplinas.map(dados));
    const nomes = strFromU8(unzipSync(xlsx)['xl/workbook.xml']).match(/sheet name="[^"]+"/g);
    expect(nomes).toEqual(['sheet name="MAT"', 'sheet name="LP"']);
    const folhas = lerXlsxFolhas(xlsx);
    expect(folhas.map((f) => f.nome)).toEqual(['MAT', 'LP']);
    const lido = lerLinhasMiniPauta(folhas[1].linhas);
    expect(disciplinaDaFolha(folhas[1].nome, lido.meta, disciplinas).id).toBe('d2');
    expect(lido.alunos.map((a) => a.nome)).toEqual(['Ana Silva', 'Bruno Lima']);
    expect(nomeModeloTurma('7.ª A – Manhã', 1)).toBe('mini-pautas-7A-1T.xlsx');
  });

  it('só as linhas que mudaram vão para a gravação, com vírgula decimal', () => {
    const { colunas, semProvas } = colunasDoTrimestre({}, 1);
    const linhas = linhasComTexto(grelha, colunas);
    const r = aplicarMiniPauta({ alunos: [{ nome: 'Bruno Lima', numero: 2, notas: { ac1: '12,5', npt: '14' } }] }, linhas, colunas, () => true);
    expect(r.notas).toBe(2);
    expect(mudouLinha(linhas[0], colunas)).toBe(false);
    expect(corpoGravacao(linhas, colunas, semProvas)).toEqual([{ matricula: 'm2', ac: [12.5, null, null, null, null], npp: null, npt: 14 }]);
    expect(notasInvalidas(linhas, colunas, 20)).toBe(false);
    linhas[1].ed[0] = '25';
    expect(notasInvalidas(linhas, colunas, 20)).toBe(true);
  });

  it('uma folha de outra disciplina ou sem disciplina conhecida fica de fora', () => {
    expect(disciplinaDaFolha('Folha1', { disciplina: 'Química' }, disciplinas)).toBeNull();
    expect(disciplinaDaFolha('mat', {}, disciplinas).id).toBe('d1');
  });
});
