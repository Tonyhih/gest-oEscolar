import { describe, expect, it } from 'vitest';
import { regimeDaTurma } from '../../src/dominio/avaliacao/regimes.js';
import {
  arredondarNota, classificacaoFinalCurso, mediaArredondada, notaArredondadaOuNula,
} from '../../src/dominio/avaliacao/MediasCertificado.js';

// F0.9: as colunas de cada trimestre saem do regime de avaliação (antes decididas em LancarNotasView.vue e
// NotasView.vue) e as médias do certificado saem de services/documentos.js para o domínio.

const turma = (extra = {}) => ({ ramo: 'geral', classe_de_exame: false, avaliacao_qualitativa: false, apenas_estagio: false, ...extra });
const nomes = (g) => g.colunas.map((c) => c.nome).join(' ');

describe('Grelha de notas de cada trimestre (regime da classe)', () => {
  it('ensino geral: AV1–AV5, NPP e NPT em todos os trimestres', () => {
    const r = regimeDaTurma(turma());
    for (const t of [1, 2, 3]) {
      expect(r.grelhaDoTrimestre(t)).toMatchObject({ trimestre: t, soMac: false, fimDoAno: false });
      expect(nomes(r.grelhaDoTrimestre(t))).toBe('AV1 AV2 AV3 AV4 AV5 NPP NPT');
    }
    expect(r.grelhaDoTrimestre(1).colunas.find((c) => c.campo === 'npt')).toEqual({ nome: 'NPT', campo: 'npt', titulo: 'Prova trimestral' });
  });

  it('classe de exame do geral: no 3.º trimestre só AC (MT = MAC) e a PF', () => {
    const r = regimeDaTurma(turma({ classe_de_exame: true }));
    expect(nomes(r.grelhaDoTrimestre(2))).toBe('AV1 AV2 AV3 AV4 AV5 NPP NPT');
    expect(r.grelhaDoTrimestre(3)).toMatchObject({ soMac: true, fimDoAno: true });
    expect(nomes(r.grelhaDoTrimestre(3))).toBe('AV1 AV2 AV3 AV4 AV5 PF');
  });

  it('técnico-profissional: CP1 e CP2 em todos os trimestres, guardadas em npp e npt; PF no fim do ano da classe de exame', () => {
    const r = regimeDaTurma(turma({ ramo: 'tecnico_profissional' }));
    expect(nomes(r.grelhaDoTrimestre(3))).toBe('AV1 AV2 AV3 AV4 AV5 CP1 CP2');
    expect(r.grelhaDoTrimestre(1).colunas.slice(5).map((c) => c.campo)).toEqual(['npp', 'npt']);
    const exame = regimeDaTurma(turma({ ramo: 'tecnico_profissional', classe_de_exame: true }));
    expect(exame.grelhaDoTrimestre(3)).toMatchObject({ soMac: false, fimDoAno: true });
    expect(nomes(exame.grelhaDoTrimestre(3))).toBe('AV1 AV2 AV3 AV4 AV5 CP1 CP2 PF');
  });

  it('aceita o trimestre como texto (vem do endereço)', () => {
    expect(regimeDaTurma(turma({ classe_de_exame: true })).grelhaDoTrimestre('3').soMac).toBe(true);
  });
});

describe('Médias do certificado', () => {
  it('média de cada disciplina e média geral arredondadas à unidade, como antes', () => {
    expect(mediaArredondada([12, 13])).toBe(13);
    expect(mediaArredondada(['12.4', '12'])).toBe(12);
    expect(mediaArredondada([10, 11, 11])).toBe(11);
    expect(arredondarNota(9.5)).toBe(10);
    expect(arredondarNota(12.494)).toBe(12);
  });

  it('Classificação Final do Curso: (4 × MA + PAP + NEC) / 6, só com as três notas', () => {
    expect(classificacaoFinalCurso({ ma: 14, pap: 15, nec: 16 })).toBe(15);
    expect(classificacaoFinalCurso({ ma: 14, pap: null, nec: 16 })).toBeNull();
    // Modelo oficial (DE 479/18): (2 × PC + PAP) / 3, sem a nota do estágio
    expect(classificacaoFinalCurso({ ma: 14, pap: 15, nec: null }, '2pc_pap')).toBe(14);
    expect(classificacaoFinalCurso({ ma: 13, pap: 15, nec: 20 }, '2pc_pap')).toBe(14);
    expect(classificacaoFinalCurso({ ma: 14, pap: null, nec: 16 }, '2pc_pap')).toBeNull();
    expect(() => classificacaoFinalCurso({ ma: 14, pap: 15, nec: 16 }, 'outra')).toThrow(TypeError);
    expect(notaArredondadaOuNula(undefined)).toBeNull();
    expect(notaArredondadaOuNula('13.5')).toBe(14);
  });
});
