import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import ListaComunicados from '@/components/ListaComunicados.vue';

const comunicados = [
  { id: 'a', titulo: 'Feriado', mensagem: 'Amanhã não há aulas.', fixado: true, lido: false, requerConfirmacao: false, publicadoEm: '2026-12-30T10:00:00Z' },
  { id: 'b', titulo: 'Reunião', mensagem: 'Reunião de pais.', fixado: false, lido: false, requerConfirmacao: true, confirmado: false, publicadoEm: '2026-12-29T10:00:00Z' },
  { id: 'c', titulo: 'Lido', mensagem: 'Já lido.', fixado: false, lido: true, requerConfirmacao: false, publicadoEm: '2026-12-28T10:00:00Z' },
];

describe('ListaComunicados (apresentação)', () => {
  it('mostra o título, o número por ler e cada comunicado', () => {
    const w = mount(ListaComunicados, { props: { comunicados, titulo: 'Comunicados da direcção' } });
    expect(w.text()).toContain('Comunicados da direcção');
    expect(w.text()).toContain('2 por ler'); // a e b por ler; c lido
    expect(w.text()).toContain('Feriado');
    expect(w.text()).toContain('Reunião');
  });

  it('emite «marcar» com todos, com um, e a confirmar', async () => {
    const w = mount(ListaComunicados, { props: { comunicados } });
    await w.get('.card-header button').trigger('click'); // Marcar todos como lidos
    expect(w.emitted('marcar')[0]).toEqual([{ ids: [], confirmar: false }]);

    const marcarLido = w.findAll('button').find((b) => b.text() === 'Marcar como lido');
    await marcarLido.trigger('click');
    expect(w.emitted('marcar')[1]).toEqual([{ ids: ['a'], confirmar: false }]);

    const confirmar = w.findAll('button').find((b) => b.text() === 'Confirmo que li');
    await confirmar.trigger('click');
    expect(w.emitted('marcar')[2]).toEqual([{ ids: ['b'], confirmar: true }]);
  });

  it('mostra a mensagem de vazio ou «a carregar»', () => {
    expect(mount(ListaComunicados, { props: { comunicados: [], vazio: 'Sem nada.' } }).text()).toContain('Sem nada.');
    expect(mount(ListaComunicados, { props: { comunicados: [], carregando: true } }).text()).toContain('A carregar');
  });
});
