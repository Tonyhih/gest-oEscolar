const { chromium, webkit } = require('playwright');
const REAL = require('./capturas-dados.json');
const URL = 'http://localhost:4173/'; const PIN = '470918';
const origem = (n) => (/^Matem/.test(n) ? 'nunca' : /^(Física|Química)\b/.test(n) ? 'evitar' : 'livre');
REAL.turmas.forEach((t) => t.disciplinas.forEach((d) => { d.fimDeOrigem = origem(d.nome); d.fimDoDia = d.fimDeOrigem; }));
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
const PC = { viewport: { width: 1280, height: 900 } }, TEL = { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 };
(async () => {
  for (const [quem, motor, o] of [['pc', chromium, PC], ['tel', webkit, TEL]]) {
    const b = await motor.launch();
    const ctx = await b.newContext({ ...o, serviceWorkers: 'block' }); const p = await ctx.newPage();
    const foto = async (nome, alvo) => { await p.waitForTimeout(7000); return deitar(`${nome}-${quem}`, await (alvo ?? p).screenshot({ type: 'jpeg', quality: 82 })); };
    p.on('pageerror', (e) => console.log('ERRO NA PÁGINA', e.message));
    let corpo = null;
    await p.route(/\/api\/v1\/horario(\?|$)/, (r) => { if (r.request().method() === 'PUT') { corpo = r.request().postDataJSON(); return r.fulfill({ json: { turmas: 1, aulas: 1, publicado: null } }); } return r.fulfill({ json: { ...REAL, horarios: [] } }); });
    await p.route(/\/api\/v1\/horario\/regras-disciplinas/, (r) => { const c = r.request().postDataJSON(); console.log('REGRAS', JSON.stringify(c)); return r.fulfill({ json: c }); });
    await entrar(p); await p.goto('about:blank'); await p.goto(`${URL}#/horario`);
    const pronto = async () => { await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 120000 }); await p.waitForTimeout(400); };
    const vista = async (v) => { await p.locator('#h-vista').selectOption(v); await p.waitForTimeout(300); if (quem === 'pc') await p.mouse.move(2, 2); };
    const gravar = async (nome) => { await p.locator('[data-gravar]').click(); await p.locator('[data-publicar]:not([disabled])').waitFor(); deitar(`${nome}-${quem}.json`, Buffer.from(JSON.stringify(corpo))); };
    await p.locator('#h-vista').waitFor({ timeout: 120000 }); await pronto();
    await foto('pagina');
    for (const t of ['t0', 't1']) { await vista(t); await foto(`hoje-${t}`, p.locator('.quadro')); }
    await gravar('hoje');
    const cartao = p.locator('[data-regras]');
    await foto('fechado', cartao);
    await cartao.locator('summary').click(); await p.waitForTimeout(300);
    await foto('regras', cartao);
    console.log('LARGURA', quem, await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
    for (const [n, v] of [['Física', 'nunca'], ['Química', 'nunca'], ['Educação Visual e Plástica', 'nunca']]) await cartao.getByLabel(n, { exact: true }).selectOption(v);
    await foto('a-mudar', cartao);
    await cartao.locator('[data-gravar-regras]').click(); await p.locator('[data-regras-novas]').waitFor();
    await p.locator('[data-regras-novas]').scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
    await foto('aviso');
    await p.locator('[data-gerar]').click(); await p.waitForTimeout(100); await pronto();
    for (const t of ['t0', 't1']) { await vista(t); await foto(`novas-${t}`, p.locator('.quadro')); }
    await gravar('novas');
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
