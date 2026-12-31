const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const D = require('./capturas-dados.json');
const URL = 'http://localhost:4173/'; const PIN = '470918';
const deitar = (nome, b) => { const s = b.toString('base64'); console.log(`#INICIO ${nome}`); for (let i = 0; i < s.length; i += 2000) console.log(`#B ${s.slice(i, i + 2000)}`); console.log(`#FIM ${nome}`); };
async function entrar(p, perfil, conta) {
  await p.goto(`${URL}#/entrar?perfil=${perfil}`);
  await p.locator('#email').fill(conta); await p.locator('#palavra-passe').fill('Teste#2026'); await p.locator('#palavra-passe').press('Enter');
  const t = p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' });
  await Promise.race([t.waitFor(), p.locator('.disposicao h1').first().waitFor()]);
  if (await t.isVisible().catch(() => false)) {
    await p.locator('#pin-novo').fill(PIN); await p.locator('#pin-confirmar').fill(PIN); await p.locator('#pin-confirmar').press('Enter');
    const n = p.getByRole('button', { name: 'Agora não, só o PIN' });
    await Promise.race([n.waitFor(), t.waitFor({ state: 'hidden' })]); if (await n.isVisible().catch(() => false)) await n.click(); await t.waitFor({ state: 'hidden' });
  }
}
(async () => {
  const b = await chromium.launch();
  const foto = async (p, nome, alvo) => deitar(nome, await (alvo ?? p).screenshot({ type: 'jpeg', quality: 82 }));
  let qual = 'antes';
  const abrir = async (p, q) => { qual = q; await p.goto('about:blank'); await p.goto(`${URL}#/horario`); await p.locator('button.aula').first().waitFor(); await p.waitForTimeout(900); };
  const preparar = async (ctx) => { const p = await ctx.newPage(); await p.route(/\/api\/v1\/horario(\?|$)/, (r) => r.fulfill({ json: D[qual] })); return p; };
  const tudo = (p) => p.locator('.semana').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const cel = async (p, l) => { const x = await p.locator(`[data-lugar="${l}"]`).boundingBox(); return [x.x + x.width / 2, x.y + x.height / 2]; };
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    const p = await preparar(ctx); await entrar(p, 'director', '1011');
    await abrir(p, 'antes'); await foto(p, 'antes-pagina'); await foto(p, 'antes-turma', p.locator('.quadro'));
    await p.locator('#h-vista').selectOption('p1'); await foto(p, 'antes-professor', p.locator('.quadro')); await p.locator('#h-vista').selectOption('t0');
    await abrir(p, 'depois'); await foto(p, 'depois-pagina', { screenshot: (o) => p.screenshot({ ...o, fullPage: true }) });
    await p.mouse.move(...await cel(p, 14)); await p.waitForTimeout(400); await foto(p, 'depois-lupa');
    await p.mouse.move(2, 2); await p.waitForTimeout(300);
    const mais = p.locator('[data-mais]').nth(11); await mais.click(); await p.locator('#gh-disciplina').selectOption({ label: 'Língua Portuguesa' }); await foto(p, 'depois-escolher');
    await p.locator('[data-por]').click(); await p.waitForTimeout(400); await p.mouse.move(2, 2); await p.waitForTimeout(300); await foto(p, 'depois-posta', { screenshot: (o) => p.screenshot({ ...o, fullPage: true }) });
    await p.locator('#h-vista').selectOption('p1'); await p.waitForTimeout(300); await foto(p, 'depois-professor', p.locator('.quadro'));
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    const p = await preparar(ctx); await entrar(p, 'director', '1011'); await abrir(p, 'depois'); await foto(p, 'iphone-pagina', { screenshot: (o) => p.screenshot({ ...o, fullPage: true }) });
    await p.locator('.quadro').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' })); await p.locator('[data-lugar="14"]').tap(); await p.waitForTimeout(300); await foto(p, 'iphone-toque'); await p.locator('[data-largar]').tap(); await p.locator('[data-mais]').nth(11).tap(); await p.locator('#gh-disciplina').selectOption({ label: 'Língua Portuguesa' }); await p.waitForTimeout(300); await foto(p, 'iphone-escolher'); await ctx.close();
  }
  execFileSync('node', ['../api/temp-pdf.mjs'], { stdio: 'inherit' });
  deitar('pdf', fs.readFileSync('/tmp/horario.pdf'));
  const semana = JSON.parse(fs.readFileSync('/tmp/semana.json'));
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const p = await ctx.newPage(); await p.route(/\/professores\/eu\/horario/, (r) => r.fulfill({ json: { anoLectivo: '2026/2027', horario: semana } }));
  await entrar(p, 'professor', '1016'); await p.goto(`${URL}#/o-meu-horario`); await p.locator('[data-dia] li, [data-dia] p').first().waitFor(); await p.locator('.dias button').first().click(); await foto(p, 'semana-iphone');
  await p.setViewportSize({ width: 1100, height: 620 }); await foto(p, 'semana-computador');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
