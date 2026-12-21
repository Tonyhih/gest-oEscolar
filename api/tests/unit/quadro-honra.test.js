import { describe, it, expect } from 'vitest';
import { limiarDaEscala, ordenarQuadro, posicaoNaTurma } from '../../src/dominio/quadroHonra/index.js';
import { lerFotografia, MAX_FOTOGRAFIA } from '../../src/aplicacao/quadroHonra/index.js';

const l = (nome, media, escala = 20) => ({ nome, media, escala });

describe('Quadro de honra – limiar e ordem', () => {
  it('o limiar é 15 em 20 e 7,5 em 10', () => {
    expect(limiarDaEscala(20)).toBe(15);
    expect(limiarDaEscala(10)).toBe(7.5);
  });

  it('só entram as médias iguais ou superiores ao limiar (com duas casas)', () => {
    const r = ordenarQuadro([l('Ana', 15), l('Bento', 14.99), l('Carla', 14.996), l('Dário', '16.5')]);
    expect(r.map((x) => [x.nome, x.media])).toEqual([['Dário', 16.5], ['Ana', 15], ['Carla', 15]]);
  });

  it('da maior para a menor; empates na mesma posição (1, 1, 3) e por ordem do nome', () => {
    const r = ordenarQuadro([l('Zé', 17), l('Ana', 18), l('Bia', 17), l('Rui', 15.5)]);
    expect(r.map((x) => [x.posicao, x.nome])).toEqual([[1, 'Ana'], [2, 'Bia'], [2, 'Zé'], [4, 'Rui']]);
  });

  it('na escala 0 a 10 conta a proporção: 8 em 10 fica entre 17 e 15 em 20', () => {
    const r = ordenarQuadro([l('Ana', 15), l('Bia', 8, 10), l('Caio', 17), l('Dina', 7, 10)]);
    expect(r.map((x) => x.nome)).toEqual(['Caio', 'Bia', 'Ana']);
  });
});

describe('Quadro de honra especial – fotografias', () => {
  const url = (tipo, bytes) => `data:${tipo};base64,${Buffer.from(bytes).toString('base64')}`;
  const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const WEBP = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8 ')];

  it('aceita JPEG, PNG e WebP confirmados pelos primeiros bytes', () => {
    expect(lerFotografia(url('image/jpeg', JPEG)).tipo).toBe('image/jpeg');
    expect(lerFotografia(url('image/png', PNG)).tipo).toBe('image/png');
    expect(lerFotografia(url('image/webp', WEBP)).tipo).toBe('image/webp');
  });

  it('recusa outro tipo, um tipo que não condiz com os bytes, endereços e imagens grandes demais', () => {
    expect(() => lerFotografia(url('image/svg+xml', Buffer.from('<svg/>')))).toThrow();
    expect(() => lerFotografia(url('image/png', JPEG))).toThrow();
    expect(() => lerFotografia('https://exemplo.test/foto.jpg')).toThrow();
    expect(() => lerFotografia(url('image/jpeg', [...JPEG, ...new Array(MAX_FOTOGRAFIA).fill(0)]))).toThrow(/grande/);
  });
});

describe('Posição do aluno na turma (portal)', () => {
  const linhas = [['a', 12], ['b', '15.5'], ['c', 9], ['d', 12], ['e', 14]].map(([id, media]) => ({ id, media }));

  it('a posição entre todos os que têm as notas, com empates na mesma posição', () => {
    expect(posicaoNaTurma(linhas, 'b')).toEqual({ posicao: 1, total: 5, media: 15.5, mediaTurma: 12.5 });
    expect(posicaoNaTurma(linhas, 'a')).toMatchObject({ posicao: 3, total: 5 });
    expect(posicaoNaTurma(linhas, 'd')).toMatchObject({ posicao: 3, total: 5 });
    expect(posicaoNaTurma(linhas, 'c')).toMatchObject({ posicao: 5, media: 9 });
  });

  it('sem as notas todas, não há posição; com menos de 5 alunos, não vai a média da turma', () => {
    expect(posicaoNaTurma(linhas, 'x')).toBeNull();
    expect(posicaoNaTurma(linhas.slice(0, 4), 'a')).toEqual({ posicao: 2, total: 4, media: 12, mediaTurma: null });
    expect(posicaoNaTurma([], 'a')).toBeNull();
  });
});
