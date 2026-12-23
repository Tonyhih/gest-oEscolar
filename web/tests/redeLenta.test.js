import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';
import { JSDOM } from 'jsdom';
import { api, configurarCliente, chaveConsulta, ESPERA } from '@/api/cliente.js';
import { esquecerRedeLenta, ligacao } from '@/offline/estado.js';
import * as armazem from '@/offline/armazem.js';
import { sincronizar } from '@/offline/fila.js';
import { abrirArmazem, CHAVE_ENVIO, enviarFilaGuardada } from '@/offline/envioFila.js';
import { faltamFuncoes, pareceBrowserAntigo, prepararBrowser } from '@/util/compatibilidade.js';

const raiz = join(__dirname, '..');
const tokenDe = (sub) => `x.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.y`;
configurarCliente({ token: () => tokenDe('u1'), sessaoInvalida: () => {} });
const resposta = (corpo, status = 200) => ({ ok: status < 400, status, json: async () => corpo });
const depois = (ms, valor) => new Promise((ok) => setTimeout(() => ok(valor), ms));
const esperar = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const ESPERA_ORIGINAL = { ...ESPERA };

beforeEach(async () => {
  await armazem.apagarUtilizador('u1');
  Object.assign(ligacao, { semLigacao: false, dadosDe: null, pendentes: 0, comErro: 0, lenta: false, novosDados: false, aPreparar: false });
  Object.assign(ESPERA, { guardado: 40, consulta: 400, registo: 80 });
  vi.restoreAllMocks();
});
afterEach(() => Object.assign(ESPERA, ESPERA_ORIGINAL));

describe('rede lenta: a página não fica à espera', () => {
  it('com dados guardados, mostra-os logo, guarda a resposta quando chega e oferece «Actualizar»', async () => {
    await armazem.guardarResposta('u1', '/turmas', [{ id: 'velha' }]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => depois(150, resposta([{ id: 'nova' }])));
    const inicio = Date.now();
    expect(await api.get('/turmas')).toEqual([{ id: 'velha' }]);
    expect(Date.now() - inicio).toBeLessThan(140);
    expect(ligacao).toMatchObject({ lenta: true, novosDados: false });
    await esperar(200);
    expect(ligacao.novosDados).toBe(true);
    expect((await armazem.lerResposta('u1', '/turmas')).dados).toEqual([{ id: 'nova' }]);
    esquecerRedeLenta();
    expect(ligacao).toMatchObject({ lenta: false, novosDados: false, dadosDe: null });
  });

  it('sem nada guardado, espera pela rede', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => depois(120, resposta([{ id: 'nova' }])));
    expect(await api.get('/turmas/t9')).toEqual([{ id: 'nova' }]);
    expect(ligacao.lenta).toBe(false);
  });

  it('a preparar o aparelho, espera sempre pela rede (para guardar os dados actuais)', async () => {
    await armazem.guardarResposta('u1', '/turmas', [{ id: 'velha' }]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => depois(120, resposta([{ id: 'nova' }])));
    ligacao.aPreparar = true;
    expect(await api.get('/turmas')).toEqual([{ id: 'nova' }]);
  });

  it('a rede não responde nunca: ao fim do limite, os dados guardados (com o aviso «Sem internet»)', async () => {
    await armazem.guardarResposta('u1', chaveConsulta('/alunos', { pagina: 1 }), { dados: [] });
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    ESPERA.guardado = 10_000; // só conta o limite da consulta
    expect(await api.get('/alunos', { pagina: 1 })).toEqual({ dados: [] });
    expect(ligacao.semLigacao).toBe(true);
  });
});

describe('um registo sem resposta fica na fila com a mesma chave de envio', () => {
  it('se o servidor afinal o gravou, o reenvio é reconhecido (Idempotency-Key igual) e não duplica', async () => {
    const chaves = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, o) => {
      chaves.push(o.headers['Idempotency-Key']);
      // O primeiro envio chega ao servidor, mas a resposta perde-se (a rede não responde a tempo)
      return chaves.length === 1 ? new Promise(() => {}) : Promise.resolve(resposta({ id: 'p1' }, 201));
    });
    await expect(api.post('/alunos/a1/pagamentos', { cobrancas: ['c1'] })).rejects.toMatchObject({ codigo: 'PENDENTE' });
    const [item] = await armazem.filaDe('u1');
    expect(item.id).toBe(chaves[0]);
    expect(await sincronizar()).toBe(1);
    expect(chaves).toEqual([chaves[0], chaves[0]]);
  });
});

