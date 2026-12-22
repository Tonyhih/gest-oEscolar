// Sem internet no motor do Safari (WebKit, o mesmo do iPhone): a aplicação já aberta uma vez com internet tem de
// voltar a abrir sem rede, em qualquer ecrã. Também se corre contra o site publicado (WEB_URL=https://pjschool.tech/
// ENTRAR=0), só para a abertura da aplicação, sem entrar numa conta.
// Uso: npm run build && npm run preview, a API em memória, e node e2e/semInternetSafari.cjs
const { webkit } = require('playwright');
const URL = process.env.WEB_URL ?? 'http://localhost:4173/';
const ENTRAR = process.env.ENTRAR !== '0';
const PW = 'Teste#2026';
const PIN = '470918';
const passos = [];
const ok = (m) => { passos.push(m); console.log(`OK  ${m}`); };

async function abrirSemRede(ctx, caminho, esperar) {
  const p = await ctx.newPage();
  const registo = [];
  p.on('console', (m) => registo.push(`[${m.type()}] ${m.text()}`));
  p.on('pageerror', (e) => registo.push(`[página] ${e.message}`));
  p.on('requestfailed', (r) => registo.push(`[pedido falhou] ${r.method()} ${r.url()} ${r.failure()?.errorText ?? ''}`));
  p.on('requestfinished', (r) => registo.push(`[pedido] ${r.method()} ${r.url()}`));
  try {
    await p.goto(`${URL}${caminho}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await esperar(p);
  } catch (e) {
    await p.screenshot({ path: `${process.env.CAPTURAS ?? '.'}/safari-sem-internet.png` }).catch(() => {});
    console.log('conteúdo:', (await p.content().catch(() => '')).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').slice(-1500));
    console.log('estado:', JSON.stringify(await p.evaluate(() => ({ online: navigator.onLine, app: document.getElementById('app')?.innerHTML.length, controlada: !!navigator.serviceWorker.controller })).catch((e) => String(e))));
    throw new Error(`Sem internet, ${caminho || '/'} não abriu: ${e.message}\n${registo.join('\n')}`);
  }
  return p;
}

(async () => {
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') console.log(`[consola] ${m.text()}`); });
  if (ENTRAR) {
    await p.goto(`${URL}#/entrar?perfil=secretaria`);
    await p.locator('#email').fill('1014');
    await p.getByLabel('Palavra-passe').fill(PW);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' }).waitFor();
    await p.locator('#pin-novo').fill(PIN);
    await p.locator('#pin-confirmar').fill(PIN);
    await p.getByRole('button', { name: 'Guardar o PIN' }).click();
    const agoraNao = p.getByRole('button', { name: 'Agora não, só o PIN' });
    if (await agoraNao.isVisible().catch(() => false)) await agoraNao.click();
    await p.getByRole('heading', { name: /Olá/ }).waitFor();
    await p.goto(`${URL}#/turmas`);
    await p.waitForTimeout(1500);
  } else {
    await p.goto(`${URL}#/entrar`);
    await p.getByRole('heading', { name: 'Entrar' }).first().waitFor({ timeout: 20000 }).catch(() => {});
  }
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
  const estado = await p.evaluate(async () => {
    const nomes = await caches.keys();
    const c = nomes.length ? await caches.open(nomes[0]) : null;
    return { caches: nomes, entradas: c ? (await c.keys()).length : 0 };
  });
  ok(`service worker a controlar a página; cache ${JSON.stringify(estado)}`);
  await ctx.setOffline(true);
  // Diagnóstico: o que a cache e o service worker respondem para a raiz, já sem rede
  console.log('diagnóstico', JSON.stringify(await p.evaluate(async () => {
    const r = {};
    const m = await caches.match(new URL('./', location.href).href, { ignoreVary: true });
    r.cache = m ? { status: m.status, redirected: m.redirected, type: m.type, url: m.url, tamanho: (await m.clone().text()).length } : null;
    try { const f = await fetch('./'); r.fetch = { status: f.status, redirected: f.redirected, url: f.url }; } catch (e) { r.fetch = String(e); }
    r.cabecalhos = m ? [...m.headers].map(([k, v]) => `${k}: ${v}`) : [];
    return r;
  })));

  // Como no ecrã principal do iPhone: a app abre no endereço de início (./), e também directamente numa página
  // A página tem duas partes: a página pública (escondida com sessão) e a aplicação (#app), que é a que conta
  const ABRIU = ENTRAR ? (q) => q.getByRole('heading', { name: /Olá/ }).waitFor({ timeout: 15000 })
    : (q) => q.locator('main:visible').first().waitFor({ timeout: 15000 });
  const raiz = await abrirSemRede(ctx, '', ABRIU);
  ok('sem internet, o endereço de início abre');
  await raiz.close();
  if (ENTRAR) {
    const turmas = await abrirSemRede(ctx, '#/turmas', (q) => q.locator('#sem-internet').waitFor({ timeout: 15000 }));
    ok('sem internet, as turmas abrem com o aviso «Sem internet»');
    await turmas.close();
  } else {
    const entrar = await abrirSemRede(ctx, '#/entrar', (q) => q.getByRole('heading', { name: 'Entrar' }).first().waitFor({ timeout: 15000 }));
    ok('sem internet, o ecrã de entrada abre');
    await entrar.close();
  }
  if (ENTRAR) {
    // O iPhone pode apagar a cache de uma aplicação do ecrã principal (ou cortar a instalação a meio). Com rede, ao
    // usar a aplicação, a cache tem de voltar a encher-se, para ela abrir de novo sem internet
    await ctx.setOffline(false);
    await p.evaluate(async () => { for (const n of await caches.keys()) await caches.delete(n); });
    await p.goto(`${URL}#/`);
    await p.reload();
    await p.getByRole('heading', { name: /Olá/ }).waitFor();
    await p.waitForFunction(async () => {
      const nomes = await caches.keys();
      return nomes.length > 0 && (await (await caches.open(nomes[0])).keys()).length >= 160;
    }, null, { timeout: 30000, polling: 500 });
    ok(`cache apagada e aplicação usada com rede; cache ${JSON.stringify(await p.evaluate(async () => {
      const nomes = await caches.keys();
      return Promise.all(nomes.map(async (n) => [n, (await (await caches.open(n)).keys()).length]));
    }))}`);
    await ctx.setOffline(true);
    const depois = await abrirSemRede(ctx, '', ABRIU);
    ok('sem internet, depois de o telemóvel perder a cache, a aplicação volta a abrir');
    await depois.close();
  }
  await browser.close();
  console.log(`\n${passos.length} passos sem falhas (WebKit, ${URL})`);
})().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exit(1); });
