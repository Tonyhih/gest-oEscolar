// Revisão do modo sem internet e dos aparelhos antigos: as correcções que saíram dela (docs/07-funcionalidades.md).
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { api, configurarCliente, ESPERA, LIMITE_FILA } from '@/api/cliente.js';
import { ligacao, refazerPagina, vigiarPorGravar, marcarRedeLenta } from '@/offline/estado.js';
import * as armazem from '@/offline/armazem.js';
import { esperaDepoisDe } from '@/offline/fila.js';
import { ComandoOffline } from '@/offline/comandos.js';
import { abrirArmazem, CHAVE_ENVIO, enviarFilaGuardada } from '@/offline/envioFila.js';

const tokenDe = (sub) => `x.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.y`;
const resposta = (corpo, status = 200) => ({ ok: status < 400, status, json: async () => corpo });
const depois = (ms, valor) => new Promise((ok) => setTimeout(() => ok(valor), ms));
const esperar = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const ESPERA_ORIGINAL = { ...ESPERA };
const semRede = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(async () => {
  configurarCliente({ token: () => tokenDe('u1'), sessaoInvalida: () => {} });
  await armazem.apagarUtilizador('u1');
  await armazem.apagarUtilizador('u2');
  Object.assign(ligacao, {
    semLigacao: false, dadosDe: null, pendentes: 0, comErro: 0, lenta: false, novosDados: false, aPreparar: false,
    lentaDesde: null, recentesDesde: null, recentesAte: 0,
  });
  Object.assign(ESPERA, { guardado: 40, consulta: 400, registo: 80 });
  vi.restoreAllMocks();
});
afterEach(() => Object.assign(ESPERA, ESPERA_ORIGINAL));

describe('sessão expirada: os dados consultados saem do aparelho, os registos por enviar ficam', () => {
  it('limpar() apaga as respostas e o token do envio, e mantém a fila', async () => {
    localStorage.setItem('gestao-escolar.token', JSON.stringify({ token: tokenDe('u1'), em: Date.now() }));
    await armazem.guardarResposta('u1', '/turmas', [{ id: 't1' }]);
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'tok' });
    await armazem.porNaFila({ id: 'k1', uid: 'u1', metodo: 'POST', caminho: '/pagamentos', criadoEm: 1 });
    const { useAutenticacao } = await import('@/stores/autenticacao.js');
    setActivePinia(createPinia());
    const auth = useAutenticacao();
    auth.token = tokenDe('u1');
    auth.limpar();
    await esperar(50);
    expect(await armazem.lerResposta('u1', '/turmas')).toBeUndefined();
    expect(await armazem.lerResposta('u1', CHAVE_ENVIO)).toBeUndefined();
    expect((await armazem.filaDe('u1')).map((i) => i.id)).toEqual(['k1']);
  });

  it('o service worker com a sessão acabada (401): esquece o token, guarda os registos e não volta a tentar', async () => {
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'velho', base: 'https://x.test/api/v1' });
    await armazem.porNaFila({ id: 'k1', uid: 'u1', metodo: 'POST', caminho: '/pagamentos', corpo: {}, criadoEm: 1 });
    const bd = await abrirArmazem(indexedDB);
    expect(await enviarFilaGuardada(bd, async () => resposta({ codigo: 'SESSAO_INVALIDA' }, 401))).toBe(0);
    bd.close();
    expect(await armazem.lerResposta('u1', CHAVE_ENVIO)).toBeUndefined();
    expect(await armazem.filaDe('u1')).toHaveLength(1);
  });

  it('o service worker com duas contas: a que enviou tudo esquece o token, a que ficou para depois guarda-o', async () => {
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'a', base: 'https://x.test/api/v1' });
    await armazem.guardarResposta('u2', CHAVE_ENVIO, { token: 'b', base: 'https://x.test/api/v1' });
    await armazem.porNaFila({ id: 'k1', uid: 'u1', metodo: 'POST', caminho: '/pagamentos', corpo: {}, criadoEm: 1 });
    await armazem.porNaFila({ id: 'k2', uid: 'u2', metodo: 'POST', caminho: '/pagamentos', corpo: {}, criadoEm: 2 });
    const bd = await abrirArmazem(indexedDB);
    await expect(enviarFilaGuardada(bd, async (url, o) => (o.headers.Authorization === 'Bearer a' ? resposta({}, 503) : resposta({}, 201))))
      .rejects.toThrow(/volta a tentar/);
    bd.close();
    expect(await armazem.lerResposta('u1', CHAVE_ENVIO)).toBeTruthy();
    expect(await armazem.lerResposta('u2', CHAVE_ENVIO)).toBeUndefined();
  });
});

