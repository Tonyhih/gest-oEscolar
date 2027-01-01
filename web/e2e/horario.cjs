// Mudar aulas de lugar na página «Horário» (RF124), com a API a sério (dados fictícios em memória).
//  1. Rato (Chromium): arrastar troca duas aulas; num lugar que choca com outra turma, fica como estava; grava-se e continua lá.
//  2. Dedo (Chromium, toques verdadeiros pelo protocolo do browser): um toque demorado arrasta; deslizar logo só mexe a página.
//  3. iPhone (WebKit, 390 px): tocar na aula e depois no lugar novo.
//  4. As regras das disciplinas (RF131): mudar uma, gerar de novo, gravar, e continuar lá depois de reabrir.
//  5. Os espaços da escola (RF132): registar um, gerar de novo, gravar, e continuar lá depois de reabrir.
// Uso: npm run build && npm run preview, a API em memória (npm run dev:memoria), e node e2e/horario.cjs
const { chromium, webkit } = require('playwright');

const URL = process.env.WEB_URL ?? 'http://localhost:4173/';
const PW = 'Teste#2026';
const PIN = '470918';
const ok = (m) => console.log(`OK  ${m}`);
const exigir = (c, m) => { if (!c) throw new Error(m); };

async function entrar(p) {
  await p.goto(`${URL}#/entrar?perfil=director`);
  await p.locator('#email').fill('1011');
  await p.locator('#palavra-passe').fill(PW);
  await p.locator('#palavra-passe').press('Enter');
  const titulo = p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' });
  await Promise.race([titulo.waitFor(), p.locator('.disposicao h1').first().waitFor()]);
  if (await titulo.isVisible().catch(() => false)) {
    await p.locator('#pin-novo').fill(PIN);
    await p.locator('#pin-confirmar').fill(PIN);
    await p.locator('#pin-confirmar').press('Enter');
    const agoraNao = p.getByRole('button', { name: 'Agora não, só o PIN' });
    await Promise.race([agoraNao.waitFor(), titulo.waitFor({ state: 'hidden' })]);
    if (await agoraNao.isVisible().catch(() => false)) await agoraNao.click();
    await titulo.waitFor({ state: 'hidden' });
  }
}

const aula = (p, chave) => p.locator(`[data-chave="${chave}"]`);
const nome = (p, chave) => aula(p, chave).locator('strong').textContent();
const centro = async (p, chave) => { const b = await aula(p, chave).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

/** Abre o horário (gerado ou gravado) e espera que esteja pronto. */
async function abrir(p) {
  await p.goto(`${URL}#/horario`);
  await p.locator('button.aula:not(.mais)').first().waitFor({ timeout: 60000 });
  await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 60000 });
}

/** Põe a aula a meio do ecrã, sem o deslizar suave do Bootstrap. */
const aMeio = (p, chave) => aula(p, chave).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));

/** Procura uma aula e um lugar ocupado do estado pedido («pode» ou «nao»), tocando nas aulas uma a uma. */
async function procurar(p, estado, exigido = true) {
  const chaves = await p.locator('button.aula:not(.mais)').evaluateAll((l) => l.map((b) => b.dataset.chave));
  for (const de of chaves) {
    await aula(p, de).click();
    // «ficava tudo igual» também conta como «nao», mas aí não há choque para ver
    const para = await p.locator(`button.aula.${estado}:not(.vazia)`).evaluateAll((l, meu) => l
      .filter((b) => b.querySelector('strong').textContent !== document.querySelector(`[data-chave="${meu}"] strong`).textContent).map((b) => b.dataset.chave), de);
    await p.locator('[data-largar]').click();
    if (para.length) {
      // O lugar mais perto, com os dois à vista: com o período oposto, a tabela pode ser mais alta do que o ecrã
      const a = await centro(p, de);
      const longe = [];
      for (const chave of para) { const b = await centro(p, chave); longe.push([Math.hypot(b.x - a.x, b.y - a.y), chave]); }
      return { de, para: longe.sort((x, y) => x[0] - y[0])[0][1] };
    }
  }
  exigir(!exigido, `Nenhuma aula com um lugar «${estado}»`);
  return null;
}

