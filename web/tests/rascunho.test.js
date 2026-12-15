import { describe, it, expect, beforeEach } from 'vitest';
import {
  aplicarRascunho, apagarRascunho, chaveRascunho, guardarRascunho, lerColagem, lerRascunho, rascunhosDe,
} from '@/util/rascunhoNotas.js';

const linha = (matricula, ed) => ({ matricula, ed: [...ed], original: ed.join('|') });
const VAZIA = ['', '', '', '', '', '', ''];

describe('notas guardadas no aparelho', () => {
  beforeEach(() => localStorage.clear());

  it('guarda, lê, lista por utilizador e apaga', () => {
    const k = chaveRascunho('u1', 't1', 'd1', 1);
    guardarRascunho(k, { m1: { original: VAZIA.join('|'), ed: ['12', '', '', '', '', '', ''] } }, { turmaId: 't1', disciplina: 'Matemática' });
    guardarRascunho(chaveRascunho('u2', 't1', 'd1', 1), { m1: { original: '', ed: VAZIA } }, {});
    expect(lerRascunho(k).linhas.m1.ed[0]).toBe('12');
    expect(rascunhosDe('u1')).toHaveLength(1);
    expect(rascunhosDe('u1')[0]).toMatchObject({ alunos: 1, rotulo: { disciplina: 'Matemática' } });
    apagarRascunho(k);
    expect(lerRascunho(k)).toBeNull();
    expect(rascunhosDe('u1')).toHaveLength(0);
  });

  it('sem linhas alteradas, o rascunho é apagado', () => {
    const k = chaveRascunho('u1', 't1', 'd1', 1);
    guardarRascunho(k, { m1: { original: '', ed: VAZIA } }, {});
    guardarRascunho(k, {}, {});
    expect(lerRascunho(k)).toBeNull();
  });

  it('um rascunho com mais de 30 dias é ignorado', () => {
    const k = chaveRascunho('u1', 't1', 'd1', 1);
    localStorage.setItem(k, JSON.stringify({ guardadoEm: Date.now() - 31 * 864e5, linhas: { m1: {} } }));
    expect(lerRascunho(k)).toBeNull();
  });

  it('repõe só as linhas que não mudaram no servidor e ignora as já gravadas', () => {
    const linhas = [linha('m1', VAZIA), linha('m2', ['10', '', '', '', '', '', '']), linha('m3', ['12,5', '', '', '', '', '', ''])];
    const r = aplicarRascunho({
      linhas: {
        m1: { original: VAZIA.join('|'), ed: ['14', '', '', '', '', '13', '12'] },   // reposta
        m2: { original: VAZIA.join('|'), ed: ['9', '', '', '', '', '', ''] },          // mudou noutro aparelho
        m3: { original: VAZIA.join('|'), ed: ['12.5', '', '', '', '', '', ''] },       // já gravada (12,5 = 12.5)
        m9: { original: '', ed: VAZIA },                                               // aluno já não está na turma
      },
    }, linhas);
    expect(r).toEqual({ repostas: 1, ignoradas: 2 });
    expect(linhas[0].ed).toEqual(['14', '', '', '', '', '13', '12']);
    expect(linhas[1].ed[0]).toBe('10');
    expect(linhas[2].ed[0]).toBe('12,5');
  });
});

describe('colar notas', () => {
  it('uma coluna (uma nota por linha) e várias colunas separadas por tabulações', () => {
    expect(lerColagem('12\n14,5\r\n9\n')).toEqual([['12'], ['14,5'], ['9']]);
    expect(lerColagem('12\t13\n14\t15')).toEqual([['12', '13'], ['14', '15']]);
  });

  it('um só valor é colado normalmente pelo campo', () => {
    expect(lerColagem('12')).toBeNull();
    expect(lerColagem('12\n')).toBeNull();
    expect(lerColagem('')).toBeNull();
  });
});

describe('nome na grelha de notas', () => {
  it('mostra só o primeiro e o último nome', async () => {
    const { primeiroEUltimoNome } = await import('@/util/disciplinas.js');
    expect(primeiroEUltimoNome('Beatriz da Conceição Chilombo')).toBe('Beatriz Chilombo');
    expect(primeiroEUltimoNome('Pedro Nzau Lourenço Mussili')).toBe('Pedro Mussili');
    expect(primeiroEUltimoNome('Abílio Jamba')).toBe('Abílio Jamba');
    expect(primeiroEUltimoNome('  Ana  ')).toBe('Ana');
    expect(primeiroEUltimoNome('')).toBe('');
  });
});