describe('segurança: o token para o envio em segundo plano só fica enquanto há registos por enviar', () => {
  it('a aplicação apaga-o quando a fila fica vazia', async () => {
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'tok', base: 'https://api.test/api/v1' });
    await armazem.porNaFila({ id: 'k1', uid: 'u1', metodo: 'POST', caminho: '/x', corpo: {}, criadoEm: 1, estado: 'pendente' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(resposta({}, 201));
    expect(await sincronizar()).toBe(1);
    expect(await armazem.lerResposta('u1', CHAVE_ENVIO)).toBeUndefined();
  });

  it('o service worker também, depois de enviar tudo', async () => {
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'tok', base: 'https://api.test/api/v1' });
    await armazem.porNaFila({ id: 'k2', uid: 'u1', metodo: 'POST', caminho: '/x', corpo: {}, criadoEm: 1, estado: 'pendente' });
    const bd = await abrirArmazem(indexedDB);
    expect(await enviarFilaGuardada(bd, async () => resposta({}, 201))).toBe(1);
    bd.close();
    expect(await armazem.lerResposta('u1', CHAVE_ENVIO)).toBeUndefined();
  });

  it('dados guardados há mais de 30 dias saem do aparelho', async () => {
    await armazem.guardarResposta('u1', '/turmas', []);
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'tok' });
    await armazem.apagarRespostasAntigas('u1', Date.now() + armazem.VALIDADE_RESPOSTAS + 1000);
    expect(await armazem.lerResposta('u1', '/turmas')).toBeUndefined();
    expect(await armazem.lerResposta('u1', CHAVE_ENVIO)).toBeTruthy();
  });
});

describe('browsers antigos', () => {
  it('os scripts em linha do index.html são ES5 (um erro de sintaxe deixava a página em branco num telemóvel antigo)', () => {
    const doc = new JSDOM(readFileSync(join(raiz, 'index.html'), 'utf8')).window.document;
    const scripts = [...doc.querySelectorAll('script:not([src]):not([type])')];
    expect(scripts.length).toBeGreaterThanOrEqual(4);
    for (const s of scripts) expect(() => parse(s.textContent, { ecmaVersion: 5 }), s.textContent.slice(0, 60)).not.toThrow();
    expect(doc.querySelector('#browser-antigo[hidden]')).toBeTruthy();
    expect(doc.querySelector('script[nomodule]').textContent).toContain('pjschoolBrowserAntigo');
  });

  it('o build converte o código para o Chrome 64 e o iOS 12', () => {
    const config = readFileSync(join(raiz, 'vite.config.js'), 'utf8');
    expect(config).toMatch(/ALVOS = \['chrome64', 'safari12', 'firefox67', 'edge79'\]/);
    expect(config).toMatch(/target: ALVOS/);
  });

  it('os polyfills só se carregam quando falta alguma função', async () => {
    expect(faltamFuncoes(globalThis)).toBe(false);
    const antigo = { Array, String, Object: { ...Object, hasOwn: undefined }, Promise, queueMicrotask };
    expect(faltamFuncoes(antigo)).toBe(true);
    const carregar = vi.fn().mockResolvedValue();
    await prepararBrowser(carregar);
    expect(carregar).not.toHaveBeenCalled();
  });

  it('os polyfills cobrem o que o detector procura', () => {
    const polyfills = readFileSync(join(raiz, 'src/polyfills.js'), 'utf8');
    for (const m of ['array/at', 'array/to-sorted', 'object/has-own', 'object/group-by', 'string/replace-all', 'promise/all-settled']) {
      expect(polyfills).toContain(`core-js/actual/${m}`);
    }
  });

  it('o aviso de browser antigo aparece com erros de código, não com falta de rede', () => {
    expect(pareceBrowserAntigo(new SyntaxError('Unexpected token'))).toBe(true);
    expect(pareceBrowserAntigo(new TypeError('e.at is not a function'))).toBe(true);
    expect(pareceBrowserAntigo(new TypeError('Failed to fetch dynamically imported module'))).toBe(false);
    expect(pareceBrowserAntigo(null)).toBe(false);
  });
});
