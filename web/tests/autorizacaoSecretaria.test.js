import { describe, it, expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

// Configuração > Permissões: interruptor do director para a secretaria criar a classe e o plano em falta ao criar
// uma turma do catálogo (pedido do responsável, 23 dez). Desligado por omissão.
const gravar = vi.fn(async (corpo) => ({ pedagogico: true, administrativo: true, secretaria: corpo.secretaria }));
vi.mock('@/api/recursos/escola.js', () => ({
  escola: {
    obter: vi.fn(async () => ({ subpedagogicoCriaTurmas: true, subadministrativoCriaTurmas: true, secretariaCriaPlanos: false })),
    gravarAutorizacaoTurmas: gravar,
  },
}));
vi.mock('@/util/notificacoes.js', () => ({ notificar: vi.fn() }));
const AutorizacaoTurmas = (await import('@/views/configuracao/AutorizacaoTurmas.vue')).default;

describe('Permissão da secretaria para criar planos ao criar turmas', () => {
  it('mostra o interruptor desligado e grava a autorização', async () => {
    const w = mount(AutorizacaoTurmas);
    await flushPromises();
    const sec = w.find('#aut-sec');
    expect(sec.element.checked).toBe(false);
    expect(w.text()).toContain('a secretaria só com esta autorização');
    await sec.setValue(true);
    await flushPromises();
    expect(gravar).toHaveBeenCalledWith({ secretaria: true });
    expect(w.find('#aut-sec').element.checked).toBe(true);
  });
});
