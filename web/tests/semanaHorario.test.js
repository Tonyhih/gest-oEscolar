import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import SemanaHorario from '@/components/SemanaHorario.vue';

const vazias = (n) => Array.from({ length: 6 }, () => Array(n).fill(null));
const aula = (linha1, linha2) => ({ linha1, linha2, curto: linha1.slice(0, 3) });
function horario() {
  const [manha, tarde] = [vazias(6), vazias(5)];
  manha[0][1] = aula('7.ª A – Manhã', 'Matemática');
  manha[2][5] = aula('9.ª A – Noite', 'Física');
  tarde[1][1] = aula('8.ª A – Tarde', 'Física');
  return { dias: 6, blocos: [{ turno: 'Manhã', linhas: manha }, { turno: 'Tarde', linhas: tarde }] };
}

describe('SemanaHorario (RF120)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const abrir = (dia) => { vi.setSystemTime(new Date(`${dia}T10:00:00`)); return mount(SemanaHorario, { props: { horario: horario() } }); };

  it('no telemóvel abre no dia de hoje, com as aulas de cada turno', async () => {
    const w = abrir('2027-02-02'); // terça
    const dia = w.find('[data-dia]');
    expect(dia.find('h2').text()).toBe('Terça, hoje');
    expect(dia.findAll('li').map((l) => l.text())).toEqual(['1.º tempo7.ª A – ManhãMatemática', '2.º tempo8.ª A – TardeFísica']);
    await dia.findAll('button')[2].trigger('click');
    expect(dia.text()).toContain('Sem aulas neste dia.');
    await dia.findAll('button')[5].trigger('click');
    expect(dia.findAll('li')).toHaveLength(1);
  });

  it('ao domingo começa na segunda; a tabela só tem o sábado no bloco que lá tem aulas', () => {
    const w = abrir('2027-02-07');
    expect(w.find('[data-dia] h2').text()).toBe('Segunda');
    expect(w.findAll('[data-semana] table').map((t) => t.findAll('thead th').length)).toEqual([7, 6]);
    expect(w.findAll('td.cheia')).toHaveLength(3);
  });
});