/** As aulas que se tapam umas às outras ou que saem da tabela (lista vazia: está bem). */
const tapadas = (p) => p.evaluate(() => {
  const q = document.querySelector('.grelha-horario').getBoundingClientRect();
  const caixas = [...document.querySelectorAll('.grelha-horario td > .aula')].map((e) => [e.title || e.dataset.chave || 'vazia', e.getBoundingClientRect()]);
  return caixas.flatMap(([nome, a], i) => [
    ...(a.left < q.left - 1 || a.right > q.right + 1 || a.top < q.top - 1 || a.bottom > q.bottom + 1 ? [`${nome} sai da tabela`] : []),
    ...caixas.slice(i + 1).filter(([, b]) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).map(([outra]) => `${nome} e ${outra}`)]);
});

async function comRato(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } });
  const p = await ctx.newPage();
  await entrar(p);
  await abrir(p);
  const arrastar = async (de, para) => {
    await aMeio(p, de);
    const [a, b] = [await centro(p, de), await centro(p, para)];
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await p.mouse.move(b.x, b.y, { steps: 4 });
    exigir(await p.locator('.fantasma').isVisible(), 'A aula não segue o rato');
    await p.mouse.up();
  };

  // Uma turma em que uma aula choque com outra turma
  let mau = null;
  for (const t of await p.locator('#h-vista option[value^="t"]').evaluateAll((l) => l.map((o) => o.value))) {
    await p.locator('#h-vista').selectOption(t);
    mau = await procurar(p, 'nao', false);
    if (mau) break;
  }
  exigir(mau, 'Os dados fictícios precisam de um professor com duas turmas no mesmo turno');
  {
    const antes = await p.locator('.grelha-horario').textContent();
    await arrastar(mau.de, mau.para);
    exigir((await p.locator('[data-mao]').textContent()).includes('Não dá:'), 'Um lugar que choca não diz porquê');
    await p.locator('[data-largar]').click();
    exigir((await p.locator('.grelha-horario').textContent()) === antes, 'Um lugar que choca mudou o horário');
  }
  const { de, para } = await procurar(p, 'pode');
  const [a, b] = [await nome(p, de), await nome(p, para)];

  // Num ecrã baixo, levar a aula à borda de baixo desliza a página até ao resto da tabela
  await p.setViewportSize({ width: 1280, height: 420 });
  await p.locator('.mao').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
  {
    const primeira = await p.locator('button.aula:not(.mais)').first().boundingBox();
    await p.mouse.move(primeira.x + 20, primeira.y + 20);
    await p.mouse.down();
    await p.mouse.move(primeira.x + 40, 410, { steps: 4 });
    await p.waitForFunction(() => document.querySelector('.quadro').getBoundingClientRect().bottom <= window.innerHeight + 1, null, { timeout: 5000 });
    exigir(await p.locator('.mao').evaluate((e) => e.getBoundingClientRect().top >= -1), 'O cabeçalho com o motivo saiu do ecrã ao arrastar');
    await p.keyboard.press('Escape');
    await p.mouse.up();
  }
  await p.setViewportSize({ width: 1280, height: 1100 });
  await arrastar(de, para);
  await p.locator('[data-mudanca]').waitFor();
  exigir((await nome(p, para)) === a && (await nome(p, de)) === b, 'As duas aulas não trocaram');
  await p.locator('[data-gravar]').click();
  await p.locator('[data-publicar]:not([disabled])').waitFor();
  const vista = await p.locator('#h-vista').inputValue();
  await p.reload();
  await abrir(p);
  await p.locator('#h-vista').selectOption(vista);
  exigir((await nome(p, para)) === a && (await nome(p, de)) === b, 'A mudança não ficou gravada');

  // As células crescem com o cursor, sem a tabela mudar de tamanho (RF128)
  await p.mouse.move(2, 2);
  await aula(p, para).scrollIntoViewIfNeeded();
  await p.waitForTimeout(250);
  const tabela = async () => p.locator('.grelha-horario').boundingBox();
  const [t0, c0] = [await tabela(), await aula(p, para).boundingBox()];
  await p.mouse.move(c0.x + c0.width / 2, c0.y + c0.height / 2);
  await p.waitForTimeout(300);
  const [t1, c1] = [await tabela(), await aula(p, para).boundingBox()];
  exigir(c1.width > c0.width * 1.1, `A aula debaixo do cursor não cresceu (${Math.round(c0.width)} → ${Math.round(c1.width)} px)`);
  exigir(!(await tapadas(p)).length, `A aula que cresce tapa outra: ${(await tapadas(p))[0]}`);
  exigir(t0.height === t1.height && t0.width === t1.width && t0.y === t1.y, 'A tabela mudou de tamanho com o cursor');

  // Uma aula posta à mão no período oposto grava-se e não se perde ao gerar de novo (RF127)
  await p.locator('#h-vista').selectOption('t0');
  if (await p.locator('[data-abrir-oposto]').count()) await p.locator('[data-abrir-oposto]').click();
  let posta = null;
  for (const lugar of await p.locator('[data-mais]').evaluateAll((l) => l.map((x) => x.dataset.mais))) {
    await p.locator(`[data-mais="${lugar}"]`).click();
    await p.locator('#gh-disciplina').selectOption({ index: 1 });
    if (await p.locator('[data-por]').isEnabled()) { posta = lugar; break; }
  }
  exigir(posta, 'Nenhum quadrado do período oposto aceita uma aula');
  await p.locator('[data-por]').click();
  const noOposto = () => p.locator(`[data-lugar="${posta}"] strong`).textContent();
  await p.locator(`[data-lugar="${posta}"]`).waitFor();
  const qual = await noOposto();
  await p.locator('[data-gerar]').click();
  await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 60000 });
  exigir((await noOposto()) === qual, '«Gerar de novo» perdeu a aula posta no período oposto');
  await p.locator('[data-gravar]').click();
  await p.locator('[data-publicar]:not([disabled])').waitFor();
  await p.reload();
  await abrir(p);
  await p.locator('#h-vista').selectOption('t0');
  exigir((await noOposto()) === qual, 'A aula posta no período oposto não ficou gravada');
  ok('horário: as células crescem com o cursor sem a tabela saltar; uma aula no período oposto grava-se e não se perde');

  // Uma turma trancada fica igual ao gerar de novo, e continua trancada depois de gravar e voltar a abrir (RF130)
  const semana = () => p.locator('button.aula:not(.mais)').evaluateAll((l) => l.map((b) => `${b.dataset.lugar} ${b.title}`).join('|'));
  await p.locator('[data-trancar]').click();
  const trancada = await semana();
  await p.locator('[data-gerar]').click();
  await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 60000 });
  exigir((await semana()) === trancada, '«Gerar de novo» mexeu numa turma trancada');
  exigir(await aula(p, para).isDisabled(), 'Numa turma trancada ainda se pega numa aula');
  await p.locator('[data-gravar]').click();
  await p.locator('[data-publicar]:not([disabled])').waitFor();
  await p.reload();
  await abrir(p);
  await p.locator('#h-vista').selectOption('t0');
  exigir((await p.locator('[data-trancar]').textContent()).trim() === 'Destrancar' && (await semana()) === trancada, 'A turma trancada não ficou gravada');
  await p.locator('[data-trancar]').click();
  await p.locator('[data-gravar]').click(); // destrancada, para os testes seguintes
  await p.locator('[data-publicar]:not([disabled])').waitFor();
  ok('horário: uma turma trancada não muda ao gerar de novo e continua trancada depois de gravar');

  // As regras das disciplinas (RF131): a que acaba a segunda-feira passa a «nunca no fim»
  const regra = (disciplina) => p.locator('[data-regras]').getByLabel(disciplina, { exact: true });
  const ultimasDoDia = () => p.evaluate(() => {
    const fim = {};
    for (const b of document.querySelectorAll('button.aula[data-lugar]:not(.mais):not(.vazia)')) {
      const l = Number(b.dataset.lugar);
      if (l < 36 && !(fim[Math.floor(l / 6)]?.l > l)) fim[Math.floor(l / 6)] = { l, nome: b.querySelector('strong').textContent };
    }
    return Object.values(fim).map((x) => x.nome);
  });
  const nomeInteiro = await p.evaluate(() => [...document.querySelectorAll('button.aula[data-lugar]:not(.mais):not(.vazia)')].map((b) => [Number(b.dataset.lugar), b.title]).filter(([l]) => l < 6).sort((a, b) => b[0] - a[0])[0][1]);
  await p.locator('[data-regras] summary').click();
  const disciplina = (await p.locator('[data-regras] label').allTextContents()).filter((n) => nomeInteiro.includes(n)).sort((x, y) => y.length - x.length)[0];
  exigir(disciplina, `A última aula de segunda («${nomeInteiro}») não está nas regras`);
  const curto = (await ultimasDoDia())[0];
  await regra(disciplina).selectOption('nunca');
  await p.locator('[data-gravar-regras]').click();
  await p.locator('[data-regras-novas]').waitFor();
  await p.locator('[data-gerar]').click();
  await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 60000 });
  exigir(!(await p.locator('[data-causas]').count()), 'Com a regra nova não há horário');
  exigir(!(await ultimasDoDia()).includes(curto), `${disciplina} ainda acaba um dia`);
  await p.locator('[data-gravar]').click();
  await p.locator('[data-publicar]:not([disabled])').waitFor();
  await p.reload();
  await abrir(p);
  await p.locator('[data-regras] summary').click();
  exigir((await regra(disciplina).inputValue()) === 'nunca', 'A regra não ficou gravada');
  await p.locator('[data-repor-regras]').click();
  await p.locator('[data-gravar-regras]').click(); // como estava, para os testes seguintes
  await p.locator('[data-regras-novas]').waitFor();
  ok('horário: uma regra de uma disciplina muda, o gerador cumpre-a, grava-se e continua lá');
  // Os espaços da escola (RF132): um espaço para uma turma de cada vez, com uma disciplina que várias turmas têm
  await p.locator('[data-espacos] summary').click();
  await p.locator('[data-juntar-espaco]').click();
  await p.locator('#espaco-nome-0').fill('Sala de Informática');
  await p.locator('[data-juntar-disciplina]').selectOption({ label: disciplina });
  await p.locator('[data-gravar-espacos]').click();
  await p.locator('[data-espacos] summary').getByText('Sala de Informática (1 turma)').waitFor();
  await p.locator('[data-gerar]').click();
  await p.locator('[data-gerar]:not([disabled])').waitFor({ timeout: 60000 });
  exigir(!(await p.locator('[data-causas]').count()) && !(await p.locator('[data-espacos-cheios]').count()), 'Com o espaço registado não há horário');
  const horas = new Map();
  for (const t of await p.locator('#h-vista option[value^="t"]').evaluateAll((l) => l.map((o) => o.value))) {
    await p.locator('#h-vista').selectOption(t);
    for (const chave of await p.locator('button.aula[title*="Sala de Informática"]').evaluateAll((l) => l.map((b) => b.dataset.chave))) horas.set(chave, (horas.get(chave) ?? 0) + 1);
  }
  exigir(horas.size > 0 && [...horas.values()].every((n) => n === 1), 'Duas turmas ficaram no mesmo espaço à mesma hora');
  await p.locator('[data-gravar]').click();
  await p.locator('[data-publicar]:not([disabled])').waitFor();
  await p.reload();
  await abrir(p);
  await p.locator('[data-espacos] summary').click();
  exigir((await p.locator('#espaco-nome-0').inputValue()) === 'Sala de Informática', 'O espaço não ficou gravado');
  await p.locator('[data-tirar-espaco]').click();
  await p.locator('[data-gravar-espacos]').click(); // como estava, para os testes seguintes
  await p.locator('[data-espacos] summary').getByText('Nenhum registado').waitFor();
  ok('horário: um espaço para uma turma nunca tem duas, grava-se e continua lá');
  await ctx.close();
  ok(`horário, rato: arrastar troca, grava e continua lá; num lugar que choca, fica como estava e diz porquê`);
}

