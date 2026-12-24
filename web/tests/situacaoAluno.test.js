// A situação no fim do ano, em destaque no princípio do Início do portal, e o festejo de quem transitou.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { avancarFesta, criarFesta, desenharFesta, DURACAO, lancarFesta } from '@/util/festejo.js';
import SituacaoAluno from '@/components/portal/SituacaoAluno.vue';

vi.mock('@/api/cliente.js', async (original) => ({
  ...(await original()),
  api: { get: vi.fn(async () => ({ disponivel: false, alunos: [], turmas: [] })), post: vi.fn() },
  descarregar: vi.fn(),
}));
const { usePortal } = await import('@/stores/portal.js');
const { useAutenticacao } = await import('@/stores/autenticacao.js');
const { api } = await import('@/api/cliente.js');
const PortalView = (await import('@/views/PortalView.vue')).default;
const PortalInicioView = (await import('@/views/portal/PortalInicioView.vue')).default;

/** Um contexto de canvas que aceita tudo e conta o que se desenha. */
function contextoFalso() {
  const contas = { fill: 0 };
  const c = new Proxy({ globalAlpha: 1 }, {
    get: (o, k) => (k in o ? o[k] : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => { if (k === 'fill') contas.fill += 1; }),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  return { c, contas };
}
const telas = () => document.querySelectorAll('canvas[data-festejo]');
const texto = (w) => w.text().replace(/\s+/g, ' ');

let quadros;
let menosMovimento;
const matchMediaAntes = window.matchMedia;
beforeEach(() => {
  setActivePinia(createPinia());
  quadros = [];
  menosMovimento = false;
  window.matchMedia = (q) => ({ matches: menosMovimento && q.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => contextoFalso().c);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => quadros.push(f));
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  window.matchMedia = matchMediaAntes;
  telas().forEach((t) => t.remove());
});

describe('cartão da situação', () => {
  const montar = (situacao, extra = {}) => mount(SituacaoAluno, { props: { situacao, ehAluno: true, nome: 'Graça', anoLectivo: '2026/2027', ...extra } });

  it('quem transitou vê os parabéns e o festejo, que sai com a página', async () => {
    const w = montar({ situacao: 'transita', motivos: [] });
    await flushPromises();
    expect(texto(w)).toContain('Parabéns, você transitou!');
    expect(w.find('[data-situacao="transita"]').findAll('svg')).toHaveLength(2);
    expect(telas()).toHaveLength(1);
    expect(telas()[0].style.pointerEvents).toBe('none');
    w.unmount();
    expect(telas()).toHaveLength(0);
  });

  it('quem não transitou vê o emoji triste e o motivo, sem festejo', async () => {
    const w = montar({ situacao: 'nao_transita', motivos: ['Mais de 2 negativas.'] });
    await flushPromises();
    expect(texto(w)).toContain('Oops, você não transitou.');
    expect(texto(w)).toContain('Mais de 2 negativas.');
    expect(w.find('[data-situacao="nao_transita"] svg').exists()).toBe(true);
    expect(telas()).toHaveLength(0);
    w.unmount();
  });

  it('pendente não é uma coisa nem outra: diz que ainda não está decidida', async () => {
    const w = montar({ situacao: 'pendente', motivos: ['Há disciplinas sem nota final.'] });
    await flushPromises();
    expect(texto(w)).toContain('A sua situação ainda não está decidida');
    expect(texto(w)).not.toMatch(/transitou|Parabéns|Oops/);
    expect(telas()).toHaveLength(0);
    w.unmount();
  });

  it('à espera do conselho de notas, o aviso é neutro: não fala de notas em falta nem de negativas', async () => {
    const w = montar({ situacao: 'pendente', motivos: ['O resultado sai depois do conselho de notas.'], aguarda: 'conselho' });
    await flushPromises();
    expect(w.find('h2').text()).toBe('A sua situação ainda não está decidida');
    expect(texto(w.find('p'))).toBe('O resultado sai depois do conselho de notas.');
    expect(w.find('[data-situacao="pendente"]').exists()).toBe(true);
    expect(telas()).toHaveLength(0);
    w.unmount();
  });

  it('ao encarregado fala-se do educando, pelo nome', async () => {
    const a = montar({ situacao: 'transita', motivos: [] }, { ehAluno: false });
    expect(texto(a)).toContain('Parabéns, Graça transitou!');
    const b = montar({ situacao: 'nao_transita', motivos: [] }, { ehAluno: false });
    expect(texto(b)).toContain('Oops, Graça não transitou.');
    const c = montar({ situacao: 'pendente', motivos: [] }, { ehAluno: false });
    expect(texto(c)).toContain('A situação de Graça ainda não está decidida');
    await flushPromises();
    for (const w of [a, b, c]) { expect(texto(w)).not.toContain('você'); w.unmount(); }
  });

  it('se a situação mudar com a página aberta, o festejo começa ou acaba', async () => {
    const w = montar({ situacao: 'pendente', motivos: [] });
    await w.setProps({ situacao: { situacao: 'transita', motivos: [] } });
    await flushPromises();
    expect(telas()).toHaveLength(1);
    await w.setProps({ situacao: { situacao: 'nao_transita', motivos: [] } });
    await flushPromises();
    expect(telas()).toHaveLength(0);
    w.unmount();
  });

  it('com «reduzir movimento» fica só o cartão, parado', async () => {
    menosMovimento = true;
    const w = montar({ situacao: 'transita', motivos: [] });
    await flushPromises();
    expect(texto(w)).toContain('Parabéns, você transitou!');
    expect(telas()).toHaveLength(0);
    w.unmount();
  });
});

describe('no Início do portal', () => {
  const resumo = (situacao) => ({
    aluno: { id: 'a1', nome: 'Graça Lukeny', numeroProcesso: 'P-1' },
    matricula: { turma: '7.ª A', turno: 'manha', anoLectivo: '2026/2027', escalaMaxima: 20, notaMinimaAprovacao: 10, directorTurma: 'Adão' },
    trimestresPublicados: [1, 2, 3], tipo: 'notas', classeDeExame: false, situacao,
    disciplinas: [{ sigla: 'LP', nome: 'Língua Portuguesa', trimestres: [12, 9, 14], alvo: null }],
    faltas: [], faltasLista: [], alertasFaltas: [], proximasProvas: [], financas: null, escola: { nome: 'Escola Teste' },
  });
  function montar(situacao) {
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'aluno', nome: 'X', turmasDirigidas: [] };
    const portal = usePortal();
    portal.escolhido = 'a1';
    portal.resumos = { a1: resumo(situacao) };
    return mount(PortalInicioView, { global: { stubs: { RouterLink: RouterLinkStub } } });
  }

  it('a situação vem antes de tudo o resto', async () => {
    const w = montar({ situacao: 'transita', motivos: [] });
    await flushPromises();
    const aviso = w.find('[data-situacao="transita"]').element;
    const numeros = w.find('.indicadores').element;
    expect(aviso.compareDocumentPosition(numeros) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    w.unmount();
  });

  it('antes de o 3.º trimestre ser publicado não há aviso; a ligação das notas diz «Ver a pauta»', async () => {
    const w = montar(null);
    await flushPromises();
    expect(w.find('[data-situacao]').exists()).toBe(false);
    expect(w.text()).toContain('Ver a pauta');
    expect(w.text()).not.toContain('Ver a tabela');
    w.unmount();
  });
});

describe('encarregado com mais de um educando', () => {
  const resumoDe = (id, nome, situacao) => ({
    aluno: { id, nome, numeroProcesso: `P-${id}` },
    matricula: { turma: '7.ª A', turno: 'manha', anoLectivo: '2026/2027', escalaMaxima: 20, notaMinimaAprovacao: 10, directorTurma: 'Adão' },
    trimestresPublicados: [1, 2, 3], tipo: 'notas', classeDeExame: false, situacao: { situacao, motivos: [] },
    disciplinas: [{ sigla: 'LP', nome: 'Língua Portuguesa', trimestres: [12, 9, 14], alvo: null }],
    faltas: [], faltasLista: [], alertasFaltas: [], proximasProvas: [], financas: null, escola: { nome: 'Escola Teste' },
  });
  const RESUMOS = {
    a1: resumoDe('a1', 'Graça Lukeny', 'transita'),
    a2: resumoDe('a2', 'Esperança Lukeny', 'transita'),
    a3: resumoDe('a3', 'Hélder Lukeny', 'nao_transita'),
  };

  it('ao trocar de educando, o nome e a situação do aviso são sempre os do educando mostrado', async () => {
    const antes = api.get.getMockImplementation();
    api.get.mockImplementation(async (url) => {
      if (url === '/portal/educandos') return Object.values(RESUMOS).map((r) => r.aluno);
      if (url === '/portal/avisos') return { naoLidos: 0, avisos: [] };
      return RESUMOS[/^\/portal\/alunos\/(\w+)$/.exec(url)?.[1]] ?? antes(url);
    });
    const Vazia = { template: '<i />' };
    const nomes = ['portal-notas', 'portal-faltas', 'portal-propinas', 'portal-provas', 'portal-quadro-honra'];
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/portal', component: PortalView,
      children: [{ path: '', name: 'portal', component: PortalInicioView }, ...nomes.map((name) => ({ path: name, name, component: Vazia }))] }] });
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'encarregado', nome: 'X', turmasDirigidas: [] };
    await router.push('/portal');
    const w = mount({ template: '<RouterView />' }, { global: { plugins: [router] } });
    try {
      await flushPromises();
      for (const [indice, frase] of [[0, 'Parabéns, Graça transitou!'], [1, 'Parabéns, Esperança transitou!'], [2, 'Oops, Hélder não transitou.'], [0, 'Parabéns, Graça transitou!']]) {
        await w.findAll('.educando')[indice].trigger('click');
        await flushPromises();
        expect(w.find('.cabecalho h2').text()).toBe(Object.values(RESUMOS)[indice].aluno.nome);
        expect(w.findAll('[data-situacao]')).toHaveLength(1);
        expect(texto(w.find('[data-situacao] h2'))).toBe(frase);
        // O festejo é o do educando que está no ecrã: nunca fica o do anterior
        expect(telas()).toHaveLength(frase.startsWith('Parabéns') ? 1 : 0);
      }
    } finally {
      w.unmount();
      api.get.mockImplementation(antes);
    }
  });
});

