const { chromium } = require('playwright');
const REAL = require('./capturas-dados.json'), GRANDE = require('./capturas-grande.json');
const URL = 'http://localhost:4173/'; const PIN = '470918';
const deitar = (nome, b) => { const s = b.toString('base64'); console.log(`#INICIO ${nome}`); for (let i = 0; i < s.length; i += 2000) console.log(`#B ${s.slice(i, i + 2000)}`); console.log(`#FIM ${nome}`); };
async function entrar(p) {
  await p.goto(`${URL}#/entrar?perfil=director`);
  await p.locator('#email').fill('1011'); await p.locator('#palavra-passe').fill('Teste#2026'); await p.locator('#palavra-passe').press('Enter');
  const t = p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' });
  await Promise.race([t.waitFor(), p.locator('.disposicao h1').first().waitFor()]);
  if (await t.isVisible().catch(() => false)) {
    await p.locator('#pin-novo').fill(PIN); await p.locator('#pin-confirmar').fill(PIN); await p.locator('#pin-confirmar').press('Enter');
    const n = p.getByRole('button', { name: 'Agora não, só o PIN' });
    await Promise.race([n.waitFor(), t.waitFor({ state: 'hidden' })]); if (await n.isVisible().catch(() => false)) await n.click(); await t.waitFor({ state: 'hidden' });
  }
}
const PC = { viewport: { width: 1280, height: 900 } }, TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
(async () => {
  const b = await chromium.launch();
  const foto = async (p, nome, alvo) => deitar(nome, await (alvo ?? p).screenshot({ type: 'jpeg', quality: 82 }));
  const abrir = async (D, opcoes) => {
    const ctx = await b.newContext({ ...opcoes, serviceWorkers: 'block' }); const p = await ctx.newPage();
    p.corpos = [];
    p.on('pageerror', (e) => console.log('ERRO NA PÁGINA', e.message));
    await p.route(/\/api\/v1\/horario(\?|$)/, (r) => { if (r.request().method() === 'PUT') { p.corpos.push(r.request().postDataJSON()); return r.fulfill({ json: { turmas: 1, aulas: 1, publicado: null } }); } return r.fulfill({ json: D }); });
    await entrar(p); await p.goto('about:blank'); await p.goto(`${URL}#/horario`);
    return p;
  };
  const pronto = (p) => p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 900000 });
  const gravar = async (p, nome) => { await p.locator('[data-gravar]').click(); await p.locator('[data-publicar]:not([disabled])').waitFor(); deitar(nome, Buffer.from(JSON.stringify(p.corpos.at(-1)))); };
  const vista = async (p, v) => { await p.locator('#h-vista').selectOption(v); await p.waitForTimeout(300); await p.mouse.move(2, 2); };

  if (process.argv[2] === 'grande') {
    const p = await abrir(GRANDE, PC);
    await p.locator('[data-avanco]').waitFor(); let t0 = Date.now();
    await p.waitForTimeout(20000); await foto(p, 'grande-avanco');
    await pronto(p); console.log('SEGUNDOS 100 turmas, três propostas:', (Date.now() - t0) / 1000, 'processadores', await p.evaluate(() => navigator.hardwareConcurrency));
    for (const v of ['t0', 't1', 't5']) { await vista(p, v); await foto(p, `grande-${v}`, p.locator('.quadro')); }
    await vista(p, 'p0'); await foto(p, 'grande-p0', p.locator('.quadro'));
    await vista(p, 't0');
    t0 = Date.now(); await p.locator('button.aula').first().click(); await p.locator('[data-largar]').waitFor(); console.log('MS pegar numa aula com 100 turmas:', Date.now() - t0); await p.locator('[data-largar]').click();
    for (const v of ['t0', 't1', 't5']) { await vista(p, v); await p.locator('[data-trancar]').click(); }
    await foto(p, 'grande-trancada');
    await gravar(p, 'grande-corpo.json');
    await p.locator('[data-gerar]').click(); await p.locator('[data-avanco]').waitFor(); await p.waitForTimeout(8000);
    t0 = Date.now(); await p.locator('[data-acabar]').click(); await p.waitForTimeout(700); await foto(p, 'grande-a-parar'); await pronto(p); console.log('SEGUNDOS depois de Parar:', (Date.now() - t0) / 1000);
    await foto(p, 'grande-parado'); await gravar(p, 'grande-parado-corpo.json');
  } else {
    for (const [quem, o] of [['pc', PC], ['tel', TEL]]) {
      const p = await abrir({ ...REAL, horarios: [] }, o); await p.locator('#h-vista').waitFor({ timeout: 120000 }); await pronto(p);
      for (const t of ['t0', 't1']) { await vista(p, t); await foto(p, `real-${quem}-${t}`, p.locator('.quadro')); }
      await vista(p, 't0'); await p.locator('[data-trancar]').click(); await p.locator('[data-gerar]').click(); await p.waitForTimeout(100); await pronto(p); await p.waitForTimeout(300);
      await foto(p, `real-${quem}-trancada`); await vista(p, 't1'); await foto(p, `real-${quem}-t1-depois`, p.locator('.quadro'));
      await gravar(p, `real-${quem}-corpo.json`);
      console.log('LARGURA', quem, await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
    }
    const p = await abrir(GRANDE, TEL); await p.locator('[data-avanco]').waitFor(); await p.waitForTimeout(15000); await foto(p, 'grande-tel-avanco');
    console.log('LARGURA avanço', await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
