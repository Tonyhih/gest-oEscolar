import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

// A palavra-passe que o telemóvel guarda para entrar com o Face ID tem de ser a da conta. O Safari trata qualquer
// campo do tipo «password» como a palavra-passe do site (ignora autocomplete="off"): o PIN do aparelho não pode ser um.
const rota = { query: {} };
const push = vi.fn();
vi.mock('vue-router', async (original) => ({ ...(await original()), useRoute: () => rota, useRouter: () => ({ push }) }));
vi.mock('@/api/cliente.js', async (original) => ({ ...(await original()), api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));

const { api } = await import('@/api/cliente.js');
const { useAutenticacao } = await import('@/stores/autenticacao.js');
const { definirPin, temPin } = await import('@/util/bloqueio.js');
const CampoPin = (await import('@/components/CampoPin.vue')).default;
const EcraBloqueio = (await import('@/components/EcraBloqueio.vue')).default;
const BloqueioAparelho = (await import('@/components/BloqueioAparelho.vue')).default;
const Trocar = (await import('@/views/TrocarPalavraPasseView.vue')).default;
const Restrito = (await import('@/views/AcessoRestritoView.vue')).default;
const Repor = (await import('@/views/ReporPalavraPasseView.vue')).default;
const Recuperar = (await import('@/views/RecuperarView.vue')).default;
const Activar = (await import('@/views/ActivarView.vue')).default;

const tokenDe = (sub) => `x.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.y`;
const montar = (c, props) => mount(c, { props, global: { stubs: { RouterLink: RouterLinkStub } } });
const CHAVE = 'gestao-escolar.token';

async function comSessao(conta = '4827') {
  const auth = useAutenticacao();
  api.post.mockResolvedValueOnce({ token: tokenDe('u1'), utilizador: { id: 'u1', nome: 'Ana Teste', perfil: 'professor', nomeUtilizador: '4827', email: 'ana@exemplo.ao' } });
  await auth.entrar(conta, 'Chave#Certa2026', 'professor');
  return auth;
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.clearAllMocks();
  api.get.mockResolvedValue({ aberto: false });
  rota.query = {};
  vi.stubGlobal('CSS', { supports: (propriedade) => propriedade === '-webkit-text-security' });
});
afterEach(() => vi.unstubAllGlobals());

describe('O PIN não é uma palavra-passe para o telemóvel', () => {
  it('ao criar o PIN, logo depois de entrar, não há campos de palavra-passe no ecrã', async () => {
    const auth = await comSessao();
    expect(auth.ecraBloqueio).toBe('criar');
    const w = montar(EcraBloqueio, { modo: 'criar' });
    await flushPromises();
    expect(w.findAll('input[type=password]')).toHaveLength(0);
    for (const id of ['#pin-novo', '#pin-confirmar']) {
      expect(w.find(id).attributes('type')).toBe('text');
      expect(w.find(id).classes()).toContain('pin-tapado');
      expect(w.find(id).attributes('inputmode')).toBe('numeric');
    }
  });

  it('criar o PIN continua a funcionar', async () => {
    await comSessao();
    const w = montar(EcraBloqueio, { modo: 'criar' });
    await flushPromises();
    await w.find('#pin-novo').setValue('470918');
    await w.find('#pin-confirmar').setValue('470918');
    await w.find('form').trigger('submit');
    await vi.waitFor(() => expect(temPin('u1')).toBe(true));
  });

  it('ao desbloquear e ao mudar o PIN no Perfil, também não', async () => {
    await comSessao();
    await definirPin('u1', '470918');
    const w = montar(EcraBloqueio, { modo: 'desbloquear' });
    await flushPromises();
    expect(w.find('#pin').attributes('type')).toBe('text');
    expect(w.findAll('input[type=password]')).toHaveLength(0);
    const p = montar(BloqueioAparelho);
    await p.findAll('button').find((b) => b.text().includes('Mudar o PIN')).trigger('click');
    expect(p.findAll('input')).toHaveLength(3);
    expect(p.findAll('input[type=password]')).toHaveLength(0);
  });

  it('a etiqueta do campo não fala em palavra-passe (o Safari também decide por aí)', async () => {
    await comSessao();
    const w = montar(EcraBloqueio, { modo: 'criar' });
    await flushPromises();
    for (const l of w.findAll('label')) expect(l.text().toLowerCase()).not.toMatch(/palavra-passe|senha|password/);
  });

  it('só aceita algarismos, até ao tamanho do PIN', async () => {
    const w = mount(CampoPin, { props: { modelValue: '', tamanho: 6, 'onUpdate:modelValue': (v) => w.setProps({ modelValue: v }) } });
    await w.find('input').setValue('47a0918999');
    expect(w.emitted('update:modelValue').at(-1)).toEqual(['470918']);
    expect(w.find('input').element.value).toBe('470918');
    await w.find('input').setValue('470918x');
    expect(w.find('input').element.value).toBe('470918');
  });

  it('num browser que não sabe tapar um campo de texto, o PIN não fica à vista', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    expect(mount(CampoPin, { props: { modelValue: '', tamanho: 6 } }).find('input').attributes('type')).toBe('password');
  });
});

