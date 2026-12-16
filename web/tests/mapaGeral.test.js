import { describe, expect, it } from 'vitest';
import { SITUACAO, nomeClassificacao, passo, resumo, situacao, tituloMapa } from '../src/util/mapaGeral.js';

describe('mapa geral', () => {
  it('classifica a nota em positiva, negativa ou incompleta', () => {
    expect(situacao(12, 10)).toBe('positiva');
    expect(situacao('9.5', 10)).toBe('negativa');
    expect(situacao(10, 10)).toBe('positiva');
    expect(situacao(null, 10)).toBe('incompleta');
  });

  it('resume a turma sem contar as notas em falta na média', () => {
    expect(resumo([12, 8, null, '14'], 10)).toEqual({ positiva: 2, negativa: 1, incompleta: 1, total: 4, media: 34 / 3 });
    expect(resumo([], 10).media).toBeNull();
  });

  it('sabe em que passo está pelo endereço', () => {
    expect(passo({})).toBe('turma');
    expect(passo({ turma: 't' })).toBe('escolha');
    expect(passo({ turma: 't', vista: 'trimestral' })).toBe('trimestre');
    expect(passo({ turma: 't', vista: 'trimestral', trimestre: '2' })).toBe('mapa');
    expect(passo({ turma: 't', vista: 'trimestral', trimestre: '7' })).toBe('trimestre');
    expect(passo({ turma: 't', vista: 'final' })).toBe('mapa');
    expect(passo({ turma: 't', vista: 'unica' })).toBe('unica');
    expect(passo({ vista: 'unica' })).toBe('turma');
  });

  it('dá o título do mapa aberto', () => {
    const t = { designacao: '7.ª A – Manhã' };
    expect(tituloMapa(t, 'final')).toBe('7.ª A – Manhã · Mini-pauta final');
    expect(tituloMapa(t, 'trimestral', 3)).toBe('7.ª A – Manhã · 3.º trimestre');
  });
});

describe('arredondamento da CF', () => {
  it('arredonda à unidade com as metades para cima, sem o erro da vírgula flutuante', async () => {
    const { arredondar } = await import('../src/util/avaliacao.js');
    expect(arredondar(11.93)).toBe(12);
    expect(arredondar(10.2)).toBe(10);
    expect(arredondar(9.5)).toBe(10);
    // CAP 12,5 e PF 7: 12,5 × 0,4 + 7 × 0,6 = 9,2; CAP (8,7 + 10,1 + 9,7) / 3 = 9,4999… em JavaScript
    expect(arredondar((8.7 + 10.1 + 9.7) / 3)).toBe(10);
    expect(arredondar(null)).toBeNull();
  });
});

describe('designações do mapa geral', () => {
  it('a situação diz-se Apto ou N/Apto', () => {
    expect(SITUACAO.positiva.texto).toBe('Apto');
    expect(SITUACAO.negativa.texto).toBe('N/Apto');
  });
  it('a classificação das classes normais do geral chama-se CF; MF e CAP mantêm-se', () => {
    expect(nomeClassificacao('MFD')).toBe('CF');
    expect(nomeClassificacao(undefined)).toBe('CF');
    expect(nomeClassificacao('MF')).toBe('MF');
    expect(nomeClassificacao('CAP')).toBe('CAP');
  });
});
