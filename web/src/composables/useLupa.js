import { onBeforeUnmount, onMounted } from 'vue';

// A célula debaixo do cursor cresce e mostra o texto inteiro (RF128). Para nenhuma tapar outra, a coluna e a linha dela ficam
// maiores e as restantes cedem-lhe esse espaço: a soma é a mesma, e a tabela não muda de tamanho nem salta. As células da
// tabela ficam onde estavam; o que se mexe é o que está dentro delas (.celula), pelas distâncias que o CSS lê das variáveis
// --cima, --direita, --baixo e --esquerda. Com o dedo não há cursor: cresce a aula em que se toca (crescer).
const LARGURA = 1.22, ALTURA = 1.15;
const MENOR = 0.74;      // nenhuma faixa fica abaixo disto
const DEMORA = 140;      // ms do CSS (0.12s) e uma folga

/**
 * Dá mais tamanho a uma faixa (coluna ou linha) e tira-o às outras, a cada uma conforme o tamanho que tem. A soma não muda.
 * @param {number[]} tamanhos
 * @param {number} i  a que cresce
 * @param {number} quer  o tamanho que se pede; se as outras não chegarem para tanto, fica-se pelo que houver
 */
export function repartir(tamanhos, i, quer) {
  const outras = tamanhos.reduce((n, t, k) => (k === i ? n : n + t), 0);
  const mais = Math.min(Math.max(quer - tamanhos[i], 0), outras * (1 - MENOR));
  return tamanhos.map((t, k) => (k === i ? t + mais : t - (outras ? (mais * t) / outras : 0)));
}

/** Quanto se desvia o princípio e o fim de cada faixa: [[principio, fim]] */
export function desvios(antes, depois) {
  let soma = 0;
  return antes.map((t, k) => { const principio = soma; soma += depois[k] - t; return [principio, soma]; });
}

const px = (n) => `${Number(n.toFixed(2))}px`;
const VARIAVEIS = ['--cima', '--direita', '--baixo', '--esquerda', '--aperta'];

/**
 * @param {import('vue').Ref<HTMLElement|null>} raiz  o elemento com as tabelas; crescem as células td[data-lupa]
 * @param {() => boolean} [parada]  enquanto for verdade (a arrastar), as células ficam no tamanho normal
 * @returns {{ crescer: (celula: Element|null) => void }}  a célula que fica grande sem cursor (a aula em que se tocou), ou null
 */
