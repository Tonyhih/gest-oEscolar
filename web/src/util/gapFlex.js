// O «gap» em flex só existe no Chrome 84 e no Safari 14.1 em diante; no Chrome 64–83 e no iOS 12 a 14.0 os botões e
// as etiquetas ficavam colados. Nesses browsers, a classe sem-gap-flex no <html> liga as margens equivalentes
// (src/gapFlex.css para as classes do Bootstrap, gap-flex.js no build para o CSS próprio). O CSS não vê o texto solto
// (por exemplo um ícone seguido de texto, no menu e nos botões): ligarTextoSemGap dá a margem ao elemento ao lado.

/** O browser aplica «gap» a um elemento flex? (o mesmo teste que o Modernizr) */
export function temGapFlex(doc = document) {
  const caixa = doc.createElement('div');
  caixa.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
  caixa.appendChild(doc.createElement('div'));
  caixa.appendChild(doc.createElement('div'));
  doc.documentElement.appendChild(caixa);
  const tem = caixa.scrollHeight === 1;
  caixa.remove();
  return tem;
}

const tocados = new WeakMap();
const zero = (v) => !v || /^0(px)?$/.test(v);

/** Num elemento flex com gap, dá a margem do gap aos elementos encostados a texto solto. */
export function tratarTextoSolto(pai, estilo = (e) => getComputedStyle(e)) {
  if (!pai || pai.nodeType !== 1) return;
  // Desfaz o que se fez antes neste elemento (o texto pode ter mudado ou desaparecido)
  for (const filho of pai.children) {
    const antes = tocados.get(filho);
    if (antes) { filho.style.marginLeft = antes.esq; filho.style.marginRight = antes.dir; filho.style.marginTop = antes.cima; filho.style.marginBottom = antes.baixo; tocados.delete(filho); }
  }
  const cs = estilo(pai);
  if (!/flex/.test(cs.display)) return;
  const coluna = cs.flexDirection.indexOf('column') === 0;
  const gap = cs.getPropertyValue(coluna ? '--gap-flex-linha' : '--gap-flex-coluna').trim();
  if (zero(gap)) return;
  const itens = Array.prototype.filter.call(pai.childNodes, (n) => n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim()));
  const marcar = (el, lado) => {
    if (!tocados.has(el)) tocados.set(el, { esq: el.style.marginLeft, dir: el.style.marginRight, cima: el.style.marginTop, baixo: el.style.marginBottom });
    el.style[lado] = gap;
  };
  itens.forEach((n, i) => {
    if (n.nodeType !== 3) return;
    const antes = itens[i - 1];
    const depois = itens[i + 1];
    // O elemento antes do texto leva a margem do lado do texto
    if (antes && antes.nodeType === 1) marcar(antes, coluna ? 'marginBottom' : 'marginRight');
    // O elemento depois do texto: o CSS só lhe dá a margem se houver outro elemento antes dele (* + *)
    if (depois && depois.nodeType === 1 && !depois.previousElementSibling) marcar(depois, coluna ? 'marginTop' : 'marginLeft');
  });
}

/** Trata os elementos com texto solto já na página e os que aparecerem depois. */
export function ligarTextoSemGap(doc = document) {
  const pendentes = new Set();
  const juntarTextos = (raiz) => {
    if (raiz.nodeType === 3) { if (raiz.parentNode) pendentes.add(raiz.parentNode); return; }
    if (raiz.nodeType !== 1) return;
    const w = doc.createTreeWalker(raiz, 4 /* NodeFilter.SHOW_TEXT */);
    for (let t = w.nextNode(); t; t = w.nextNode()) if (t.textContent.trim()) pendentes.add(t.parentNode);
  };
  const tratarPendentes = () => { pendentes.forEach((p) => tratarTextoSolto(p)); pendentes.clear(); };
  juntarTextos(doc.body);
  tratarPendentes();
  let marcado = false;
  new MutationObserver((mudancas) => {
    for (const m of mudancas) {
      if (m.type === 'characterData') { if (m.target.parentNode) pendentes.add(m.target.parentNode); continue; }
      pendentes.add(m.target);
      m.addedNodes.forEach(juntarTextos);
    }
    if (!marcado) { marcado = true; requestAnimationFrame(() => { marcado = false; tratarPendentes(); }); }
  }).observe(doc.body, { childList: true, subtree: true, characterData: true });
}

/** Marca o <html> com sem-gap-flex quando o browser não aplica «gap» em flex, e trata o texto solto. */
export function marcarFaltaDeGapFlex(doc = document) {
  const falta = !temGapFlex(doc);
  doc.documentElement.classList.toggle('sem-gap-flex', falta);
  if (falta) {
    if (doc.body) ligarTextoSemGap(doc);
    else doc.addEventListener('DOMContentLoaded', () => ligarTextoSemGap(doc));
  }
  return falta;
}
