import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { h, ref } from 'vue';
import App from '@/App.vue';
import ReciboProvisorio from '@/components/ReciboProvisorio.vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import * as armazem from '@/offline/armazem.js';
import { prepararSemRede } from '@/offline/preparar.js';
import { criarRouter, rotas } from '@/router/index.js';
import { NOMES_PERFIL, ligarSessao, useAutenticacao } from '@/stores/autenticacao.js';
import { fechar, notificacoes, notificar } from '@/util/notificacoes.js';

// Com o PIN pedido, nada da escola fica na página nem se vai buscar à API ou ao que está guardado no aparelho.
// (O ecrã do PIN sempre tapou tudo, mas por baixo a página inicial carregava e ficava no HTML.)

const tokenDe = (sub) => `x.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.y`;
const resposta = (corpo) => ({ ok: true, status: 200, json: async () => corpo });
const esperar = (ms = 40) => new Promise((r) => setTimeout(r, ms));

let pedidos; // «GET /turmas», na ordem em que saem para a API
let responder; // o que a API responde a cada pedido (por omissão, nunca responde)
let montada;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  pedidos = [];
  responder = () => new Promise(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, opcoes) => {
    const caminho = new URL(url).pathname.replace('/api/v1', '');
    pedidos.push(`${opcoes?.method ?? 'GET'} ${caminho}`);
    return responder(caminho);
  });
});
afterEach(async () => {
  montada?.unmount();
  montada = null;
  [...notificacoes].forEach((n) => fechar(n.id));
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** Abre a aplicação com a sessão guardada e o PIN pedido, como ao voltar ao fim de mais de 5 minutos. */
async function abrirBloqueada({ perfil = 'director', uid = `u-${perfil}`, router: fazerRouter = criarRouter, bloqueado = true } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const auth = useAutenticacao();
  auth.$patch({ token: tokenDe(uid), comPin: true, pinAntigo: false, bloqueado });
  const router = fazerRouter(auth);
  ligarSessao(auth, router);
  const deAntes = responder;
  responder = (caminho) => (caminho === '/auth/eu'
    ? Promise.resolve(resposta({ id: uid, nome: 'Ana Costa', perfil, escola: { nome: 'Escola de Teste' }, turmasDirigidas: [] }))
    : deAntes(caminho));
  await router.push('/');
  await router.isReady();
  montada = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body });
  await flushPromises();
  return { auth, router };
}

describe('Ao abrir com o PIN pedido', () => {
  for (const perfil of Object.keys(NOMES_PERFIL)) {
    it(`${NOMES_PERFIL[perfil]}: só confirma a sessão; a página e os dados vêm depois do PIN`, async () => {
      const { auth } = await abrirBloqueada({ perfil });
      expect(auth.ecraBloqueio).toBe('desbloquear');
      prepararSemRede(auth); // o arranque também prepara as listas para usar sem internet
      await esperar();
      expect(document.querySelector('.ecra-bloqueio')).not.toBeNull();
      expect(document.querySelector('.disposicao')).toBeNull();
      expect(pedidos).toEqual(['GET /auth/eu']);

      auth.desbloquear();
      await esperar();
      expect(document.querySelector('.ecra-bloqueio')).toBeNull();
      expect(document.querySelector('.disposicao')).not.toBeNull();
      // A administração da plataforma tem uma página inicial só com atalhos: não pede nada
      if (perfil !== 'admin_plataforma') expect(pedidos.length).toBeGreaterThan(1);
    });
  }

  it('sem internet: o que está guardado no aparelho só aparece depois do PIN', async () => {
    await armazem.guardarResposta('u-director', '/turmas', [{ id: 't1', designacao: '7.ª A' }]);
    responder = () => Promise.reject(new TypeError('Failed to fetch'));
    const lido = vi.fn();
    const { auth } = await abrirBloqueada();
    api.get('/turmas').then(lido);
    await esperar();
    expect(lido).not.toHaveBeenCalled();
    auth.desbloquear();
    // Aguarda pela resposta em vez de um tempo fixo: numa máquina lenta, ler o que está guardado passa dos 40 ms
    await vi.waitFor(() => expect(lido).toHaveBeenCalledWith([{ id: 't1', designacao: '7.ª A' }]));
  });

  it('PIN esquecido: a sessão termina e as consultas à espera não chegam a sair', async () => {
    const { auth } = await abrirBloqueada();
    const falhou = vi.fn();
    api.get('/turmas').catch(falhou);
    await esperar();
    auth.terminarNoAparelho();
    await esperar();
    expect(falhou).toHaveBeenCalledOnce();
    expect(pedidos.filter((p) => p.startsWith('GET '))).toEqual(['GET /auth/eu']);
  });

  it('os registos feitos sem internet continuam a seguir para o servidor', async () => {
    responder = (caminho) => (caminho === '/faltas' ? Promise.resolve(resposta({ ok: true })) : new Promise(() => {}));
    await abrirBloqueada();
    await expect(api.post('/faltas', { aluno: 'a1' })).resolves.toEqual({ ok: true });
  });
});

