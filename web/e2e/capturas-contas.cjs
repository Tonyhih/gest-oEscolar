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
  const { corpo, espacos } = p;
  await b.close();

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
      if (quem === 'pc') { await q.setViewportSize({ width: 800, height: 1000 }); await q.waitForTimeout(300); console.log('LARGURA', perfil, 'tablet', await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)); deitar(`${perfil}-tablet.jpg`, await q.screenshot({ type: 'jpeg', quality: 80 })); }
      await ctx.close();
    }
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
