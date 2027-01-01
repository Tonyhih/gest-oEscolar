const { chromium, webkit } = require('playwright');
const REAL = require('./capturas-dados.json'), GRANDE = require('./capturas-grande.json');
const URL = 'http://localhost:4173/'; const PIN = '470918';
const origem = (n) => (/^Matem/.test(n) ? 'nunca' : /^(Física|Química)\b/.test(n) ? 'evitar' : 'livre');
for (const D of [REAL, GRANDE]) D.turmas.forEach((t) => t.disciplinas.forEach((d) => { d.fimDeOrigem = origem(d.nome); d.fimDoDia = d.fimDeOrigem; }));
const nomeDe = new Map([REAL, GRANDE].flatMap((D) => D.turmas.flatMap((t) => t.disciplinas.map((d) => [d.id, d.nome]))));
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
async function abrir(b, o, D) {
  const ctx = await b.newContext({ ...o, serviceWorkers: 'block' }); const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERRO NA PÁGINA', e.message));
  await p.route(/\/api\/v1\/horario(\?|$)/, (r) => { if (r.request().method() === 'PUT') { p.corpo = r.request().postDataJSON(); return r.fulfill({ json: { turmas: 1, aulas: 1, publicado: null } }); } return r.fulfill({ json: D }); });
  await p.route(/\/api\/v1\/horario\/espacos/, (r) => { const c = r.request().postDataJSON(); p.espacos = c.espacos; return r.fulfill({ json: { espacos: c.espacos.map((e, i) => ({ id: `e${i}`, ...e, disciplinas: e.disciplinas.map((d) => ({ ...d, nome: nomeDe.get(d.id) })) })) } }); });
  await entrar(p); await p.goto('about:blank'); await p.goto(`${URL}#/horario`);
  return p;
}
const pronto = async (p) => { await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 900000 }); await p.waitForTimeout(400); };
const gravar = async (p, nome) => { await p.locator('[data-gravar]').click(); await p.locator('[data-publicar]:not([disabled])').waitFor(); deitar(nome, Buffer.from(JSON.stringify({ corpo: p.corpo, espacos: p.espacos }))); };
/** [[nome, turmas, [[disciplina, tempos]]]] */
async function registar(p, lista) {
  const c = p.locator('[data-espacos]');
  await c.locator('summary').click();
  for (const [i, [nome, turmas, disciplinas]] of lista.entries()) {
    await c.locator('[data-juntar-espaco]').click();
    await p.locator(`#espaco-nome-${i}`).fill(nome);
    await p.locator(`#espaco-turmas-${i}`).fill(String(turmas));
    for (const [j, [d, tempos]] of disciplinas.entries()) {
      await c.locator('[data-espaco]').nth(i).locator('[data-juntar-disciplina]').selectOption({ label: d });
      if (tempos) await p.locator(`#espaco-${i}-${j}`).selectOption(String(tempos));
    }
  }
  return c;
}
(async () => {
  if (process.argv[2] === 'grande') {
    const b = await chromium.launch();
    const aulas = (D) => ({ ...D, horarios: [] });
    for (const [caso, lista] of [['folga', [['Campo', 5, [['Educação Física']]], ['Laboratórios', 10, [['Física', 2], ['Química', 2], ['Biologia', 2]]], ['Salas de Informática', 3, [['Informática']]]]],
      ['cheio', [['Campo', 4, [['Educação Física']]], ['Laboratórios', 8, [['Física', 2], ['Química', 2], ['Biologia', 2]]], ['Salas de Informática', 2, [['Informática']]]]]]) {
      const p = await abrir(b, PC, aulas(GRANDE));
      await p.locator('[data-avanco]').waitFor({ timeout: 60000 }); let t0 = Date.now(); await pronto(p); console.log(caso, 'SEM ESPAÇOS segundos', (Date.now() - t0) / 1000, 'processadores', await p.evaluate(() => navigator.hardwareConcurrency));
      const c = await registar(p, lista); await c.locator('[data-gravar-espacos]').click(); await p.locator('[data-espacos-cheios]').waitFor();
      console.log(caso, 'AVISO', (await p.locator('[data-espacos-cheios]').innerText()).slice(0, 700));
      t0 = Date.now(); await p.locator('[data-gerar]').click(); await p.locator('[data-avanco]').waitFor(); await pronto(p);
      console.log(caso, 'COM ESPAÇOS segundos', (Date.now() - t0) / 1000, 'causas', await p.locator('[data-causas]').count());
      if (!(await p.locator('[data-causas]').count())) await gravar(p, `grande-${caso}.json`);
      if (caso === 'folga') {
        t0 = Date.now(); await p.locator('button.aula').first().click(); await p.locator('[data-largar]').waitFor(); console.log('MS pegar numa aula com 100 turmas:', Date.now() - t0); await p.locator('[data-largar]').click();
        await p.locator('[data-gerar]').click(); await p.locator('[data-avanco]').waitFor(); await p.waitForTimeout(8000);
        t0 = Date.now(); await p.locator('[data-acabar]').click(); await p.waitForTimeout(300); await pronto(p); console.log('SEGUNDOS depois de Parar:', (Date.now() - t0) / 1000, 'causas', await p.locator('[data-causas]').count());
        if (!(await p.locator('[data-causas]').count())) await gravar(p, 'grande-parado.json');
      }
      await p.context().close();
    }
    await b.close();
    return;
  }
  for (const [quem, motor, o] of [['pc', chromium, PC], ['tel', webkit, TEL]]) {
    const b = await motor.launch();
    const p = await abrir(b, o, { ...REAL, horarios: [] });
    const foto = async (nome, alvo) => deitar(`${nome}-${quem}`, await (alvo ?? p).screenshot({ type: 'jpeg', quality: 82 }));
    const vista = async (v) => { await p.locator('#h-vista').selectOption(v); await p.waitForTimeout(300); if (quem === 'pc') await p.mouse.move(2, 2); };
    await p.locator('#h-vista').waitFor({ timeout: 120000 }); await pronto(p); await p.waitForTimeout(7000);
    await foto('fechado', p.locator('[data-espacos]'));
    const c = await registar(p, [['Campo', 1, [['Educação Física']]], ['Laboratório', 1, [['Física', 2], ['Química'], ['Biologia']]], ['Sala de Informática', 1, [['Informática Aplicada']]]]);
    await p.evaluate(() => { document.activeElement?.blur(); for (const e of document.querySelectorAll('*')) if (['sticky', 'fixed'].includes(getComputedStyle(e).position)) e.style.position = 'static'; });
    await foto('espacos', c); await p.reload(); await p.locator('#h-vista').waitFor({ timeout: 120000 }); await pronto(p); await p.waitForTimeout(6000);
    await registar(p, [['Campo', 1, [['Educação Física']]], ['Laboratório', 1, [['Física', 2], ['Química'], ['Biologia']]], ['Sala de Informática', 1, [['Informática Aplicada']]]]);
    console.log('LARGURA', quem, await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
    await c.locator('[data-gravar-espacos]').click(); await p.waitForTimeout(600);
    console.log('CHEIOS depois de gravar', await p.locator('[data-espacos-cheios]').count());
    await p.locator('[data-gerar]').click(); await p.waitForTimeout(100); await pronto(p); await p.waitForTimeout(7000);
    console.log('CAUSAS', await p.locator('[data-causas]').count());
    for (const t of ['t0', 't1']) { await vista(t); await foto(`com-espacos-${t}`, p.locator('.quadro')); }
    await vista('t0');
    if (quem === 'pc') { await p.locator('button.aula[title*="Laboratório"]').first().hover(); await p.waitForTimeout(400); await foto('cresce', p.locator('.quadro')); await p.mouse.move(2, 2); }
    await gravar(p, `real-${quem}.json`);
    // A Educação Física da 7.ª A para a hora em que a 10.ª A está no campo
    await vista('t1');
    const la = await p.locator('button.aula[title^="Educação Física"]').first().getAttribute('data-chave');
    await vista('t0');
    await p.locator('button.aula[title^="Educação Física"]').first().click();
    const alvo = p.locator(`[data-chave="${la}"]`);
    console.log('ALVO', la, await alvo.getAttribute('class'));
    await alvo.click(); await p.waitForTimeout(300);
    console.log('MOTIVO', await p.locator('[data-mao]').innerText());
    await foto('choque', p.locator('.quadro'));
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
