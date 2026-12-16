import { describe, it, expect } from 'vitest';
import { linhaPerfil } from '../../src/util/perfilAproveitamento.js';

// Turma fictícia: 5 matrículas (2 do sexo feminino), das quais 1 anulada (M); 4 alunos avaliáveis.
const matriculas = [
  { estado: 'activa', sexo: 'M', n: 2 }, { estado: 'activa', sexo: 'F', n: 2 }, { estado: 'anulada', sexo: 'M', n: 1 },
];
const alunos = [
  { sexo: 'M', mt: 12 }, { sexo: 'M', mt: 8 }, { sexo: 'F', mt: 10 }, { sexo: 'F', mt: null },
];

describe('Perfil de Aproveitamento da mini-pauta', () => {
  it('conta por sexo (MF = todos, F = feminino): matriculados, sem avaliação, positivas, negativas e percentagens', () => {
    const r = linhaPerfil('MT1', alunos, (l) => l.mt, 10, matriculas);
    expect(r).toEqual({
      rotulo: 'MT1',
      matriculados: [5, 2], semAvaliacao: [1, 1], anulados: [1, 0], transferidos: [0, 0],
      avaliados: [3, 1], positivas: [2, 1], negativas: [1, 0],
      // 2 / 3 = 66,7 % → 67 %; 1 / 3 → 33 %
      percPositivas: [67, 100], percNegativas: [33, 0],
    });
  });

  it('sem nenhum avaliado, as percentagens ficam em branco', () => {
    const r = linhaPerfil('MT2', alunos, () => null, 10, matriculas);
    expect(r).toMatchObject({ avaliados: [0, 0], semAvaliacao: [4, 2], percPositivas: [null, null], percNegativas: [null, null] });
  });
});
