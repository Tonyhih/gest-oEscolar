// Alternativa ao «gap» em flex para o Chrome 64–83 e o iOS 12 a 14.0 (ver src/util/gapFlex.js): no build, cada regra
// do CSS próprio que deixa um elemento flex com «gap» ganha uma regra com margens equivalentes, só para
// html.sem-gap-flex. Exemplo: `.botoes { display: flex; gap: .5rem }` dá `.sem-gap-flex .botoes > * + * { margin-left: .5rem }`.
// O display, a direcção e o gap de um selector juntam-se como na cascata: as regras sem @media valem sempre e as de
// dentro de um @media somam-se a elas. Num @media que muda a direcção, a margem do outro eixo volta a 0.
// As variáveis levam um valor por omissão (var(--gap-pai, 0px)): a página inicial pública não carrega src/gapFlex.css,
// onde estão a 0 em todos os elementos, e sem ele o calc() seria inválido.
// Verificação: e2e/aparelhos.cjs (browser sem «gap» em flex) e tests/gapFlex.test.js.

const PROPS = /^(display|flex-direction|flex-wrap|flex-flow|gap|row-gap|column-gap)$/;
// Propriedades que dão ao elemento uma caixa visível: aí a compensação (margem negativa) deslocaria a própria caixa
const CAIXA = /^(background(-color|-image)?|border(-(top|right|bottom|left))?(-width)?|box-shadow)$/;

function contexto(regra) {
  const partes = [];
  for (let p = regra.parent; p && p.type !== 'root'; p = p.parent) {
    if (p.type === 'atrule') partes.unshift(`@${p.name} ${p.params}`);
  }
  return partes.join(' ');
}

function dentroDeKeyframes(regra) {
  for (let p = regra.parent; p; p = p.parent) if (p.type === 'atrule' && /keyframes$/i.test(p.name)) return true;
  return false;
}

const UTILITARIOS_FLEX = ['.d-flex', '.d-inline-flex', '.d-sm-flex', '.d-md-flex', '.d-lg-flex', '.d-xl-flex', '.hstack'];

const zero = (x) => !x || /^0(px|rem|em|%)?$/.test(x) || x === 'normal';

/** Junta ao estado as declarações da regra (display, direcção, quebra de linha, gap). */
function somar(estado, regra) {
  const e = { ...estado };
  regra.each((d) => {
    if (d.type !== 'decl') return;
    const v = d.value.trim();
    if (CAIXA.test(d.prop) && !/^(none|0|0px|transparent|inherit|initial|unset)$/.test(v)) e.caixa = true;
    if (!PROPS.test(d.prop)) return;
    // display: none só esconde: noutra regra (de outro selector) o elemento volta a aparecer como estava
    if (d.prop === 'display' && v !== 'none') e.flex = /^(inline-)?flex$/.test(v);
    if (d.prop === 'flex-direction') e.coluna = v.startsWith('column');
    if (d.prop === 'flex-wrap') e.quebra = v !== 'nowrap';
    if (d.prop === 'flex-flow') { e.coluna = /column/.test(v); e.quebra = /wrap/.test(v) && !/nowrap/.test(v); }
    if (d.prop === 'gap') { const [a, b] = v.split(/\s+(?![^(]*\))/); e.linha = a; e.colunaGap = b ?? a; }
    if (d.prop === 'row-gap') e.linha = v;
    if (d.prop === 'column-gap') e.colunaGap = v;
  });
  return e;
}

/** As margens que fazem as vezes do gap, para um estado. */
function margens(e) {
  const m = { filhoEsq: '0', filhoTopo: '0', quebra: null };
  if (!e.flex) return m;
  if (e.coluna) { if (!zero(e.linha)) m.filhoTopo = e.linha; return m; }
  if (!zero(e.colunaGap)) m.filhoEsq = e.colunaGap;
  if (e.quebra && !zero(e.linha)) m.quebra = e.linha;
  return m;
}

const MARGEM = /^margin(-left|-top)?$/;

