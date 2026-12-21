import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

// Confirmação do email e recuperação da palavra-passe por email (páginas públicas e Perfil)
const rota = { query: {} };
vi.mock('vue-router', async (original) => ({ ...(await original()), useRoute: () => rota, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/api/cliente.js', async (original) => ({ ...(await original()), api: { get: vi.fn(), post: vi.fn() } }));

const { api, ErroApi } = await import('@/api/cliente.js');
const { useAutenticacao } = await import('@/stores/autenticacao.js');
const Esqueci = (await import('@/views/EsqueciPalavraPasseView.vue')).default;
const Repor = (await import('@/views/ReporPalavraPasseView.vue')).default;
const Confirmar = (await import('@/views/ConfirmarEmailView.vue')).default;
const Perfil = (await import('@/views/PerfilView.vue')).default;

const montar = (c) => mount(c, { global: { stubs: { RouterLink: RouterLinkStub, BloqueioAparelho: true } } });

describe('Email: páginas de confirmação e recuperação', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    rota.query = {};
  });

  it('«Esqueci a palavra-passe» envia o email e mostra a mesma resposta, exista ou não a conta', async () => {
    api.get.mockResolvedValue({ disponivel: true });
    api.post.mockResolvedValue({ enviado: true });
    const w = montar(Esqueci);
    await flushPromises();
    await w.find('#email').setValue('ana@exemplo.ao');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(api.post).toHaveBeenCalledWith('/auth/email/esqueci', { email: 'ana@exemplo.ao' });
    expect(w.text()).toContain('Se ana@exemplo.ao for o email confirmado de uma conta');
  });

  it('sem envio de email no servidor, manda pedir a palavra-passe à escola', async () => {
    api.get.mockResolvedValue({ disponivel: false });
    const w = montar(Esqueci);
    await flushPromises();
    expect(w.find('form').exists()).toBe(false);
    expect(w.text()).toContain('não é possível enviar emails');
  });

  it('«Nova palavra-passe» exige duas palavras-passe iguais e envia o código da ligação', async () => {
    rota.query = { codigo: 'c'.repeat(43) };
    api.post.mockResolvedValue({ reposta: true });
    const w = montar(Repor);
    await w.find('#palavra-passe').setValue('Nova#Chave2026');
    await w.find('#confirmar').setValue('Outra#Chave2026');
    expect(w.text()).toContain('não coincidem');
    expect(w.find('button[type=submit]').attributes('disabled')).toBeDefined();
    await w.find('#confirmar').setValue('Nova#Chave2026');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(api.post).toHaveBeenCalledWith('/auth/email/repor', { codigo: 'c'.repeat(43), palavraPasse: 'Nova#Chave2026' });
    expect(w.text()).toContain('Palavra-passe alterada');
  });

  it('«Nova palavra-passe» sem código manda pedir outra ligação', () => {
    const w = montar(Repor);
    expect(w.find('form').exists()).toBe(false);
    expect(w.text()).toContain('não está completa');
  });

  it('«Confirmar o email» confirma ao abrir e mostra o erro de uma ligação usada', async () => {
    rota.query = { codigo: 'x'.repeat(43) };
    api.post.mockResolvedValueOnce({ confirmado: true });
    let w = montar(Confirmar);
    await flushPromises();
    expect(api.post).toHaveBeenCalledWith('/auth/email/confirmar', { codigo: 'x'.repeat(43) });
    expect(w.text()).toContain('Email confirmado');

    api.post.mockRejectedValueOnce(new ErroApi('Esta ligação já foi usada, caducou ou não está completa. Peça outra.', 400, 'LIGACAO_INVALIDA'));
    w = montar(Confirmar);
    await flushPromises();
    expect(w.text()).toContain('já foi usada');
  });

  it('o Perfil mostra o estado do email e pede a ligação de confirmação', async () => {
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'secretaria', nome: 'Rita Teste', email: 'rita@exemplo.ao', emailConfirmado: false };
    api.post.mockResolvedValue({ estado: 'enviado' });
    const w = montar(Perfil);
    await flushPromises();
    expect(w.text()).toContain('Por confirmar');
    const botao = w.findAll('button').find((b) => b.text().includes('Enviar ligação de confirmação'));
    await botao.trigger('click');
    await flushPromises();
    expect(api.post).toHaveBeenCalledWith('/auth/email/enviar-confirmacao');
    expect(w.text()).toContain('Ligação enviada');

    auth.utilizador = { ...auth.utilizador, emailConfirmado: true };
    await flushPromises();
    expect(w.text()).toContain('Confirmado');
    expect(w.text()).not.toContain('Enviar ligação de confirmação');
  });
});
