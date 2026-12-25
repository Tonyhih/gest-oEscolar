import { describe, it, expect } from 'vitest';
import { AcessoNotas, AlteracoesNotas, EstadoTrimestre, LancamentoNotas, regimeDaTurma } from '../../src/dominio/avaliacao/index.js';

// O que muda numa mini-pauta, para a auditoria e para a página do professor, e o acesso mestre do conselho.

const geral = { ramo: 'geral', classe_de_exame: false };

describe('LancamentoNotas.alteracoes', () => {
  it('diz só as notas que mudam, com o valor antigo e o novo', () => {
    const l = new LancamentoNotas({ regime: regimeDaTurma(geral), trimestre: 1, itens: [
      { matricula: 'm1', ac: [8, null, null, null, null], npp: 9, npt: 10 }, { matricula: 'm2', npp: 12, npt: null }] });
    const antes = [{ matricula_id: 'm1', ac1: '8.00', ac2: null, ac3: null, ac4: null, ac5: null, npp: '7.00', npt: 10 }];
    expect(l.alteracoes(antes)).toEqual([
      { matricula: 'm1', campo: 'npp', de: 7, para: 9 }, { matricula: 'm2', campo: 'npp', de: null, para: 12 }]);
  });
});

describe('AlteracoesNotas (auditoria do professor)', () => {
  it('gravação da grelha, com os nomes das provas do ramo; as antigas dizem só quantos alunos', () => {
    const depois = { trimestre: 2, itens: [{}, {}], alteracoes: [{ matricula: 'm1', campo: 'ac2', de: null, para: 8 }, { matricula: 'm1', campo: 'npp', de: 7, para: 9 }] };
    const r = AlteracoesNotas.doRegisto({ accao: 'lancar_conselho', antes: null, depois, disciplina_id: 'd1', ramo: 'tecnico_profissional' });
    expect(r).toEqual({ trimestre: 2, total: null, alteracoes: [{ matricula: 'm1', nota: 'AV2', de: null, para: 8 }, { matricula: 'm1', nota: 'CP1', de: 7, para: 9 }] });
    expect(AlteracoesNotas.doRegisto({ accao: 'lancar', antes: null, depois: { trimestre: 1, itens: [{}, {}] }, disciplina_id: 'd1', ...geral }))
      .toEqual({ trimestre: 1, total: 2, alteracoes: [] });
  });

  it('correcção da direcção: o campo corrigido, não o MAC recalculado', () => {
    const r = AlteracoesNotas.doRegisto({ accao: 'corrigir_nota', antes: { trimestre: 1, ac1: 8, mac: 8 }, depois: { ac1: 9, mac: 9 }, disciplina_id: 'd1', matricula_id: 'm1', ...geral });
    expect(r).toEqual({ trimestre: 1, total: null, alteracoes: [{ matricula: 'm1', nota: 'AV1', de: 8, para: 9 }] });
    expect(AlteracoesNotas.doRegisto({ accao: 'corrigir_nota', antes: { trimestre: 1, mac: 8 }, depois: { mac: 9 }, disciplina_id: 'd1', matricula_id: 'm1', ...geral })
      .alteracoes[0]).toEqual({ matricula: 'm1', nota: 'MAC', de: 8, para: 9 });
  });

  it('votos do conselho: só os da disciplina do professor', () => {
    const depois = { votos: [{ matricula: 'm1', disciplinaId: 'd1', antes: 0, depois: 2, notaCalculada: 8, acrescimo: 4.5 }, { matricula: 'm2', disciplinaId: 'd2', antes: 0, depois: 1 }] };
    expect(AlteracoesNotas.doRegisto({ accao: 'votar', antes: null, depois, disciplina_id: 'd1', ...geral }).alteracoes)
      .toEqual([{ matricula: 'm1', nota: 'Voto', de: 0, para: 2, notaCalculada: 8, acrescimo: 4.5 }]);
  });
});

describe('Acesso mestre do conselho de notas (AcessoNotas, EstadoTrimestre)', () => {
  const turma = { disciplinasDoProfessor: ['mat'], ehDirectorTurma: true };
  const dt = { perfil: 'professor' };
  it('com o acesso, lança em qualquer disciplina da turma e fica distinguido na auditoria; sem ele, só nas suas', () => {
    const com = new AcessoNotas(dt, { mestreConselho: true });
    expect(() => com.exigirLancamento(turma, 'por')).not.toThrow();
    expect(() => com.exigirLancamentoExame(turma, 'por')).not.toThrow();
    expect([com.accao('lancar'), com.justificacao('Porque sim, senhor')]).toEqual(['lancar_conselho', 'Porque sim, senhor']);
    expect(() => new AcessoNotas(dt).exigirLancamento(turma, 'por')).toThrow();
    expect(() => new AcessoNotas(dt).exigirLancamentoExame(turma, 'por')).toThrow();
  });
  it('num trimestre publicado pede a justificação, como ao director', () => {
    const publicado = new EstadoTrimestre({ publicado: true });
    expect(() => publicado.exigirLancavel(dt, undefined, { mestre: true })).toThrow(/justificação/);
    expect(() => publicado.exigirLancavel(dt, 'Decisão do conselho', { mestre: true })).not.toThrow();
    expect(() => publicado.exigirLancavel(dt, 'Decisão do conselho')).toThrow(/publicadas/);
  });
});
