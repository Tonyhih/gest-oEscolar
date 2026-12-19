import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import BotaoApagar from '@/components/BotaoApagar.vue';

afterEach(() => vi.restoreAllMocks());

describe('Botão «Apagar»', () => {
  it('pergunta antes e só apaga se a pessoa confirmar', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const w = mount(BotaoApagar, { props: { nome: 'a turma 7.ª Z', aviso: 'As atribuições também são apagadas.' } });
    expect(w.attributes('aria-label')).toBe('Apagar a turma 7.ª Z');
    await w.trigger('click');
    expect(w.emitted('apagar')).toBeUndefined();
    expect(confirmar.mock.calls[0][0]).toMatch(/^Apagar a turma 7\.ª Z\?\n\nAs atribuições também são apagadas\.\n\nNão é possível desfazer\.$/);
    await w.trigger('click');
    expect(w.emitted('apagar')).toHaveLength(1);
  });

  it('mostra a palavra só quando pedido e respeita «desactivado»', () => {
    expect(mount(BotaoApagar, { props: { nome: 'x' } }).text()).toBe('');
    const w = mount(BotaoApagar, { props: { nome: 'x', texto: true, desactivado: true } });
    expect(w.text()).toBe('Apagar');
    expect(w.attributes('disabled')).toBeDefined();
  });
});
