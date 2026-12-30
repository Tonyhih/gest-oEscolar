// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { lerXlsx } from '@/util/ficheiroLista.js';
import {
  aplicarMiniPauta, campoDoTitulo, conferirMiniPauta, letra, lerFicheiroMiniPauta, lerLinhasMiniPauta, modeloMiniPauta, nomeModelo,
} from '@/util/miniPautaExcel.js';

const COLUNAS_GERAL = [1, 2, 3, 4, 5].map((k) => ({ nome: `AV${k}`, campo: `ac${k}` }))
  .concat([{ nome: 'NPP', campo: 'npp' }, { nome: 'NPT', campo: 'npt' }]);
const grelha = () => [
  { aluno: { numeroProcesso: 'LDA-101-0001', nome: 'Ana Fictícia Lopes' }, ed: ['12', '', '', '', '', '', ''] },
  { aluno: { numeroProcesso: 'LDA-101-0002', nome: 'Bruno Fictício Mendes' }, ed: ['', '', '', '', '', '', ''] },
  { aluno: { numeroProcesso: 'LDA-101-0003', nome: 'Celeste Fictícia Tchipa' }, ed: ['8', '9', '10', '11', '12', '10', '9,5'] },
];
const modelo = (extra = {}) => modeloMiniPauta({
  escola: 'Complexo Escolar Fictício', turma: '7.ª A – Manhã', disciplina: 'Matemática', trimestre: 1, anoLectivo: '2026/2027',
  professor: 'Professora Fictícia', colunas: COLUNAS_GERAL, linhas: grelha(), escala: 20, minima: 10, pesos: [20, 20, 20, 20, 20],
  soMac: false, tecnico: false, ...extra,
});
const ficheiro = (bytes, name = 'mini-pauta.xlsx') => ({ name, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });

