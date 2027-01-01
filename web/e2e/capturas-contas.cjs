const { chromium, webkit } = require('playwright');
const REAL = require('./capturas-dados.json');
const URL = 'http://localhost:4173/'; const PIN = '470918';
const origem = (n) => (/^Matem/.test(n) ? 'nunca' : /^(Física|Química)\b/.test(n) ? 'evitar' : 'livre');
for (const D of [REAL]) D.turmas.forEach((t) => t.disciplinas.forEach((d) => { d.fimDeOrigem = origem(d.nome); d.fimDoDia = d.fimDeOrigem; }));
const nomeDe = new Map([REAL].flatMap((D) => D.turmas.flatMap((t) => t.disciplinas.map((d) => [d.id, d.nome]))));
const deitar = (nome, b) => { const s = b.toString('base64'); console.log(`#INICIO ${nome}`); for (let i = 0; i < s.length; i += 2000) console.log(`#B ${s.slice(i, i + 2000)}`); console.log(`#FIM ${nome}`); };
async function entrar(p, perfil = 'director', conta = '1011') {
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


/** Passa o cursor por todas as aulas da tabela e conta as que se tapam ou saem dela. */
async function varrer(p, caixa, nome) {
  await p.addStyleTag({ content: '*, *::before { transition: none !important; }' });
  const n = await p.locator(`${caixa} td[data-lupa]`).count();
  let mas = 0, pior = ['', 0], cortadas = 0, antes = null, mudou = 0, cresce = [9, 0];
  for (let i = 0; i < n; i += 1) {
    const td = p.locator(`${caixa} td[data-lupa]`).nth(i);
    await td.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const r = await td.boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
    const m = await p.evaluate(([c, k]) => {
      const raiz = document.querySelector(c), tds = [...raiz.querySelectorAll('td[data-lupa]')], q = raiz.querySelector('table').getBoundingClientRect();
      const de = (t) => t.querySelector(':scope > .aula') ?? (t.closest('.com-lupa') ? t.querySelector('.celula') : null) ?? t;
      const todas = [...raiz.querySelectorAll('td')].filter((t) => t.children.length || t.matches('[data-lupa]') || c === '[data-semana]').map((t) => { if (t.children.length || !t.closest('.com-lupa')) return [t, de(t).getBoundingClientRect()]; const r = t.getBoundingClientRect(), v = (k) => parseFloat(t.style.getPropertyValue(k)) || 0; return [t, { left: r.left + v('--esquerda'), right: r.right - v('--direita'), top: r.top + v('--cima'), bottom: r.bottom - v('--baixo') }]; });
      const a = de(tds[k]).getBoundingClientRect(), d = de(tds[k]);
      let area = 0, quantas = 0;
      todas.forEach(([t, x], i) => todas.slice(i + 1).forEach(([, y]) => { const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top); if (w > 0.5 && h > 0.5) { quantas += 1; area = Math.max(area, w * h); } }));
      const tr = tds[k].getBoundingClientRect(), base = tds[k].matches('[style*="escala"]') && !tds[k].querySelector(':scope > .aula') ? null : tr;
      return { quantas, area, texto: d.innerText.replace(/\n/g, ' / '), corta: d.scrollHeight > d.clientHeight + 1 || [...d.querySelectorAll('strong, small')].some((e) => e.scrollWidth > e.clientWidth + 1), altura: q.height, cresce: base ? [a.width / base.width, a.height / base.height] : [1, 1] };
    }, [caixa, i]);
    if (m.quantas) { mas += 1; if (m.area > pior[1]) pior = [m.texto, Math.round(m.area)]; }
    if (m.corta) cortadas += 1;
    if (antes !== null && Math.abs(antes - m.altura) > 0.6) mudou += 1; antes = m.altura; cresce = [Math.min(cresce[0], m.cresce[0]), Math.max(cresce[1], m.cresce[1])].map((x) => Number(x.toFixed(2)));
  }
  console.log('VARRER', nome, 'aulas', n, 'com células tapadas', mas, 'pior', JSON.stringify(pior), 'textos cortados', cortadas, 'tabela mudou', mudou, 'largura min / altura max', JSON.stringify(cresce));
  await p.mouse.move(2, 2);
}
const LISTA = [['Campo', 1, [['Educação Física']]], ['Laboratório', 1, [['Física', 2], ['Química'], ['Biologia']]], ['Sala de Informática', 1, [['Informática Aplicada']]]];
(async () => {
  const { FolhasHorario, HorasTempos, RegrasHorario } = await import('../../api/src/dominio/horario/index.js');
  const { horario } = await import('../../api/src/pdf/documentos/horario.js');
  let b = await chromium.launch();
  const p = await abrir(b, PC, { ...REAL, horarios: [] });
  await p.locator('#h-vista').waitFor({ timeout: 120000 }); await pronto(p); await p.waitForTimeout(5000);
  const c = await registar(p, LISTA);
  await c.locator('[data-gravar-espacos]').click(); await p.waitForTimeout(600);
  await p.locator('[data-gerar]').click(); await p.waitForTimeout(100); await pronto(p); await p.waitForTimeout(5000);
  console.log('CAUSAS', await p.locator('[data-causas]').count());
  await p.locator('[data-gravar]').click(); await p.locator('[data-publicar]:not([disabled])').waitFor();
  for (const largura of [1280, 1920, 1024, 800]) {
    await p.setViewportSize({ width: largura, height: 1000 }); await p.waitForTimeout(300);
    const vistas = await p.locator('#h-vista option').evaluateAll((l) => l.map((o) => [o.value, o.textContent.trim()]));
    for (const [v, t] of vistas) {
      if (largura !== 1280 && !['t0', 't1'].includes(v) && !/Professor 2$/.test(t)) continue;
      await p.locator('#h-vista').selectOption(v); await p.waitForTimeout(250);
      await varrer(p, '.quadro', `horário ${largura} ${t}`);
    }
  }
  await p.setViewportSize({ width: 1280, height: 1000 });
  for (const [v, nome, alvo] of [['t0', 'cursor-7a', 'Educação Visual'], ['t1', 'cursor-10a', 'Documentação'], ['t1', 'cursor-espaco', 'Informática'], ['t0', 'cursor-ponta', 'Química']]) {
    await p.locator('#h-vista').selectOption(v); await p.waitForTimeout(250);
    await p.locator(`.quadro button.aula[title*="${alvo}"]`).first().hover(); await p.waitForTimeout(400);
    deitar(`${nome}.png`, await p.locator('.quadro').screenshot()); await p.mouse.move(2, 2); await p.waitForTimeout(300);
  }
  await p.locator('#h-vista').selectOption('t0'); await p.waitForTimeout(300); deitar('sem-cursor.png', await p.locator('.quadro').screenshot());
  const { corpo, espacos } = p;
  await b.close();

  {
    const bt = await webkit.launch(); const t = await abrir(bt, TEL, { ...REAL, horarios: corpo.horarios, espacos: espacos.map((e, i) => ({ id: `e${i}`, ...e, disciplinas: e.disciplinas.map((d) => ({ ...d, nome: nomeDe.get(d.id) })) })) });
    await t.locator('#h-vista').waitFor({ timeout: 120000 }); await pronto(t); await t.waitForTimeout(1500);
    await t.locator('#h-vista').selectOption('t1'); await t.waitForTimeout(400);
    await t.locator('.quadro button.aula[title*="Informática"]').first().tap(); await t.waitForTimeout(400);
    console.log('LARGURA telefone com aula na mão', await t.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'tapadas', await t.evaluate(() => { const c = [...document.querySelectorAll('.grelha-horario td > .aula')].map((e) => e.getBoundingClientRect()); return c.flatMap((a, i) => c.slice(i + 1).filter((b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)).length; }));
    deitar('telefone-na-mao.png', await t.locator('.quadro').screenshot()); await bt.close();
  }
  const professores = new Map(REAL.professores.map((x) => [x.id, x]));
  const disciplinas = new Map(REAL.turmas.map((t) => [t.id, new Map(t.disciplinas.map((d) => [d.id, d]))]));
  const cores = new Map(REAL.turmas.flatMap((t) => t.disciplinas.map((d) => [d.nome, d.cor])));
  const validas = RegrasHorario.exigirValido({ turmas: REAL.turmas, horarios: corpo.horarios, indisponiveis: new Map(), aulasAoSabado: corpo.aulasAoSabado, professores: REAL.professores, espacos });
  console.log('AULAS ACEITES PELA API', validas.length);
  const aulas = validas.map((a) => { const d = disciplinas.get(a.turma).get(a.disciplina); const pr = professores.get(a.professor);
    return { turma: a.turma, dia: a.dia, tempo: a.tempo, oposto: a.oposto, disciplina: { id: d.id, nome: d.nome, sigla: d.sigla }, professor: { id: pr.id, nome: pr.nome } }; });
  const folhas = new FolhasHorario({ turmas: REAL.turmas, aulas, espacos, horas: new HorasTempos(REAL.horas), cores: { de: (n) => cores.get(n) } });
  const conta = (fs) => { const n = {}; for (const f of fs) for (const bl of f.blocos) for (const l of bl.linhas) for (const x of l) if (x) n[x.espaco ?? '-'] = (n[x.espaco ?? '-'] ?? 0) + 1; return JSON.stringify(n); };
  const [T, P] = [folhas.porTurma(), folhas.porProfessor()];
  console.log('ESPAÇOS por turma', conta(T), 'por professor', conta(P));
  const base = { anoLectivo: REAL.anoLectivo.designacao, hoje: '2027-01-01', escola: { nome: 'Escola de exemplo', provincia: 'Luanda', director: 'Director de exemplo' } };
  deitar('pdf-turmas.pdf', await horario({ ...base, titulo: 'Horário das turmas', folhas: T }));
  deitar('pdf-professores.pdf', await horario({ ...base, titulo: 'Horário dos professores', folhas: P }));

  const larga = P.find((f) => f.titulo === 'Professor 2');
  const aperto = { ...larga, titulo: 'Aperto', dias: 6, blocos: [larga.blocos[0], larga.blocos[1], { ...larga.blocos[0], turno: 'Noite' }].map((bl, i) => ({ ...bl, linhas: bl.linhas.map((l) => [...l, i ? null : l[1]].slice(0, i ? 5 : 6).map((x) => x && { ...x, linha1: i === 1 ? 'Técnicas e Práticas Laboratoriais de Biologia' : x.linha1, espaco: x.espaco && (i === 2 ? 'Laboratório de Ciências da Natureza' : x.espaco) })) })) };
  deitar('pdf-aperto.pdf', await horario({ ...base, titulo: 'Aperto', folhas: [aperto] }));

  const espacosDe = (f) => new Set(f.blocos.flatMap((x) => x.linhas.flat()).map((x) => x?.espaco).filter(Boolean)).size;
  const prof = [...P].sort((x, y) => espacosDe(y) - espacosDe(x))[0];
  const turma = [...T].sort((x, y) => espacosDe(y) - espacosDe(x));
  console.log('PROFESSOR', prof.titulo, 'TURMA', turma[0].titulo);
  const resposta = (f) => ({ anoLectivo: REAL.anoLectivo.designacao, horario: { dias: f.dias, blocos: f.blocos } });
  for (const [quem, motor, o] of [['pc', chromium, PC], ['tel', webkit, TEL], ['android', chromium, { ...TEL, viewport: { width: 360, height: 740 } }]]) {
    b = await motor.launch();
    for (const [perfil, conta, rota, pagina, f] of [['professor', '1016', /\/professores\/eu\/horario/, 'o-meu-horario', prof], ['aluno', 'LDA-101-0008', /\/portal\/alunos\/[^/]+\/horario/, 'portal/horario', turma[0]]]) {
      const ctx = await b.newContext({ ...o, serviceWorkers: 'block' }); const q = await ctx.newPage();
      q.on('pageerror', (e) => console.log('ERRO NA PÁGINA', e.message));
      await q.route(rota, (r) => r.fulfill({ json: resposta(f) }));
      await entrar(q, perfil, conta);
      await q.goto(`${URL}#/${pagina}`);
      await q.locator(quem === 'pc' ? '[data-semana]' : '[data-dia]').waitFor();
      if (quem !== 'pc') {
        // O dia com mais aulas em espaços
        let melhor = [0, -1];
        for (let d = 0; d < f.dias; d += 1) { await q.locator('[data-dia] button').nth(d).click(); const n = await q.locator('[data-dia] .onde').count(); if (n > melhor[1]) melhor = [d, n]; }
        await q.locator('[data-dia] button').nth(melhor[0]).click(); console.log(perfil, quem, 'dia', melhor);
      }
      await q.waitForTimeout(500);
      console.log('LARGURA', perfil, quem, await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
      if (quem === 'pc') await q.mouse.move(2, 2);
      deitar(`${perfil}-${quem}.jpg`, await q.screenshot({ type: 'jpeg', quality: 84, fullPage: quem !== 'pc' ? false : true }));
      if (quem === 'pc') {
        await q.locator('[data-semana] td.cheia', { hasText: 'Laboratório' }).first().hover(); await q.waitForTimeout(400);
        deitar(`${perfil}-cursor.png`, await q.locator('[data-semana]').screenshot()); await q.mouse.move(2, 2);
        for (const w of [1280, 800, 1920]) { await q.setViewportSize({ width: w, height: 1000 }); await q.waitForTimeout(300); await varrer(q, '[data-semana]', `conta ${perfil} ${w}`); }
      }
      if (quem === 'pc') { await q.setViewportSize({ width: 800, height: 1000 }); await q.waitForTimeout(300); console.log('LARGURA', perfil, 'tablet', await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)); deitar(`${perfil}-tablet.jpg`, await q.screenshot({ type: 'jpeg', quality: 80 })); }
      await ctx.close();
    }
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
