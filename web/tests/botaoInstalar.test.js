import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apanharInstalacao, estadoInstalacao, pedidoUsado } from '@/util/instalacao.js';
import { ligarBotaoInstalar, sistemaPublico } from '@/publico/botaoInstalar.js';

// Botão «Instalar PJschool» da página inicial pública (index.html)
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const corpo = new DOMParser().parseFromString(html, 'text/html').getElementById('pagina-inicial').outerHTML;

const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', maxTouchPoints: 5 };
const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A145F) Chrome/131.0 Mobile Safari/537.36', maxTouchPoints: 5 };
const COMPUTADOR = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36', maxTouchPoints: 0 };

/** Um falso pedido do navegador (beforeinstallprompt) com a escolha dada. */
function pedidoFalso(outcome = 'accepted') {
  const e = new Event('beforeinstallprompt');
  e.prompt = vi.fn();
  e.userChoice = Promise.resolve({ outcome });
  return e;
}

let desligar = () => {};
beforeEach(() => {
  document.body.innerHTML = corpo;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { desligar(); pedidoUsado(false); });

const botoes = () => [...document.querySelectorAll('[data-instalar]')];
const doTopo = () => document.querySelector('.pi-heroi [data-instalar]');
const daSeccao = () => document.querySelector('#instalar [data-instalar]');

describe('Página inicial: secção «Instalar» sem JavaScript', () => {
  it('tem os passos do Android, do iPhone e do computador, e os botões começam escondidos', () => {
    const passos = [...document.querySelectorAll('#instalar [data-passo]')].map((li) => li.dataset.passo);
    expect(passos).toEqual(['android', 'ios', 'computador']);
    expect(botoes()).toHaveLength(2);
    for (const b of botoes()) {
      expect(b.hidden).toBe(true);
      expect(b.textContent).toBe('Instalar PJschool');
    }
  });
});

describe('sistemaPublico', () => {
  it('reconhece iPhone, iPad (que se diz Macintosh), Android e computador', () => {
    expect(sistemaPublico(IPHONE)).toBe('ios');
    expect(sistemaPublico({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 5 })).toBe('ios');
    expect(sistemaPublico({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 0 })).toBe('computador');
    expect(sistemaPublico(ANDROID)).toBe('android');
    expect(sistemaPublico(COMPUTADOR)).toBe('computador');
  });
});

describe('Botão «Instalar PJschool»', () => {
  it('Android com pedido do navegador: os dois botões aparecem e um toque abre o pedido', async () => {
    apanharInstalacao(window);
    desligar = ligarBotaoInstalar(document, ANDROID);
    const pedido = pedidoFalso('accepted');
    window.dispatchEvent(pedido);
    expect(doTopo().hidden).toBe(false);
    expect(daSeccao().hidden).toBe(false);
    doTopo().click();
    expect(pedido.prompt).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(estadoInstalacao().instalada).toBe(true));
    // Instalada: os botões saem e a secção diz que já está instalada
    for (const b of botoes()) expect(b.hidden).toBe(true);
    expect(document.querySelector('[data-instalar-feito]').hidden).toBe(false);
  });

  it('pedido recusado: o botão do topo fica e passa a levar aos passos', async () => {
    apanharInstalacao(window);
    desligar = ligarBotaoInstalar(document, ANDROID);
    const pedido = pedidoFalso('dismissed');
    window.dispatchEvent(pedido);
    daSeccao().click();
    await vi.waitFor(() => expect(estadoInstalacao().pedido).toBe(null));
    expect(estadoInstalacao().instalada).toBe(false);
    expect(doTopo().hidden).toBe(false);
    expect(daSeccao().hidden).toBe(true);
    doTopo().click();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(pedido.prompt).toHaveBeenCalledOnce();
  });

  it('iPhone: o botão do topo leva aos passos e os do iPhone ficam realçados e em primeiro', () => {
    desligar = ligarBotaoInstalar(document, IPHONE);
    expect(doTopo().hidden).toBe(false);
    expect(daSeccao().hidden).toBe(true);
    const primeiro = document.querySelector('#instalar [data-passo]');
    expect(primeiro.dataset.passo).toBe('ios');
    expect(primeiro.classList.contains('pi-passo-este')).toBe(true);
    doTopo().click();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();
  });

  it('sem a secção na página (outras páginas) não faz nada', () => {
    document.body.innerHTML = '<main></main>';
    expect(() => ligarBotaoInstalar(document, ANDROID)()).not.toThrow();
  });
});
