import { describe, it, expect } from 'vitest';
import { lerData, lerLista } from '@/util/importacao.js';

describe('lerData', () => {
  it('aceita dd/mm/aaaa, d-m-aaaa e aaaa-mm-dd', () => {
    expect(lerData('15/06/2012')).toBe('2012-06-15');
    expect(lerData('5-6-2012')).toBe('2012-06-05');
    expect(lerData('2012-06-15')).toBe('2012-06-15');
  });
  it('recusa datas impossíveis', () => {
    expect(lerData('31/02/2012')).toBeNull();
    expect(lerData('ontem')).toBeNull();
    expect(lerData('01/01/2099')).toBeNull(); // no futuro
  });
  it('aceita o ano com dois dígitos e o número de série das datas do Excel', () => {
    const hoje = new Date('2026-12-17T12:00:00Z');
    expect(lerData('01/02/13', hoje)).toBe('2013-02-01');
    expect(lerData('01/02/98', hoje)).toBe('1998-02-01');
    expect(lerData('41306', hoje)).toBe('2013-02-01');
    expect(lerData('15.06.2012', hoje)).toBe('2012-06-15');
  });
});

describe('lerLista', () => {
  it('lê ponto e vírgula, tabulações (Excel) e vírgulas, e ignora o cabeçalho', () => {
    const l = lerLista('Nome;Nascimento;Sexo\nAna Paulo; 01/02/2013; F\nBruno Kiala\t02/03/2013\tMasculino\nCarla Ngola, 2013-04-05, f');
    expect(l.map((x) => [x.nome, x.dataNascimento, x.sexo, x.erros.length])).toEqual([
      ['Ana Paulo', '2013-02-01', 'F', 0],
      ['Bruno Kiala', '2013-03-02', 'M', 0],
      ['Carla Ngola', '2013-04-05', 'F', 0],
    ]);
  });
  it('indica os erros de cada linha', () => {
    const [l] = lerLista('Zé; 31/02/2013; X; Mãe');
    expect(l.erros).toEqual(['nome em falta', 'data de nascimento inválida: «31/02/2013» (use dd/mm/aaaa)', 'sexo inválido: «X» (use M ou F)',
      'encarregado: falta um telefone válido (9 dígitos)']);
  });
  it('aceita a coluna do número de ordem do Excel, «Fem»/«Masc» e o cabeçalho com N.º', () => {
    const l = lerLista('N.º\tNome\tNascimento\tSexo\n1\tAna Paulo\t01/02/2013\tFem.\n2\tBruno Kiala\t2/3/13\tMasc');
    expect(l.map((x) => [x.nome, x.dataNascimento, x.sexo, x.erros.length])).toEqual([
      ['Ana Paulo', '2013-02-01', 'F', 0],
      ['Bruno Kiala', '2013-03-02', 'M', 0],
    ]);
  });
  it('diz o que está mal em cada campo', () => {
    const [a, b] = lerLista('Ana Paulo; 2013; Feminino\nBruno Kiala; 02/03/2013; M; Rosa Kiala');
    expect(a.erros).toEqual(['data de nascimento inválida: «2013» (use dd/mm/aaaa)']);
    expect(b.erros).toEqual(['encarregado: falta um telefone válido (9 dígitos)']);
  });
});
