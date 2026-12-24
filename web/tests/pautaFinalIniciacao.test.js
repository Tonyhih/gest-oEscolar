import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

// RN21: a pauta final da Iniciação mostra a avaliação em texto dos três trimestres e a situação, sem notas.
const linha = (nome, avaliacoes, situacao, motivos = []) => ({
  aluno: { id: nome, nome, numeroProcesso: `P-${nome}` }, avaliacoes, notas: { CLI: null }, votos: {}, negativas: 0, situacao, motivos,
});
const final = vi.fn();
vi.mock('@/api/recursos/notas.js', () => ({
  pautas: { final: (...a) => final(...a), trimestral: vi.fn(), publicarTrimestre: vi.fn(), descarregar: vi.fn() },
}));
const PautasView = (await import('@/views/PautasView.vue')).default;
const turma = { id: 't1', designacao: 'Iniciação A', notaMinimaAprovacao: 5 };
const montar = async () => {
  const w = mount(PautasView, { props: { id: 't1' }, global: { stubs: { RouterLink: true, CabecalhoOficial: true } } });
  await flushPromises();
  return w;
};

describe('Pauta final da Iniciação', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('mostra os três trimestres e a situação, sem disciplinas nem negativas', async () => {
    final.mockResolvedValue({ turma, disciplinas: [{ id: 'd1', sigla: 'CLI', chave: false }], trimestre: null, linhas: [
      linha('Ana', { 1: 'Bom aproveitamento', 2: 'Suficiente', 3: 'Excelente aproveitamento' }, 'transita'),
      linha('Beto', { 1: 'Suficiente', 2: null, 3: null }, 'pendente', ['Falta a avaliação do 2.º trimestre.', 'Falta a avaliação do 3.º trimestre.']),
    ] });
    const w = await montar();
    expect(w.findAll('thead th').map((t) => t.text())).toEqual(['N.º', 'Nome', '1.º trimestre', '2.º trimestre', '3.º trimestre', 'Situação']);
    const [ana, beto] = w.findAll('tbody tr').map((l) => l.findAll('td').slice(2).map((c) => c.text()));
    expect(ana).toEqual(['Bom aproveitamento', 'Suficiente', 'Excelente aproveitamento', 'Transita']);
    expect(beto).toEqual(['Suficiente', '—', '—', 'Pendente']);
    expect(w.text()).toContain('1 transitam');
    expect(w.text()).toContain('1 pendentes');
    expect(w.text()).not.toContain('não transitam');
    expect(w.find('.visto').text()).toContain('Director(a) da Escola');
    expect(w.find('.assinaturas').text()).toBe('O(A) Professor(a)');
    expect(w.findAll('button').map((b) => b.text())).toContain('PDF');
  });

  it('as turmas com notas continuam com as disciplinas e as negativas', async () => {
    final.mockResolvedValue({ turma: { ...turma, designacao: '7.ª A', notaMinimaAprovacao: 10 }, disciplinas: [{ id: 'd1', sigla: 'MAT', chave: true }],
      trimestre: null, linhas: [{ aluno: { id: 'a', nome: 'Caio', numeroProcesso: 'P-1' }, notas: { MAT: 9 }, votos: {}, negativas: 1, situacao: 'nao_transita', motivos: [] }] });
    const w = await montar();
    expect(w.findAll('thead th').map((t) => t.text())).toEqual(['N.º', 'Nome', 'MAT*', 'Neg.', 'Situação']);
    expect(w.text()).toContain('1 não transitam');
    expect(w.find('.visto').exists()).toBe(false);
  });
});
