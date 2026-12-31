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
  const foto = async (p, nome, alvo) => deitar(nome, await (alvo ?? p).screenshot({ type: 'jpeg', quality: 85 }));
  for (const [quem, opcoes] of [['pc', { viewport: { width: 1280, height: 900 } }], ['tel', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }]]) {
    const ctx = await b.newContext({ ...opcoes, serviceWorkers: 'block' }); const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('ERRO NA PÁGINA', e.message));
    await p.route(/\/api\/v1\/horario(\?|$)/, (r) => r.fulfill({ json: D })); await entrar(p, 'director', '1011');
    await p.goto('about:blank'); await p.goto(`${URL}#/horario`); await p.locator('[data-antiga]').waitFor({ timeout: 60000 }); await p.locator('[data-gerar]:not([disabled])').waitFor(); await p.waitForTimeout(500);
    const vistas = async (n) => { for (const t of ['t0', 't1']) { await p.locator('#h-vista').selectOption(t); await p.waitForTimeout(250); await p.mouse.move(2, 2); await foto(p, `${quem}-${n}-${t}`, p.locator('.quadro')); } await p.locator('#h-vista').selectOption('t0'); };
    await foto(p, `${quem}-pagina`, { screenshot: (o) => p.screenshot({ ...o, fullPage: true }) });
    console.log('PROPOSTAS', await p.locator('[data-proposta]').count(), await p.locator('[data-um-tempo]').textContent());
    await vistas('novo');
    await p.locator('[data-antiga] button').click(); await p.waitForTimeout(300); await foto(p, `${quem}-gravado`, { screenshot: (o) => p.screenshot({ ...o, fullPage: true }) }); await vistas('gravado');
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