describe('Modelo da mini-pauta em Excel', () => {
  it('é um .xlsx com o cabeçalho, os alunos, as notas da grelha e as fórmulas de MAC e MT', () => {
    const bytes = modelo();
    const partes = unzipSync(bytes);
    expect(Object.keys(partes)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/styles.xml']));
    const folha = strFromU8(partes['xl/worksheets/sheet1.xml']).replace(/&quot;/g, '"');
    expect(folha).toContain('AVERAGE(C12:G12)');
    expect(folha).toContain('(H12+I12+J12)/3');
    expect(folha).toContain('<formula2>20</formula2>');
    const linhas = lerXlsx(bytes);
    expect(linhas[0][0]).toBe('REPÚBLICA DE ANGOLA');
    const t = linhas.findIndex((l) => l[0] === 'N.º');
    expect(linhas[t]).toEqual(['N.º', 'Nome do aluno', 'AV1', 'AV2', 'AV3', 'AV4', 'AV5', 'MAC', 'NPP', 'NPT', 'MT']);
    expect(strFromU8(partes['xl/worksheets/sheet1.xml'])).not.toContain('LDA-101-0001'); // sem o n.º de processo
    expect(linhas[t + 1].slice(0, 3)).toEqual(['1', 'Ana Fictícia Lopes', '12']);
    // MAC e MT já calculados no ficheiro (para quem o abre sem recalcular)
    expect(linhas[t + 3].slice(7)).toEqual(['10', '10', '9.5', '9.833333']);
  });

  it('usa a média ponderada quando os pesos das AC são diferentes, e MT = MAC no 3.º trimestre da classe de exame', () => {
    const folha = strFromU8(unzipSync(modelo({ pesos: [10, 10, 20, 30, 30], soMac: true, colunas: COLUNAS_GERAL.slice(0, 5) }))['xl/worksheets/sheet1.xml'])
      .replace(/&quot;/g, '"');
    expect(folha).toContain('SUMPRODUCT(C12:G12,{10,10,20,30,30})');
    expect(folha).toContain('IF(H12="","",H12)');
  });

  // Classificação final no 3.º trimestre: a fórmula e o valor já calculado
  const folhaDe = (bytes) => strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']).replace(/&quot;/g, '"').replace(/&lt;/g, '<');
  const cheia = (mais) => ({ aluno: { nome: 'Ana Fictícia Lopes' }, ed: ['15', '', '', '', '', '15', '15'], mts: [12, 14, 15], ...mais });
  const tabela = (bytes) => { const ls = lerXlsx(bytes); return ls.slice(ls.findIndex((l) => l[0] === 'N.º')); };

  it('no 3.º trimestre traz a CF, com as MT dos outros dois trimestres', () => {
    const bytes = modelo({ trimestre: 3, linhas: [cheia(), cheia({ mts: [12, null, 15] }), cheia({ mts: [28 / 3, 28 / 3, null], ed: ['9,5', '', '', '', '', '10', '10'] })] });
    const [titulos, a, b, c] = tabela(bytes);
    expect(titulos.slice(7)).toEqual(['MAC', 'NPP', 'NPT', 'MT', 'MT I', 'MT II', 'CF']);
    expect(a.slice(10)).toEqual(['15', '12', '14', '14']); // 41 / 3 = 13,67
    expect(b[13] ?? '').toBe(''); // sem o 2.º trimestre não há CF
    expect(c[13]).toBe('10'); // (9,33 + 9,33 + 9,83) / 3 = 9,5 → 10
    expect(folhaDe(bytes)).toContain('IF(COUNT(L12,M12,K12)<3,"",ROUND(ROUND((L12+M12+K12)/3,9),0))');
    expect(folhaDe(bytes)).toContain('CF = (MT I + MT II + MT) / 3, arredondada à unidade.');
  });

  it('no 1.º e no 2.º trimestre não há CF', () => {
    expect(tabela(modelo({ trimestre: 2, linhas: [cheia()] }))[0].slice(-1)).toEqual(['MT']);
  });

  it('no técnico chama-se MF; na classe de exame é CAP × 0,4 + PF × 0,6', () => {
    expect(tabela(modelo({ trimestre: 3, tecnico: true, linhas: [cheia()] }))[0].slice(-1)).toEqual(['MF']);
    const colunas = [...COLUNAS_GERAL.slice(0, 5), { nome: 'PF', campo: 'exame' }];
    const exame = modelo({ trimestre: 3, soMac: true, classeDeExame: true, colunas, linhas: [cheia({ ed: ['12', '', '', '', '', '15'], mts: [12, 12, 12] })] });
    const [titulos, a] = tabela(exame);
    expect(titulos.slice(7)).toEqual(['MAC', 'MT', 'MT I', 'MT II', 'CAP', 'PF', 'CF']);
    expect(a.slice(8)).toEqual(['12', '12', '12', '12', '15', '14']); // 12 × 0,4 + 15 × 0,6 = 13,8
    // Sem a coluna da PF para lançar (Excel da turma inteira), a gravada vai só para consulta
    const turma = tabela(modelo({ trimestre: 3, soMac: true, classeDeExame: true, colunas: COLUNAS_GERAL.slice(0, 5),
      linhas: [cheia({ ed: ['12', '', '', '', ''], mts: [12, 12, 12], exame: 15 })] }));
    expect(turma[0].slice(-2)).toEqual(['PF gravada', 'CF']);
    expect(turma[1].slice(-2)).toEqual(['15', '14']);
  });

  it('com voto do conselho, a CF é a nota votada', () => {
    const bytes = modelo({ trimestre: 3, linhas: [cheia({ ed: ['8', '', '', '', '', '8', '8'], mts: [8, 8, 8], votos: 2, notaFinal: 10 })] });
    expect(tabela(bytes)[1][13]).toBe('10');
    expect(folhaDe(bytes)).toContain('a CF é a nota votada');
  });

  it('ao carregar, só entram as notas: MT I, MT II, CAP, PF gravada e CF ficam de fora', async () => {
    expect(['MT I', 'MT II', 'CAP', 'PF gravada', 'CF', 'MF'].map(campoDoTitulo)).toEqual([null, null, null, null, null, null]);
    const dados = await lerFicheiroMiniPauta(ficheiro(modelo({ trimestre: 3, linhas: [cheia()] })));
    expect(dados.alunos).toEqual([expect.objectContaining({ nome: 'Ana Fictícia Lopes', notas: { ac1: '15', npp: '15', npt: '15' } })]);
  });

  it('nomes de ficheiro e colunas', () => {
    expect(nomeModelo('MAT', '7.ª A – Manhã', 2)).toBe('mini-pauta-MAT-7A-2T.xlsx');
    expect([letra(0), letra(25), letra(26), letra(27)]).toEqual(['A', 'Z', 'AA', 'AB']);
    expect(['AV1', 'ac5', 'NPP', 'CP2', 'PF', 'Exame', 'N.º de processo', 'Nome do aluno', 'N.º', 'MAC', 'MT'].map(campoDoTitulo))
      .toEqual(['ac1', 'ac5', 'npp', 'npt', 'exame', 'exame', 'processo', 'nome', 'numero', null, null]);
  });
});

describe('Carregar a mini-pauta preenchida', () => {
  it('lê o modelo de volta: cabeçalho e notas por aluno', async () => {
    const dados = await lerFicheiroMiniPauta(ficheiro(modelo()));
    expect(dados.meta).toEqual({ disciplina: 'Matemática', turma: '7.ª A – Manhã', trimestre: 1 });
    expect(dados.alunos).toHaveLength(3);
    expect(dados.alunos[2]).toEqual({ numero: 3, processo: '', nome: 'Celeste Fictícia Tchipa',
      notas: { ac1: '8', ac2: '9', ac3: '10', ac4: '11', ac5: '12', npp: '10', npt: '9,5' } });
  });

  it('põe as notas na linha de cada aluno pelo nome (ou pelo n.º de processo de um ficheiro antigo) e só nas colunas editáveis', () => {
    const linhas = grelha();
    const dados = lerLinhasMiniPauta([
      ['Disciplina:', '', 'Matemática'],
      ['N.º', 'N.º de processo', 'Nome do aluno', 'AV1', 'AV2', 'MAC', 'NPP', 'PF'],
      ['1', 'lda 101 0002', 'Outro nome', '14.25', '', '', '13', '12'],
      ['2', '', 'ana ficticia  lopes', '15', '-', '', 'abc', ''],
      ['3', 'LDA-999', 'Aluno de Outra Turma', '10'],
    ]);
    const r = aplicarMiniPauta(dados, linhas, COLUNAS_GERAL, (k) => k !== 5);
    expect(linhas[1].ed.slice(0, 2)).toEqual(['14,25', '']);
    expect(linhas[1].ed[5]).toBe(''); // NPP fechada: ficou de fora
    expect(linhas[0].ed[0]).toBe('15');
    expect(r).toMatchObject({ notas: 2, alunos: 2, naoEncontrados: ['Aluno de Outra Turma'], bloqueadas: 2, semColuna: ['exame'] });
    // Um valor que não é número entra na grelha (a vermelho), para corrigir
    const r2 = aplicarMiniPauta(dados, linhas, COLUNAS_GERAL, () => true);
    expect(linhas[0].ed[5]).toBe('abc');
    expect(r2.notas).toBe(2);
  });

  it('lê também CSV com ponto e vírgula', async () => {
    const csv = strToU8('\uFEFFN.º de processo;Nome do aluno;AV1;NPT\r\nLDA-101-0002;Bruno;11,5;9\r\n');
    const dados = await lerFicheiroMiniPauta(ficheiro(csv, 'notas.csv'));
    expect(dados.alunos[0]).toEqual({ numero: null, processo: 'LDA-101-0002', nome: 'Bruno', notas: { ac1: '11,5', npt: '9' } });
  });

  it('dois alunos com o mesmo nome: o n.º da linha diz qual é; sem n.º, nenhum recebe a nota', () => {
    const linhas = [
      { aluno: { nome: 'Ana Fictícia' }, ed: ['', '', '', '', '', '', ''] },
      { aluno: { nome: 'Bruno Fictício' }, ed: ['', '', '', '', '', '', ''] },
      { aluno: { nome: 'Ana Fictícia' }, ed: ['', '', '', '', '', '', ''] },
    ];
    const dados = lerLinhasMiniPauta([
      ['N.º', 'Nome do aluno', 'AV1'],
      ['3', 'Ana Fictícia', '17'],
      ['2', 'bruno ficticio', '11'],
      ['1', 'Ana Fictícia', '9'],
    ]);
    const r = aplicarMiniPauta(dados, linhas, COLUNAS_GERAL, () => true);
    expect(linhas.map((l) => l.ed[0])).toEqual(['9', '11', '17']);
    expect(r).toMatchObject({ notas: 3, alunos: 3, naoEncontrados: [] });
    const semNumero = lerLinhasMiniPauta([['Nome do aluno', 'AV1'], ['Ana Fictícia', '5']]);
    expect(aplicarMiniPauta(semNumero, linhas, COLUNAS_GERAL, () => true).naoEncontrados).toEqual(['Ana Fictícia']);
  });

  it('recusa um ficheiro de outra disciplina, turma ou trimestre, e um ficheiro sem a tabela', async () => {
    const atual = { disciplina: 'Matemática', turma: '7.ª A – Manhã', trimestre: 1 };
    expect(conferirMiniPauta({ disciplina: 'matematica', turma: '7.ª A – Manhã', trimestre: 1 }, atual)).toBe('');
    expect(conferirMiniPauta({ disciplina: 'Física' }, atual)).toContain('«Física»');
    expect(conferirMiniPauta({ turma: '7.ª B – Tarde' }, atual)).toContain('turma');
    expect(conferirMiniPauta({ trimestre: 2 }, atual)).toContain('2.º trimestre');
    expect(conferirMiniPauta({}, atual)).toBe('');
    const outro = zipSync({ 'xl/workbook.xml': strToU8('<workbook/>') });
    await expect(lerFicheiroMiniPauta(ficheiro(outro))).rejects.toThrow();
    expect(() => lerLinhasMiniPauta([['Lista'], ['a', 'b']])).toThrow(/tabela da mini-pauta/);
    await expect(lerFicheiroMiniPauta(ficheiro(new Uint8Array(3), 'velho.xls'))).rejects.toThrow(/Guardar como/);
  });
});