describe('Os formulários da palavra-passe dizem de que conta é', () => {
  it('guarda o que se escreveu para entrar, mantém-no ao renovar e apaga-o ao sair', async () => {
    const auth = await comSessao('923 456 789');
    expect(auth.contaDeEntrada).toBe('923 456 789');
    expect(JSON.parse(localStorage.getItem(CHAVE)).conta).toBe('923 456 789');
    api.post.mockResolvedValueOnce({ token: tokenDe('u1'), utilizador: auth.utilizador });
    await auth.renovar(true);
    expect(JSON.parse(localStorage.getItem(CHAVE)).conta).toBe('923 456 789');
    auth.limpar();
    expect(auth.conta).toBe(null);
    expect(localStorage.getItem(CHAVE)).toBe(null);
  });

  it('uma sessão aberta antes disto usa o utilizador da conta; outra pessoa não herda a conta anterior', async () => {
    const auth = await comSessao('923 456 789');
    auth.iniciarSessao({ token: tokenDe('u2'), utilizador: { id: 'u2', nome: 'Rui', perfil: 'professor', nomeUtilizador: '5501' } });
    expect(auth.contaDeEntrada).toBe('5501');
  });

  it('mudar a palavra-passe: a conta vai no formulário, e este sai do ecrã quando resulta', async () => {
    await comSessao('923 456 789');
    const w = montar(Trocar);
    const conta = w.find('input[autocomplete=username]');
    expect(conta.element.value).toBe('923 456 789');
    expect(conta.attributes('readonly')).toBeDefined();
    await w.find('#actual').setValue('Chave#Certa2026');
    await w.find('#nova').setValue('Outra#Chave2027');
    await w.find('#confirmar').setValue('Outra#Chave2027');
    api.post.mockResolvedValueOnce({ token: tokenDe('u1'), utilizador: { id: 'u1', nome: 'Ana Teste', perfil: 'professor' } });
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(api.post).toHaveBeenLastCalledWith('/auth/palavra-passe', { actual: 'Chave#Certa2026', nova: 'Outra#Chave2027' });
    expect(w.text()).toContain('Palavra-passe alterada.');
    expect(w.find('form').exists()).toBe(false);
    expect(useAutenticacao().contaDeEntrada).toBe('923 456 789');
  });

  it('se a mudança for recusada, o formulário fica (o telemóvel não guarda uma palavra-passe que não serve)', async () => {
    await comSessao();
    const w = montar(Trocar);
    await w.find('#actual').setValue('Errada#2026');
    await w.find('#nova').setValue('Outra#Chave2027');
    await w.find('#confirmar').setValue('Outra#Chave2027');
    api.post.mockRejectedValueOnce(Object.assign(new Error('A palavra-passe actual está errada.'), { estado: 422 }));
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(w.find('form').exists()).toBe(true);
    expect(w.text()).not.toContain('Palavra-passe alterada.');
  });

  it('acesso restrito, recuperar, activar e a ligação do email também dizem a conta', async () => {
    await comSessao('4827');
    const r = montar(Restrito);
    await flushPromises();
    expect(r.find('input[autocomplete=username]').element.value).toBe('4827');
    for (const Pagina of [Recuperar, Activar]) {
      const w = montar(Pagina);
      expect(w.find('#telefone').attributes('autocomplete')).toBe('username');
      expect(w.find('#codigo').attributes('autocomplete')).toBe('one-time-code');
    }
    rota.query = { codigo: 'c'.repeat(43), conta: 'ana@exemplo.ao' };
    expect(montar(Repor).find('input[autocomplete=username]').element.value).toBe('ana@exemplo.ao');
    rota.query = { codigo: 'c'.repeat(43) }; // as ligações enviadas antes não trazem a conta
    expect(montar(Repor).find('input[autocomplete=username]').exists()).toBe(false);
  });
});

describe('Regra para o código novo', () => {
  it('cada campo «password» da aplicação é uma palavra-passe de conta, com current-password ou new-password', () => {
    const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
    const mal = [];
    for (const f of readdirSync(raiz, { recursive: true }).filter((x) => x.endsWith('.vue'))) {
      for (const [campo] of readFileSync(`${raiz}/${f}`, 'utf8').matchAll(/<input\b(?:"[^"]*"|[^">])*>/g)) {
        if (/\stype="password"/.test(campo) && !/autocomplete="(current|new)-password"/.test(campo)) mal.push(`${f}: ${campo.slice(0, 80)}`);
      }
    }
    expect(mal).toEqual([]);
  });
});