describe('festejo', () => {
  it('tem balões, fitas e papelinhos, dura uns segundos e acaba', () => {
    const f = criarFesta({ largura: 390, altura: 844 });
    for (const grupo of ['baloes', 'fitas', 'papeis']) expect(f[grupo].length, grupo).toBeGreaterThan(10);
    const { c, contas } = contextoFalso();
    let n = 0;
    while (avancarFesta(f, 1 / 30) && n < 1000) { if (n % 10 === 0) desenharFesta(c, f); n += 1; }
    expect(n / 30).toBeCloseTo(DURACAO, 0);
    expect(contas.fill).toBeGreaterThan(100);
    // Os balões sobem; as fitas caem
    expect(f.baloes.every((b) => b.vy < 0)).toBe(true);
    expect(f.fitas.every((p) => p.vy > 0)).toBe(true);
  });

  it('num ecrã de computador há mais peças do que num telemóvel', () => {
    const total = (largura) => { const f = criarFesta({ largura, altura: 800 }); return f.baloes.length + f.fitas.length + f.papeis.length; };
    expect(total(1280)).toBeGreaterThan(total(390));
  });

  it('no fim, a tela sai sozinha da página', () => {
    lancarFesta(null);
    expect(telas()).toHaveLength(1);
    for (let t = 0, i = 0; quadros.length && i < 1000; i += 1, t += 50) quadros.shift()(t);
    expect(telas()).toHaveLength(0);
  });

  it('num browser sem canvas não faz nada', () => {
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => null);
    expect(() => lancarFesta(null)()).not.toThrow();
    expect(telas()).toHaveLength(0);
  });
});