async function comDedo(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await entrar(p);
  await abrir(p);
  const cdp = await ctx.newCDPSession(p);
  const toque = (type, ponto) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ponto ? [ponto] : [] });
  const { de, para } = await procurar(p, 'pode');
  await aMeio(p, de);
  const [a, b] = [await nome(p, de), await nome(p, para)];

  // Deslizar logo: a página mexe-se e o horário fica como estava
  const y0 = await p.evaluate(() => window.scrollY);
  let c = await centro(p, de);
  await toque('touchStart', c);
  for (let i = 1; i <= 8; i += 1) await toque('touchMove', { x: c.x, y: c.y + i * 15 });
  await toque('touchEnd');
  await p.waitForTimeout(400);
  exigir((await p.evaluate(() => window.scrollY)) !== y0, 'Deslizar por cima da tabela deixou de mexer a página');
  exigir((await nome(p, de)) === a, 'Deslizar a página mudou uma aula');

  await aMeio(p, de);
  await p.waitForTimeout(200);
  c = await centro(p, de);
  const d = await centro(p, para);
  const topo = async () => (await p.locator('.grelha-horario').boundingBox()).y;
  const antes = await topo();
  await toque('touchStart', c);
  await p.waitForTimeout(450);
  exigir(await p.locator('.fantasma').isVisible(), 'O toque demorado não pega na aula');
  for (let i = 1; i <= 6; i += 1) await toque('touchMove', { x: c.x + ((d.x - c.x) * i) / 6, y: c.y + ((d.y - c.y) * i) / 6 });
  exigir(await p.locator('.fantasma').isVisible(), 'A aula não segue o dedo');
  await toque('touchEnd');
  await p.locator('[data-mudanca]').waitFor();
  exigir((await nome(p, para)) === a && (await nome(p, de)) === b, 'Com o dedo, as duas aulas não trocaram');
  exigir(Math.abs((await topo()) - antes) < 3, `A tabela saltou ${Math.round((await topo()) - antes)} px debaixo do dedo`);
  await ctx.close();
  ok('horário, dedo: um toque demorado arrasta a aula; deslizar logo só mexe a página');
}