describe('envios com rede fraca', () => {
  it('as tentativas automáticas espaçam-se: 30 s, 1 min, 2 min… até 15 min', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(esperaDepoisDe)).toEqual([30_000, 30_000, 60_000, 120_000, 240_000, 480_000, 900_000, 900_000]);
  });

  it('um envio grande (Excel, logótipo) não fica na fila sem rede: avisa logo', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    const grande = { ficheiro: 'x'.repeat(LIMITE_FILA + 10) };
    await expect(api.post('/utilizadores/importar', grande)).rejects.toMatchObject({ codigo: 'SEM_LIGACAO', message: expect.stringMatching(/grande/) });
    expect(await armazem.filaDe('u1')).toEqual([]);
    // Um registo pequeno continua a ficar na fila
    await expect(api.post('/pagamentos', { valor: 1 })).rejects.toMatchObject({ codigo: 'PENDENTE' });
    expect(await armazem.filaDe('u1')).toHaveLength(1);
  });
});

describe('faltas de uma aula na fila', () => {
  const caminho = '/turmas/t1/disciplinas/d1/faltas';
  it('a gravação mais recente da mesma aula substitui a anterior (não chega primeiro a antiga)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await api.put(caminho, ['m1'], { data: '2026-12-10', versao: '2026-12-10T08:00:00.000Z' }).catch(() => {});
    await api.put(caminho, ['m1', 'm2'], { data: '2026-12-10', versao: '2026-12-10T08:00:00.000Z' }).catch(() => {});
    await api.put(caminho, ['m3'], { data: '2026-12-11' }).catch(() => {});
    const fila = await armazem.filaDe('u1');
    expect(fila.map((i) => [i.query.data, i.corpo])).toEqual([['2026-12-10', ['m1', 'm2']], ['2026-12-11', ['m3']]]);
  });

  it('recusadas por conflito de versão, a pessoa pode gravar por cima (sem a versão)', () => {
    const c = ComandoOffline.doRegisto({ id: 'k', uid: 'u1', metodo: 'PUT', caminho, query: { data: '2026-12-10', versao: 'v' }, corpo: [], criadoEm: 1 })
      .recusar({ message: 'Alteradas', codigo: 'CONFLITO_VERSAO' });
    expect(c.podeGravarPorCima).toBe(true);
    expect(c.semVersao().query).toEqual({ data: '2026-12-10' });
  });
});

describe('rede lenta', () => {
  it('a seguir ao primeiro pedido lento, os outros da página mostram logo o que está guardado', async () => {
    await armazem.guardarResposta('u1', '/anos-lectivos', [1]);
    await armazem.guardarResposta('u1', '/turmas', [2]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => depois(300, resposta(['novo'])));
    const inicio = Date.now();
    expect(await api.get('/anos-lectivos')).toEqual([1]);
    expect(await api.get('/turmas')).toEqual([2]);
    expect(Date.now() - inicio).toBeLessThan(80 + 30);
  });

  it('pagamentos e dívidas esperam pela rede (não se mostra uma propina paga como em dívida)', async () => {
    await armazem.guardarResposta('u1', '/financas/dividas', ['velha']);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => depois(120, resposta(['actual'])));
    expect(await api.get('/financas/dividas')).toEqual(['actual']);
    expect(ligacao.lenta).toBe(false);
  });

  it('«Actualizar» refaz a página com o que chegou, sem esperar; com alterações por gravar, pergunta antes', async () => {
    marcarRedeLenta(Date.now() - 60_000);
    const parar = vigiarPorGravar(() => true);
    expect(refazerPagina(() => false)).toBe(false);
    expect(ligacao.lenta).toBe(true);
    const antes = ligacao.refazer;
    expect(refazerPagina(() => true)).toBe(true);
    parar();
    expect(ligacao).toMatchObject({ lenta: false, refazer: antes + 1 });
    // A resposta que chegou durante a rede lenta serve já, sem os 40 ms de espera nem a rede
    await armazem.guardarResposta('u1', '/turmas', ['chegou']);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => depois(300, resposta(['mais nova'])));
    const inicio = Date.now();
    expect(await api.get('/turmas')).toEqual(['chegou']);
    expect(Date.now() - inicio).toBeLessThan(30);
  });
});
