// Auditoria temporária (não vai para o main): percorre a aplicação no WebKit em tamanho de iPhone e escreve medidas.
const { webkit } = require('playwright');
const URL = 'http://localhost:4173/';
const PW = 'Teste#2026';
const PIN = '470918';
const L = Number(process.env.LARGURA ?? 414);
const A = Number(process.env.ALTURA ?? 808);
const DESENHO = process.env.DESENHO !== '0';
const CONTAS = [
  ['admin', 'director', 'admin@plataforma.test'], ['director', 'director', '1011'], ['subped', 'subdirector_pedagogico', '1012'],
  ['subadm', 'subdirector_administrativo', '1013'], ['secretaria', 'secretaria', '1014'], ['professor', 'professor', '1016'],
  ['dirdem', 'director', '3011'], ['aluno', 'aluno', 'LDA-101-0008'], ['profdem', 'professor', '3013'],
].filter(([n]) => !process.env.SO || process.env.SO.split(',').includes(n));

async function entrar(p, perfil, conta) {
  await p.goto(`${URL}#/entrar?perfil=${perfil}`);
  await p.locator('#email').fill(conta);
  await p.getByLabel('Palavra-passe').fill(PW);
  await p.locator('#palavra-passe').press('Enter');
  const t = p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' });
  await Promise.race([t.waitFor({ timeout: 15000 }), p.locator('.disposicao h1').first().waitFor({ timeout: 15000 })]);
  if (await t.isVisible().catch(() => false)) {
    await p.locator('#pin-novo').fill(PIN); await p.locator('#pin-confirmar').fill(PIN);
    await p.locator('#pin-confirmar').press('Enter');
    const n = p.getByRole('button', { name: 'Agora não, só o PIN' });
    await Promise.race([n.waitFor({ timeout: 15000 }), t.waitFor({ state: 'hidden', timeout: 15000 })]).catch(() => {});
    if (await n.isVisible().catch(() => false)) await n.click({ timeout: 15000 });
  }
  await p.waitForTimeout(500);
}

