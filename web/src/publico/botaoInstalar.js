// Botão «Instalar PJschool» da página inicial pública (index.html, sem Vue).
// No Android e no computador (Chrome, Edge) o navegador oferece o pedido de instalação (beforeinstallprompt,
// apanhado em util/instalacao.js): o botão abre-o e a aplicação fica no ecrã principal com um toque.
// No iPhone e no iPad a Apple não deixa instalar a partir de um botão: o botão leva aos passos de
// «Adicionar ao ecrã principal» e realça os do iPhone. Já instalada, a secção diz isso e os botões saem.

import { estadoInstalacao, aoMudarInstalacao, pedidoUsado } from '@/util/instalacao.js';

/** Sistema do aparelho: o iPadOS recente diz-se «Macintosh», mas tem ecrã táctil. */
export function sistemaPublico(nav = globalThis.navigator) {
  const ua = nav?.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (nav?.maxTouchPoints ?? 0) > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'computador';
}

/**
 * Liga os botões [data-instalar] e a secção #instalar da página pública.
 * Devolve uma função que desliga (para os testes).
 */
export function ligarBotaoInstalar(documento = globalThis.document, nav = globalThis.navigator) {
  const seccao = documento.getElementById('instalar');
  const botoes = [...documento.querySelectorAll('[data-instalar]')];
  if (!seccao || botoes.length === 0) return () => {};
  const sistema = sistemaPublico(nav);
  const jaInstalada = seccao.querySelector('[data-instalar-feito]');
  seccao.dataset.sistema = sistema;
  // O passo deste aparelho fica realçado (e em primeiro lugar) na lista
  const passo = seccao.querySelector(`[data-passo="${sistema}"]`);
  if (passo) { passo.classList.add('pi-passo-este'); passo.parentElement.prepend(passo); }

  function mostrar({ pedido, instalada }) {
    for (const b of botoes) {
      // O botão do topo aparece sempre (abre o pedido ou leva aos passos); o da secção só quando o pedido existe
      const naSeccao = seccao.contains(b);
      b.hidden = instalada || (naSeccao && !pedido);
    }
    if (jaInstalada) jaInstalada.hidden = !instalada;
  }

  async function aoClicar(e) {
    const { pedido } = estadoInstalacao();
    if (pedido) {
      e.preventDefault();
      pedido.prompt();
      const escolha = await pedido.userChoice.catch(() => ({ outcome: 'dismissed' }));
      pedidoUsado(escolha.outcome === 'accepted');
      return;
    }
    // Sem pedido do navegador (iPhone, Firefox, ou pedido já recusado): mostra os passos
    seccao.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  for (const b of botoes) b.addEventListener('click', aoClicar);
  const desligar = aoMudarInstalacao(mostrar);
  mostrar(estadoInstalacao());
  return () => {
    desligar();
    for (const b of botoes) b.removeEventListener('click', aoClicar);
  };
}