/** A margem esquerda e a de cima que uma regra declara («margin-left», «margin-top» ou «margin»). */
function margensProprias(regra) {
  const m = {};
  regra.each((d) => {
    if (d.type !== 'decl' || !MARGEM.test(d.prop) || d.important) return;
    if (d.prop === 'margin') {
      const v = d.value.trim().split(/\s+(?![^(]*\))/);
      m['margin-top'] = v[0];
      m['margin-left'] = v[3] ?? v[1] ?? v[0];
    } else m[d.prop] = d.value.trim();
  });
  for (const k of Object.keys(m)) if (zero(m[k]) || /var\(|^(inherit|initial|unset)$/.test(m[k])) delete m[k];
  return m;
}

export function regrasSemGap(root, postcss) {
  // Só o CSS próprio: o do Bootstrap tem as regras em src/gapFlex.css
  if (/node_modules/.test(root.source?.input?.file ?? '')) return;
  const regras = [];
  const comMargem = [];
  root.walkRules((r) => {
    if (dentroDeKeyframes(r) || r.selector.includes('sem-gap-flex')) return;
    if (Object.keys(margensProprias(r)).length) comMargem.push(r);
    if (!r.some((d) => d.type === 'decl' && PROPS.test(d.prop))) return;
    regras.push(r);
  });
  // A margem própria de um filho (por exemplo «margin-top: auto», para ir para o fundo) vence a margem que faz as
  // vezes do gap, como vencia sem ela: perde-se o gap desse lado, mas o elemento fica onde estava
  for (const r of comMargem) {
    const sels = r.selectors.filter((s) => !s.includes('::') && !/^(html|:root|body)\b/.test(s));
    if (!sels.length) continue;
    const n = postcss.rule({ selector: sels.map((s) => `.sem-gap-flex.sem-gap-flex.sem-gap-flex ${s}`).join(', ') });
    for (const [prop, value] of Object.entries(margensProprias(r))) n.append(postcss.decl({ prop, value }));
    r.after(n);
  }
  // Estado de cada selector sem @media (todas as regras desse nível)
  const base = new Map();
  for (const r of regras) {
    if (contexto(r)) continue;
    for (const s of r.selectors) base.set(s, somar(base.get(s) ?? {}, r));
  }
  const noContexto = new Map();
  for (const r of regras) {
    const ctx = contexto(r);
    const novas = [];
    for (const s of r.selectors) {
      if (s.includes('::') || /^(html|:root|body)\b/.test(s)) continue;
      const chave = `${ctx}|${s}`;
      const antes = ctx ? noContexto.get(chave) ?? base.get(s) ?? {} : {};
      const estado = ctx ? somar(antes, r) : base.get(s);
      if (ctx) noContexto.set(chave, estado);
      // Sem display neste selector: o flex pode vir das classes do Bootstrap (d-flex, d-lg-flex, hstack, vstack)
      if (estado.flex === undefined && !ctx && !(zero(estado.linha) && zero(estado.colunaGap))) {
        const esq = estado.colunaGap && !zero(estado.colunaGap) ? estado.colunaGap : null;
        const topo = estado.linha && !zero(estado.linha) ? estado.linha : null;
        if (esq) novas.push([UTILITARIOS_FLEX.map((u) => `.sem-gap-flex ${s}${u} > * + *`).join(', '), { 'margin-left': esq, '--gap-pai': esq }]);
        if (topo) novas.push([`.sem-gap-flex ${s}.vstack > * + *, .sem-gap-flex ${s}.flex-column > * + *`, { 'margin-left': '0', '--gap-pai': '0px', 'margin-top': topo, '--gap-pai-topo': topo }]);
        novas.push([`.sem-gap-flex ${s}`, { '--gap-flex-coluna': esq ?? '0px', '--gap-flex-linha': topo ?? '0px' }]);
        continue;
      }
      const m = margens(estado);
      const mb = margens(ctx ? base.get(s) ?? {} : {});
      const sel = `.sem-gap-flex ${s}`;
      // Com várias linhas (flex-wrap), todos os filhos levam a margem à esquerda e por cima, compensada no próprio
      // elemento: assim cada linha começa encostada à esquerda, como com o gap (por cima e não por baixo: o mb-0 é
      // comum nos filhos). A compensação soma a margem que o próprio elemento recebe do pai (--gap-pai), para os
      // grupos dentro de grupos; a regra do elemento tem a classe repetida para vencer a do pai (src/gapFlex.css).
      const filho = {};
      const todos = {};
      const proprio = {};
      const caixa = (base.get(s) ?? {}).caixa || estado.caixa;
      if (caixa && (m.quebra || mb.quebra)) {
        // Com caixa visível (fundo, borda): sem compensação. Cada filho leva a margem por cima e os seguintes à esquerda;
        // as linhas seguintes começam um pouco para dentro e o elemento fica um pouco mais alto, mas não se desloca.
        const esq = m.quebra ? m.filhoEsq : '0';
        const topo = m.quebra ?? '0';
        Object.assign(todos, { 'margin-top': topo, '--gap-pai-topo': topo === '0' ? '0px' : topo });
        Object.assign(filho, { 'margin-left': esq, '--gap-pai': esq === '0' ? '0px' : esq });
      } else if (m.quebra || mb.quebra) {
        const esq = m.quebra ? m.filhoEsq : '0';
        const topo = m.quebra ?? '0';
        proprio['margin-left'] = esq === '0' ? 'var(--gap-pai, 0px)' : `calc(var(--gap-pai, 0px) - ${esq})`;
        proprio['margin-top'] = topo === '0' ? 'var(--gap-pai-topo, 0px)' : `calc(var(--gap-pai-topo, 0px) - ${topo})`;
        Object.assign(todos, { 'margin-left': esq, 'margin-top': topo, '--gap-pai': esq === '0' ? '0px' : esq, '--gap-pai-topo': topo === '0' ? '0px' : topo });
      }
      if (!m.quebra && !(caixa && mb.quebra)) {
        if (m.filhoEsq !== '0' || mb.filhoEsq !== '0') Object.assign(filho, { 'margin-left': m.filhoEsq, '--gap-pai': m.filhoEsq === '0' ? '0px' : m.filhoEsq });
        if (m.filhoTopo !== '0' || mb.filhoTopo !== '0') Object.assign(filho, { 'margin-top': m.filhoTopo, '--gap-pai-topo': m.filhoTopo === '0' ? '0px' : m.filhoTopo });
      } else if (!caixa && (mb.filhoEsq !== '0' || mb.filhoTopo !== '0')) {
        Object.assign(filho, todos);
      }
      // O gap do grupo, para util/gapFlex.js tratar o texto solto (um ícone seguido de texto)
      const temGap = (e) => e.flex && !(zero(e.colunaGap) && zero(e.linha));
      if (temGap(estado) || (ctx && temGap(base.get(s) ?? {}))) {
        novas.push([sel, { '--gap-flex-coluna': estado.flex && !zero(estado.colunaGap) ? estado.colunaGap : '0px', '--gap-flex-linha': estado.flex && !zero(estado.linha) ? estado.linha : '0px' }]);
      }
      if (Object.keys(proprio).length) novas.push([`.sem-gap-flex.sem-gap-flex${sel}`, proprio]);
      if (Object.keys(todos).length) novas.push([`${sel} > *`, todos]);
      if (Object.keys(filho).length) novas.push([`${sel} > * + *`, filho]);
    }
    let depois = r;
    for (const [selector, props] of novas) {
      const n = postcss.rule({ selector });
      for (const [prop, value] of Object.entries(props)) n.append(postcss.decl({ prop, value }));
      depois.after(n);
      depois = n;
    }
  }
}

/** Plugin do PostCSS (vite.config.js, css.postcss). */
export function gapFlexPostcss() {
  return { postcssPlugin: 'pjschool-gap-flex', OnceExit(root, { postcss }) { regrasSemGap(root, postcss); } };
}
gapFlexPostcss.postcss = true;
