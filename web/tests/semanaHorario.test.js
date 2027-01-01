import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import SemanaHorario from '@/components/SemanaHorario.vue';

const vazias = (n) => Array.from({ length: 6 }, () => Array(n).fill(null));
const aula = (linha1, linha2) => ({ linha1, linha2, curto: linha1.slice(0, 3) });
function horario() {
  const [manha, tarde] = [vazias(6), vazias(5)];
  manha[0][1] = aula('7.ª A – Manhã', 'Matemática');
  const horas = ['7h30–8h15', '8h20–9h05', '9h10–9h55', '10h15–11h00', '11h05–11h50', '11h55–12h40'];
  manha[2][5] = aula('9.ª A – Noite', 'Física');
  tarde[1][1] = aula('8.ª A – Tarde', 'Física');
  return { dias: 6, blocos: [{ turno: 'Manhã', horas, linhas: manha }, { turno: 'Tarde', linhas: tarde }] };
}

describe('SemanaHorario (RF120)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const abrir = (dia) => { vi.setSystemTime(new Date(`${dia}T10:00:00`)); return mount(SemanaHorario, { props: { horario: horario() } }); };

  it('no telemóvel abre no dia de hoje, com as aulas de cada turno', async () => {
    const w = abrir('2027-02-02'); // terça
    const dia = w.find('[data-dia]');
    expect(dia.find('h2').text()).toBe('Terça, hoje');
    expect(dia.findAll('li').map((l) => l.text())).toEqual(['1.º tempo7h30–8h157.ª A – ManhãMatemática', '2.º tempo8.ª A – TardeFísica']);
    await dia.findAll('button')[2].trigger('click');
    expect(dia.text()).toContain('Sem aulas neste dia.');
    await dia.findAll('button')[5].trigger('click');
    expect(dia.findAll('li')).toHaveLength(1);
  });

  it('a aula de sábado de uma turma da noite mostra a sua hora, e não a da linha', async () => {
    vi.setSystemTime(new Date('2027-02-06T10:00:00')); // sábado
    const noite = vazias(6);
    noite[0][5] = { ...aula('Física', 'Ana'), hora: '7h30–8h15' };
    const w = mount(SemanaHorario, { props: { horario: { dias: 6, blocos: [{ turno: 'Noite', horas: Array(6).fill('18h30–19h10'), linhas: noite }] } } });
    expect(w.find('[data-dia] li').text()).toBe('1.º tempo7h30–8h15FísicaAna');
    expect(w.find('td.cheia').text()).toContain('7h30–8h15');
  });

  it('cada aula tem a cor da disciplina; um horário guardado sem cores aparece na mesma', () => {
    vi.setSystemTime(new Date('2027-02-01T10:00:00')); // segunda
    const manha = vazias(5);
    manha[0][0] = { ...aula('Matemática', 'Ana'), cor: { fundo: '#2e7d32', texto: '#ffffff' } };
    manha[1][0] = aula('Física', 'Ana');
    const w = mount(SemanaHorario, { props: { horario: { dias: 5, blocos: [{ turno: 'Manhã', horas: Array(6).fill('7h30–8h15'), linhas: manha }] } } });
    const [com, sem] = w.findAll('td.cheia').map((t) => t.element.style);
    expect([com.getPropertyValue('--fundo'), com.color !== '', sem.getPropertyValue('--fundo')]).toEqual(['#2e7d32', true, '']);
    expect(w.findAll('[data-dia] li .colorida')).toHaveLength(1);
  });

  it('uma aula num espaço da escola diz onde é, na lista do dia e na semana; as outras não dizem nada (RF132)', () => {
    vi.setSystemTime(new Date('2027-02-01T10:00:00')); // segunda
    const manha = vazias(5);
    manha[0][0] = { ...aula('Educação Física', 'Rui'), espaco: 'Campo' };
    manha[1][0] = aula('Física', 'Ana');
    const w = mount(SemanaHorario, { props: { horario: { dias: 5, blocos: [{ turno: 'Manhã', horas: Array(6).fill('7h30–8h15'), linhas: manha }] } } });
    expect(w.findAll('[data-dia] li').map((l) => l.find('.onde').exists() && l.find('.onde').text())).toEqual(['Campo', false]);
    expect(w.findAll('td.cheia').map((t) => t.find('.onde').exists() && t.find('.onde').text())).toEqual(['Campo', false]);
  });

  it('na semana de uma turma, o período oposto só mostra os tempos com aulas, com os seus números (RF126)', () => {
    vi.setSystemTime(new Date('2027-02-01T10:00:00')); // segunda
    const manha = vazias(5);
    manha[0][0] = aula('Matemática', 'Ana');
    const oposto = { turno: 'Tarde', horas: ['13h50–14h35'], tempos: [2], linhas: [[aula('Educação Física', 'Rui'), null, null, null, null]] };
    const w = mount(SemanaHorario, { props: { horario: { dias: 5, blocos: [{ turno: 'Manhã', horas: Array(6).fill('7h30–8h15'), linhas: manha }, oposto] } } });
    expect(w.findAll('[data-dia] li')[1].text()).toBe('2.º tempo13h50–14h35Educação FísicaRui');
    expect(w.findAll('caption').map((c) => c.text())).toEqual(['Manhã', 'Período oposto: tarde']);
    expect(w.findAll('[data-semana] table')[1].findAll('tbody tr').map((t) => t.find('th').text())).toEqual(['2.º tempo13h50–14h35']);
  });

  it('ao domingo começa na segunda; a tabela só tem o sábado no bloco que lá tem aulas', () => {
    const w = abrir('2027-02-07');
    expect(w.find('[data-dia] h2').text()).toBe('Segunda');
    expect(w.findAll('[data-semana] table').map((t) => t.findAll('thead th').length)).toEqual([7, 6]);
    expect(w.findAll('td.cheia')).toHaveLength(3);
  });
});
