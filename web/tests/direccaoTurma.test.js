import { describe, it, expect } from 'vitest';
import { emFaltaTexto, estadoLancamento, percentagem, resumoCurto, tendencia } from '../src/util/direccaoTurma.js';

const base = {
  trimestre: 1, estado: 'aberto',
  lancamento: { alunos: 5, emFalta: 0, disciplinas: [] },
  faltas: { porJustificar: 0, justificadas: 0, disciplinares: 0, limite: 3 },
  emRisco: [],
};

describe('Painel do director de turma', () => {
  it('estado do trimestre', () => {
    expect(estadoLancamento(base)).toEqual({ texto: '1.º trimestre: tudo lançado, pronto a publicar', nivel: 'ok' });
    expect(estadoLancamento({ ...base, estado: 'publicado' }).texto).toBe('1.º trimestre publicado');
    expect(estadoLancamento({ ...base, lancamento: { ...base.lancamento, emFalta: 1 } }).texto).toBe('1.º trimestre: 1 nota por lançar');
    expect(estadoLancamento({ ...base, lancamento: { ...base.lancamento, emFalta: 4 } })).toMatchObject({ texto: '1.º trimestre: 4 notas por lançar', nivel: 'aviso' });
    expect(estadoLancamento({ ...base, lancamento: null }).nivel).toBe('neutro');
  });

  it('o que falta lançar, por disciplina e professor', () => {
    const l = { disciplinas: [
      { sigla: 'MAT', professor: 'Adão Ngola (fictício)', emFalta: 1 },
      { sigla: 'LP', professor: 'Lurdes Cambuta', emFalta: 0 },
      { sigla: 'GEO', professor: null, emFalta: 5 },
    ] };
    expect(emFaltaTexto(l)).toBe('MAT (Adão) 1 · GEO (sem professor) 5');
  });

  it('resumo curto do cartão', () => {
    expect(resumoCurto(base).map((x) => x.texto)).toEqual(['1.º trimestre: tudo lançado, pronto a publicar', 'Sem faltas por justificar nem alunos em risco']);
    const r = resumoCurto({ ...base, faltas: { ...base.faltas, porJustificar: 2 }, emRisco: [{}] });
    expect(r.map((x) => x.texto)).toEqual(['1.º trimestre: tudo lançado, pronto a publicar', '2 faltas por justificar', '1 aluno em risco']);
    expect(r.at(-1).nivel).toBe('perigo');
  });

  it('percentagem e tendência', () => {
    expect(percentagem(2, 5)).toBe(40);
    expect(percentagem(0, 0)).toBeNull();
    const t = [{ numero: 1, media: 10 }, { numero: 2, media: 11.2 }, { numero: 3, media: null }];
    expect(tendencia(t, 2)).toMatchObject({ sinal: '▲', diferenca: 1.2 });
    expect(tendencia(t, 1)).toBeNull();
    expect(tendencia(t, 3)).toBeNull();
    expect(tendencia([{ numero: 1, media: 12 }, { numero: 2, media: 10.4 }], 2)).toMatchObject({ sinal: '▼', diferenca: -1.6 });
    expect(tendencia([{ numero: 1, media: 12 }, { numero: 2, media: 12.3 }], 2).sinal).toBe('=');
  });
});