function medir() {
  const W = window.innerWidth;
  const vis = (e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('.visually-hidden'); };
  const nome = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 4).join('.') : ''}`;
  const txt = (e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const rolo = (e) => { for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) return q; return null; };
  const todos = [...document.querySelectorAll('body *')].filter(vis);
  const r = { titulo: document.title, excesso: document.documentElement.scrollWidth - W, alto: document.documentElement.scrollHeight, barra: Math.round(document.querySelector('.lateral')?.getBoundingClientRect().height ?? 0) };
  r.fora = todos.filter((e) => { const b = e.getBoundingClientRect(); return (b.right > W + 1 || b.left < -1) && !rolo(e); }).slice(0, 8).map((e) => `${nome(e)} [${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)}] «${txt(e)}»`);
  r.rolos = todos.filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 4).map((e) => {
    const lim = e.getBoundingClientRect().right;
    const esc = [...e.querySelectorAll('a,button,input,select')].filter((x) => x.getBoundingClientRect().left >= lim - 10).slice(0, 3).map(txt);
    return `${nome(e)} ${e.scrollWidth}/${e.clientWidth} colunas=[${[...e.querySelectorAll('thead th')].map(txt).join('|')}] acções escondidas=[${esc.join('|')}]`;
  });
  r.zoom = [...new Set(todos.filter((e) => e.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),select,textarea') && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${nome(e)} ${getComputedStyle(e).fontSize}`))].slice(0, 6);
  r.pequenos = [...new Set(todos.filter((e) => e.matches('button,a.btn,select,input[type=text],.nav-link,summary') && e.getBoundingClientRect().height < 36).map((e) => `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)} «${txt(e) || e.getAttribute('aria-label') || nome(e)}»`))].slice(0, 8);
  r.cortado = todos.filter((e) => e.children.length === 0 && txt(e) && e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(getComputedStyle(e).overflowX)).slice(0, 6).map((e) => `«${txt(e)}» ${e.clientWidth}/${e.scrollWidth}`);
  const alturaLinha = (e) => parseFloat(getComputedStyle(e).lineHeight) || 20;
  r.apertado = todos.filter((e) => e.children.length === 0 && txt(e).length > 12 && e.getBoundingClientRect().width < 90 && e.getBoundingClientRect().height > alturaLinha(e) * 3.5).slice(0, 6).map((e) => `«${txt(e)}» ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
  return r;
}
/** Caixas e palavras visíveis, para se poder desenhar a página a partir das medidas. */
function desenho(max) {
  const o = [];
  const n = (v) => Math.round(v);
  const andar = (e, rec) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0 || e.classList?.contains('visually-hidden')) return;
    const b = e.getBoundingClientRect();
    if (b.width && b.height && b.top < max) {
      const fundo = s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? s.backgroundColor : (s.backgroundImage.match(/rgb\([^)]+\)/) ?? [''])[0];
      const borda = parseFloat(s.borderTopWidth) > 0 && !/, 0\)$/.test(s.borderTopColor) ? s.borderTopColor : '';
      if (fundo || borda || /^(svg|img|canvas|input|select|textarea)$/i.test(e.tagName)) o.push(['c', n(b.left), n(b.top), n(b.width), n(b.height), fundo, borda, e.tagName.toLowerCase()[0] + e.tagName.toLowerCase().slice(1, 3), rec]);
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) { o.push(['t', n(b.left) + 8, n(b.top) + 4, e.tagName === 'SELECT' ? (e.selectedOptions[0]?.text ?? '').slice(0, 40) : (e.type === 'password' ? '••••' : (e.value || e.placeholder || '')).slice(0, 40), n(parseFloat(s.fontSize)), s.color, rec]); return; }
    }
    if (/^svg$/i.test(e.tagName)) return;
    let rr = rec;
    if (/auto|scroll|hidden|clip/.test(s.overflowX)) rr = rec ? [Math.max(rec[0], n(b.left)), Math.min(rec[1], n(b.right))] : [n(b.left), n(b.right)];
    for (const f of e.childNodes) {
      if (f.nodeType === 1) andar(f, rr);
      else if (f.nodeType === 3 && f.textContent.trim()) {
        const g = document.createRange(); let linha = null;
        for (const m of f.textContent.matchAll(/\S+/g)) {
          g.setStart(f, m.index); g.setEnd(f, m.index + m[0].length);
          const q = g.getClientRects()[0]; if (!q || q.top > max) continue;
          if (linha && Math.abs(linha[2] - n(q.top)) < 3) linha[3] += ` ${m[0]}`;
          else { linha = ['t', n(q.left), n(q.top), m[0], n(parseFloat(s.fontSize)), s.color, rr]; o.push(linha); }
        }
      }
    }
  };
  andar(document.body, null);
  return o;
}
let nDes = 0;
let vez = Promise.resolve();
const vistos = new Set();
async function registar(p, id) {
  await p.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(300);
  await p.evaluate(() => window.scrollTo(0, 0));
  const m = await p.evaluate(medir);
  const chave = JSON.stringify([m.titulo, m.fora, m.rolos, m.zoom, m.pequenos, m.alto]);
  if (vistos.has(chave)) return m;
  vistos.add(chave);
  console.log(`@@M ${id} ${JSON.stringify(m)}`);
  if (DESENHO) {
    const d = JSON.stringify(await p.evaluate(desenho, 2200));
    const k = (nDes += 1);
    for (let i = 0; i * 6000 < d.length; i += 1) console.log(`@@D ${k} ${i} ${i === 0 ? id.replace(/\s+/g, '~') : '-'} ${d.slice(i * 6000, (i + 1) * 6000)}`);
  }
  return m;
}
const padrao = (h) => h.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\/\d+/g, '/:n').replace(/=[0-9a-f-]{8,}/g, '=:id').replace(/([?&](q|turma|disciplina|classe|trimestre|aluno|perfil|estado)=)[^&]*/g, '$1*');

async function percorrer(browser, [nome, perfil, conta]) {
  const ctx = await browser.newContext({ viewport: { width: L, height: A }, isMobile: true, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  const erros = []; p.on('pageerror', (e) => erros.push(e.message));
  if (perfil === 'token') { await p.goto(`${URL}#/entrar`); await p.evaluate((t) => localStorage.setItem('gestao-escolar.token', t), conta); } else { const antes = vez; let livre; vez = new Promise((r) => { livre = r; }); await antes; try { await entrar(p, perfil, conta); } catch (e) { console.log(`@@T ${nome} ${JSON.stringify((await p.locator('body').innerText()).slice(0, 600))}`); throw e; } finally { livre(); } }
  await registar(p, `${nome} INICIO`);
  const b = p.getByRole('button', { name: 'Abrir o menu' });
  if (await b.isVisible().catch(() => false)) { await b.click(); await p.waitForTimeout(400); await registar(p, `${nome} MENU`); }
  const fila = await p.evaluate(() => [...document.querySelectorAll('a[href^="#/"]')].map((a) => a.getAttribute('href')));
  const feitos = new Set();
  const inicio = Date.now();
  while (fila.length && Date.now() - inicio < 200000) {
    const h = fila.shift(); const k = padrao(h);
    if (feitos.has(k) || /entrar|privacidade/.test(h)) continue;
    feitos.add(k);
    await p.goto(URL + h); await p.reload();
    await registar(p, `${nome} ${k}`);
    fila.push(...await p.evaluate(() => [...document.querySelectorAll('main a[href^="#/"]')].map((a) => a.getAttribute('href'))));
    // Separadores e botões que abrem formulários ou janelas (cada um só uma vez por página)
    const rot = await p.evaluate(() => [...new Set([...document.querySelectorAll('main button, main summary, main [role=tab]')].filter((x) => x.offsetParent && !x.disabled).map((x) => (x.innerText || x.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()))]
      .filter((t) => t && !/sair|apagar|remover|eliminar|gravar|guardar|imprimir|pdf|excel|descarregar|copiar|próxim|anterior/i.test(t)).slice(0, 14));
    for (const t of rot) {
      if (Date.now() - inicio > 200000) break;
      const id = `${k} > ${t}`; if (feitos.has(id)) continue; feitos.add(id);
      try {
        await p.locator('main').locator('button, summary, [role=tab]').filter({ hasText: t }).first().click({ timeout: 1500 });
        await registar(p, `${nome} ${k} > ${t}`);
      } catch { /* o botão deixou de existir */ }
      if (await p.locator('.janela-fundo').count() || !(await p.evaluate((x) => location.hash.startsWith(x.split('?')[0]), h))) { await p.goto(URL + h); await p.reload(); await p.waitForTimeout(400); }
    }
  }
  if (erros.length) console.log(`@@E ${nome} ${JSON.stringify([...new Set(erros)])}`);
  console.log(`@@F ${nome} ${feitos.size} por ver=${fila.length}`);
  await ctx.close();
}
async function publicas(browser) {
  const ctx = await browser.newContext({ viewport: { width: L, height: A }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  for (const c of ['', '#/entrar', '#/entrar?perfil=director', '#/entrar?perfil=aluno', '#/entrar?perfil=encarregado', '#/activar', '#/recuperar', '#/esqueci-palavra-passe', '#/pedir-acesso', '#/privacidade']) {
    await p.goto(URL + c); await p.reload(); await registar(p, `publico ${c || '/'}`);
  }
  await ctx.close();
}
(async () => {
  const browser = await webkit.launch();
  const alunos = require('fs').existsSync('/tmp/contas.json') ? JSON.parse(require('fs').readFileSync('/tmp/contas.json')) : [];
  await Promise.all([publicas(browser), ...[...CONTAS, ...alunos].map((c) => percorrer(browser, c).catch((e) => console.log(`@@X ${c[0]} ${e.message.slice(0, 500).replace(/\n/g, ' / ')}`)))]);
  await browser.close();
})();