async function noIphone(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await entrar(p);
  await abrir(p);
  const { de, para } = await procurar(p, 'pode');
  const [a, b] = [await nome(p, de), await nome(p, para)];
  await aMeio(p, de);
  await aula(p, de).tap();
  await aMeio(p, para);
  // Mede-se no momento em que o dedo toca: enquanto a aula cresce, o Playwright volta a tentar e desliza ele próprio a página
  await p.evaluate(() => window.addEventListener('pointerdown', () => { window.topoAoTocar = document.querySelector('.grelha-horario').getBoundingClientRect().top; }, { capture: true, once: true }));
  await aula(p, para).tap();
  await p.locator('[data-mudanca]').waitFor();
  const salto = (await p.locator('.grelha-horario').boundingBox()).y - (await p.evaluate(() => window.topoAoTocar));
  exigir(Math.abs(salto) < 3, `No iPhone, a tabela saltou ${Math.round(salto)} px`);
  exigir((await nome(p, para)) === a && (await nome(p, de)) === b, 'No iPhone, tocar em duas aulas não as trocou');
  await p.locator('[data-regras] summary').tap();
  await p.locator('[data-regras] select').first().waitFor();
  await p.locator('[data-espacos] summary').tap();
  await p.locator('[data-juntar-espaco]').tap();
  await p.locator('#espaco-nome-0').waitFor();
  exigir((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'A página ficou mais larga do que o ecrã');
  await p.locator('[data-anular]').tap();
  exigir((await nome(p, de)) === a, '«Anular» não voltou atrás');
  await ctx.close();
  ok('horário, iPhone (WebKit): tocar na aula e no lugar novo troca as duas; «Anular» volta atrás');
}

(async () => {
  const chrome = await chromium.launch();
  try { await comRato(chrome); await comDedo(chrome); } finally { await chrome.close(); }
  const safari = await webkit.launch();
  try { await noIphone(safari); } finally { await safari.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