export function useLupa(raiz, parada = () => false) {
  let pedido = 0, espera = 0, perto = null, presa = null, mexidas = [];

  /** As faixas da tabela de uma célula: as colunas são as da tabela inteira; as linhas, as do bloco dela. */
  function faixas(celula) {
    const linha = celula.parentElement, corpo = linha.parentElement, tabela = corpo.parentElement;
    const celulas = [...linha.cells].slice(1);
    return { tabela, corpo, linhas: [...corpo.rows], i: celulas.indexOf(celula), h: [...corpo.rows].indexOf(linha),
      larguras: celulas.map((c) => c.getBoundingClientRect().width), alturas: [...corpo.rows].map((r) => r.getBoundingClientRect().height) };
  }

  function soltar() {
    for (const e of mexidas) { for (const v of VARIAVEIS) e.style.removeProperty(v); e.style.removeProperty('transform'); e.classList.remove('perto'); }
    mexidas = [];
    perto = null;
  }
  /** As linhas voltam a ter a altura do que lá está, depois de as células voltarem ao sítio. */
  function largarAlturas() {
    clearTimeout(espera);
    espera = 0;
    raiz.value?.querySelectorAll('table.com-lupa').forEach((t) => { t.classList.remove('com-lupa'); for (const r of t.rows) r.style.removeProperty('height'); });
  }
  function limpar() {
    cancelAnimationFrame(pedido);
    pedido = 0;
    if (!perto) return;
    soltar();
    clearTimeout(espera);
    espera = setTimeout(largarAlturas, DEMORA);
  }

  /** A altura de que o texto inteiro precisa nesta largura. Mede-se numa cópia, para não mexer na animação da célula. */
  function alturaDoTexto(celula, largura) {
    const copia = celula.querySelector('.celula')?.cloneNode(true);
    if (!copia) return 0;
    Object.assign(copia.style, { visibility: 'hidden', width: `${largura}px`, height: 'auto' });
    copia.style.setProperty('--aperta', '0px');
    const jaEra = celula.classList.contains('perto');
    celula.classList.add('perto');
    celula.append(copia);
    const { height } = copia.getBoundingClientRect();
    copia.remove();
    if (!jaEra) celula.classList.remove('perto');
    return height;
  }

  function aplicar(celula) {
    if (celula === perto) return;
    clearTimeout(espera);
    if (perto && !perto.closest('table').contains(celula)) { soltar(); largarAlturas(); }
    const { tabela, corpo, linhas, i, h, larguras, alturas } = faixas(celula);
    if (!tabela.classList.contains('com-lupa')) {
      // As alturas ficam presas: dentro das células, o texto sai da conta da tabela
      const todas = [...tabela.rows].map((r) => [r, r.getBoundingClientRect().height]);
      for (const [r, altura] of todas) r.style.height = `${altura}px`;
      tabela.classList.add('com-lupa');
    }
    const novas = repartir(larguras, i, larguras[i] * LARGURA);
    const colunas = desvios(larguras, novas);
    const quer = Math.max(alturas[h] * ALTURA, alturaDoTexto(celula, novas[i]));
    soltar();
    perto = celula;
    celula.classList.add('perto');
    mexidas.push(celula);

    const alturasNovas = repartir(alturas, h, quer);
    const subidas = desvios(alturas, alturasNovas);

    const mudar = (e, estilos) => { for (const [nome, valor] of Object.entries(estilos)) e.style.setProperty(nome, valor); mexidas.push(e); };
    const meio = ([a, b]) => (a + b) / 2;
    for (const r of tabela.rows) {
      if (r.cells.length < 2) continue; // o título do período oposto
      const k = linhas.indexOf(r);
      const [cima, baixo] = k < 0 ? [0, 0] : subidas[k];
      const titulo = r.parentElement.tagName === 'THEAD';
      if (!titulo && k >= 0) mudar(r.cells[0], { transform: `translateY(${px(meio(subidas[k]))})` });
      [...r.cells].slice(1).forEach((c, n) => {
        if (titulo) mudar(c, { transform: `translateX(${px(meio(colunas[n]))})` });
        else mudar(c, { '--cima': px(cima), '--baixo': px(-baixo), '--esquerda': px(colunas[n][0]), '--direita': px(-colunas[n][1]), '--aperta': px(Math.max(0, larguras[n] - novas[n])) });
      });
    }
    const cabeca = corpo.previousElementSibling?.querySelector('tr:last-child')?.cells[i + 1];
    if (cabeca) { cabeca.classList.add('perto'); mexidas.push(cabeca); }
  }

  /** A célula onde está o cursor, pelos sítios de sempre: as que se afastaram não fogem dele. */
  function debaixo(x, y) {
    return [...raiz.value.querySelectorAll('td[data-lupa]')].find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }) ?? null;
  }
  function medir(x, y) {
    pedido = 0;
    const celula = raiz.value && !parada() ? debaixo(x, y) ?? presa : null;
    if (celula?.isConnected) aplicar(celula); else limpar();
  }

  function mexer(e) {
    if (e.pointerType === 'touch') return;
    if (parada()) { limpar(); return; }
    cancelAnimationFrame(pedido);
    pedido = requestAnimationFrame(() => medir(e.clientX, e.clientY));
  }
  const sair = () => { cancelAnimationFrame(pedido); if (presa?.isConnected && !parada()) aplicar(presa); else limpar(); };
  const refazer = () => { limpar(); largarAlturas(); };

  let ouvinte = null;
  // Quem pede menos movimento no aparelho fica com a tabela quieta
  const quieta = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  onMounted(() => {
    if (quieta()) return;
    ouvinte = raiz.value;
    ouvinte?.addEventListener('pointermove', mexer);
    ouvinte?.addEventListener('pointerleave', sair);
    window.addEventListener('resize', refazer);
  });
  onBeforeUnmount(() => {
    ouvinte?.removeEventListener('pointermove', mexer);
    ouvinte?.removeEventListener('pointerleave', sair);
    window.removeEventListener('resize', refazer);
    cancelAnimationFrame(pedido);
    clearTimeout(espera);
  });

  return {
    crescer(celula) {
      presa = quieta() ? null : celula;
      if (presa && !parada()) aplicar(presa); else if (!celula) limpar();
    },
  };
}
