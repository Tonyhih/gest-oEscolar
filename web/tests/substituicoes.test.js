import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import SubstituicoesHorario from '@/components/SubstituicoesHorario.vue';
import { substituicoes } from '@/dominio/horario/substituicoes.js';

const [ANA, BETO, CARLA, DINA, EVA] = [0, 1, 2, 3, 4];
const disc = (nome, professor) => ({ nome, professor });
const grelha = (aulas) => Array.from({ length: 36 }, (_, l) => aulas[l] ?? -1);
const problema = {
  professores: ['Ana', 'Beto', 'Carla', 'Dina', 'Eva'].map((nome) => ({ id: nome, nome })),
  livre: [[1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [0, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]],
  turmas: [
    { id: 'a', designacao: '7.ª A', turno: 0, disciplinas: [disc('Matemática', ANA), disc('História', BETO)] },
    { id: 'b', designacao: '7.ª B', turno: 0, disciplinas: [disc('Inglês', CARLA), disc('Matemática', DINA)] },
    { id: 'n', designacao: '9.ª N', turno: 2, disciplinas: [disc('Matemática', EVA)] },
  ],
};
// Segunda: 7.ª A tem Ana e Beto; 7.ª B tem Carla no 1.º tempo. Sábado: a turma da noite tem Eva no 1.º tempo da manhã
const g = [grelha({ 0: 0, 1: 1, 30: 0 }), grelha({ 0: 0 }), grelha({ 0: 0, 30: 0 })];
const quem = (aula) => aula.livres.map((l) => l.professor);

describe('substituicoes (RF123)', () => {
  it('não propõe quem está a dar aula, quem falta nem quem não pode vir; primeiro quem já está na escola', () => {
    const [aula, ...resto] = substituicoes(problema, g, { dia: 0, ausentes: [ANA] });
    expect(resto).toEqual([]);
    expect([aula.turma, aula.disciplina, aula.tempo, aula.turno]).toEqual(['7.ª A', 'Matemática', 1, 0]);
    // Carla está a dar aula e a Dina não pode à segunda. A Eva dá Matemática, mas só vem à noite
    expect(quem(aula)).toEqual([BETO, EVA]);
    expect(aula.livres[0]).toEqual({ professor: BETO, naEscola: true, mesmaDisciplina: false, daTurma: true });
    expect(aula.sugestao).toBe(BETO);
  });

  it('com duas faltas à mesma hora, não sugere a mesma pessoa duas vezes', () => {
    const r = substituicoes(problema, g, { dia: 0, ausentes: [ANA, CARLA] });
    expect(r.map((a) => a.sugestao)).toEqual([BETO, EVA]);
    // Sem a Eva, já não há ninguém para a segunda turma; à noite, na aula dela, o Beto volta a estar livre
    expect(substituicoes(problema, g, { dia: 0, ausentes: [ANA, CARLA, EVA] }).map((a) => [a.turno, a.sugestao])).toEqual([[0, BETO], [0, -1], [2, BETO]]);
  });

  it('conta com as aulas no período oposto: quem lá está não substitui, e quem falta lá também se substitui (RF126)', () => {
    const tarde = [...g[0]];
    tarde[36] = 0; // 7.ª A, segunda à tarde, 1.º tempo: Ana
    const r = substituicoes(problema, [Object.assign(Array(66).fill(-1), tarde), g[1], g[2]], { dia: 0, ausentes: [ANA] });
    expect(r.map((a) => [a.turno, a.tempo, a.chave])).toEqual([[0, 1, 'a:0:0'], [1, 1, 'a:1:0']]);
  });

  it('ao sábado, quem dá aula à turma da noite está ocupado de manhã', () => {
    const [aula] = substituicoes(problema, g, { dia: 5, ausentes: [ANA] });
    expect(quem(aula)).not.toContain(EVA);
  });
});

describe('SubstituicoesHorario', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2027-02-01T08:00:00')); }); // segunda
  afterEach(() => vi.useRealTimers());

  it('abre no dia de hoje; escolher quem falta mostra as aulas, com a hora e a sugestão', async () => {
    const w = mount(SubstituicoesHorario, { props: { problema, grelha: g, horas: [['7h30–8h15'], [], []] } });
    expect(w.find('#sub-dia').element.value).toBe('0');
    await w.find('#sub-quem').setValue('Ana');
    expect(w.findAll('[data-aula]')).toHaveLength(1);
    expect(w.find('[data-aula]').text()).toContain('1.º tempo (manhã, 7h30–8h15) · 7.ª A · Matemática');
    expect(w.find('[data-sugestao]').text()).toBe('Beto');
    await w.find('#sub-dia').setValue('1');
    expect(w.text()).toContain('Sem aulas para substituir neste dia.');
    await w.find('[data-ausente]').trigger('click');
    expect(w.text()).not.toContain('Sem aulas para substituir');
  });
});