describe('Ao bloquear a meio do uso', () => {
  // Uma página com dados da escola, um campo a meio e um recibo para imprimir
  const recibo = ref(null);
  const Pagina = {
    setup() {
      const { dados } = usePedido(() => api.get('/turmas'), { inicial: [] });
      return () => h('div', [
        h('h1', 'Notas da Graça Lukeny'),
        h('p', { id: 'turmas' }, dados.value.map((t) => t.designacao).join(', ')),
        h('input', { id: 'nota' }),
        h(ReciboProvisorio, { ref: recibo }),
      ]);
    },
  };
  const comPagina = () => createRouter({
    history: createMemoryHistory(),
    routes: rotas.map((r) => (r.name === 'inicio' ? { ...r, component: Pagina } : r)),
  });
  async function abrir() {
    responder = (caminho) => (caminho === '/turmas' ? Promise.resolve(resposta([{ id: 't1', designacao: '7.ª A' }])) : new Promise(() => {}));
    const { auth } = await abrirBloqueada({ router: (auth) => { auth.iniciado = true; return comPagina(); }, bloqueado: false });
    auth.utilizador = { id: 'u-director', nome: 'Ana Costa', perfil: 'director', escola: { nome: 'Escola de Teste' }, turmasDirigidas: [] };
    await esperar();
    expect(document.body.textContent).toContain('Graça Lukeny');
    expect(document.querySelector('#turmas').textContent).toBe('7.ª A');
    return auth;
  }

  it('a página sai do HTML e volta como estava, com o que se escrevia', async () => {
    const auth = await abrir();
    const campo = document.querySelector('#nota');
    campo.value = '14,5';
    auth.bloqueado = true;
    await esperar();
    expect(document.documentElement.innerHTML).not.toContain('Graça Lukeny');
    expect(document.documentElement.innerHTML).not.toContain('7.ª A');
    expect(document.querySelector('#nota')).toBeNull();

    auth.desbloquear();
    await esperar();
    expect(document.querySelector('#nota')).toBe(campo);
    expect(campo.value).toBe('14,5');
    expect(document.body.textContent).toContain('Graça Lukeny');
  });

  it('a página bloqueada não se actualiza por trás; actualiza-se depois do PIN', async () => {
    const auth = await abrir();
    auth.bloqueado = true;
    await esperar();
    pedidos = [];
    window.dispatchEvent(new Event('pjschool:ligacao')); // a rede voltou: as páginas abertas pedem os dados outra vez
    await esperar();
    expect(pedidos).toEqual([]);
    auth.desbloquear();
    await esperar();
    expect(pedidos).toContain('GET /turmas');
  });

  it('as folhas para imprimir e os avisos flutuantes também saem da página', async () => {
    const auth = await abrir();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => setTimeout(f, 0));
    await recibo.value.imprimir({ escola: 'Escola de Teste', codigo: 'R1', registadoEm: 0, data: '2026-12-24', metodo: 'dinheiro',
      aluno: 'Paulo Neto', itens: [], total: 100 });
    notificar('Pagamento de Paulo Neto registado.');
    await esperar();
    expect(document.body.textContent).toContain('Pagamento de Paulo Neto registado.');
    expect(document.querySelector('body > .recibo-provisorio').textContent).toContain('Paulo Neto');

    auth.bloqueado = true;
    await esperar(400);
    expect(document.documentElement.innerHTML).not.toContain('Paulo Neto');

    auth.desbloquear();
    await esperar();
    expect(document.querySelector('body > .recibo-provisorio').textContent).toContain('Paulo Neto');
  });

  it('ao terminar a sessão no ecrã do PIN, a página guardada é destruída', async () => {
    const auth = await abrir();
    auth.bloqueado = true;
    await esperar();
    auth.terminarNoAparelho();
    await esperar();
    pedidos = [];
    window.dispatchEvent(new Event('pjschool:ligacao')); // uma página ainda viva voltaria a pedir os dados
    await esperar();
    expect(pedidos.filter((p) => p.includes('/turmas'))).toEqual([]);
    expect(document.documentElement.innerHTML).not.toContain('Graça Lukeny');
  });
});
