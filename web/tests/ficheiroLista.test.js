import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { lerCsv, lerFicheiroLista, lerXlsx, organizar } from '@/util/ficheiroLista.js';
import { lerLista } from '@/util/importacao.js';

const ficheiro = (nome, conteudo) => ({ name: nome, size: conteudo.length, arrayBuffer: async () => conteudo.buffer ?? conteudo });

describe('ficheiro Excel (.xlsx)', () => {
  const bytes = new Uint8Array(readFileSync(path.join(__dirname, 'fixtures', 'lista-alunos.xlsx')));

  it('lê a folha, reconhece as colunas pelos títulos e converte as datas', async () => {
    const l = lerLista(await lerFicheiroLista(ficheiro('turma.xlsx', bytes)));
    expect(l).toHaveLength(10);
    expect(l.every((x) => x.erros.length === 0)).toBe(true);
    expect(l[0]).toMatchObject({ nome: 'Adelino Chipenda (teste)', dataNascimento: '2013-01-03', sexo: 'M',
      encarregadoNome: 'Maria Chipenda', encarregadoTelefone: '+244 923 000 100' });
    expect(l[1]).toMatchObject({ sexo: 'F', dataNascimento: '2013-02-05', encarregadoTelefone: '923000101' });
  });

  it('aceita texto em linha, sem estilos e sem referências de célula', () => {
    const folha = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
      + '<row><c t="inlineStr"><is><t>Ana Paulo</t></is></c><c t="inlineStr"><is><t>01/02/2013</t></is></c><c t="inlineStr"><is><t>F</t></is></c></row>'
      + '</sheetData></worksheet>';
    const zip = zipSync({ 'xl/worksheets/sheet1.xml': strToU8(folha) });
    expect(lerXlsx(zip)).toEqual([['Ana Paulo', '01/02/2013', 'F']]);
  });

  it('recusa um .xlsx que descomprimido passa de 50 MB (bomba zip), sem bloquear o separador', () => {
    // 60 MB de espaços comprimem-se em poucas dezenas de KB
    const enorme = new Uint8Array(60 * 1024 * 1024).fill(32);
    const zip = zipSync({ 'xl/worksheets/sheet1.xml': enorme }, { level: 9 });
    expect(zip.length).toBeLessThan(1024 * 1024);
    expect(() => lerXlsx(zip)).toThrow(/demasiado grande depois de aberto/);
  });

  it('recusa .xls antigo e ficheiros estragados com uma explicação', async () => {
    await expect(lerFicheiroLista(ficheiro('turma.xls', new Uint8Array([0xd0, 0xcf])))).rejects.toThrow(/Guardar como/);
    await expect(lerFicheiroLista(ficheiro('turma.xlsx', strToU8('não é zip')))).rejects.toThrow(/\.xlsx/);
  });
});

describe('ficheiro CSV', () => {
  it('lê ; com aspas e acentos do Excel em português (Windows-1252)', async () => {
    const csv = 'Nome;Data de nascimento;Sexo\r\n"Conceição, Ana";01/02/2013;F\r\n';
    const win = Uint8Array.from([...csv].map((c) => (c === 'ç' ? 0xe7 : c === 'ã' ? 0xe3 : c.charCodeAt(0))));
    const l = lerLista(await lerFicheiroLista(ficheiro('lista.csv', win)));
    expect(l.map((x) => [x.nome, x.sexo, x.erros.length])).toEqual([['Conceição, Ana', 'F', 0]]);
  });

  it('separador vírgula e colunas por outra ordem', () => {
    const t = organizar(lerCsv('Sexo,Nome,Nascimento\nM,Rui Lopes,05/05/2013\n'));
    expect(lerLista(t).map((x) => [x.nome, x.sexo, x.dataNascimento])).toEqual([['Rui Lopes', 'M', '2013-05-05']]);
  });

  it('sem títulos: tira as colunas vazias e mantém a ordem', () => {
    const t = organizar([['', 'Ana Paulo', '01/02/2013', 'F'], ['', 'Rui Lopes', '05/05/2013', 'M']]);
    expect(lerLista(t).every((x) => x.erros.length === 0)).toBe(true);
  });

  it('uma linha sem nome mostra o erro em vez de desalinhar os campos', () => {
    const l = lerLista(organizar([['Nome', 'Data de nascimento', 'Sexo'], ['', '01/02/2013', 'F']]));
    expect(l[0].erros).toContain('nome em falta');
    expect(l[0].dataNascimento).toBe('2013-02-01');
  });
});
