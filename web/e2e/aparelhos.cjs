// Aparelhos antigos, ecrãs pequenos e rede lenta (Chromium): as verificações que antes só se faziam à mão.
//  1. Ecrãs de 320 a 1440 px: nenhuma página tem scroll horizontal (o conteúdo cabe no ecrã).
//  2. Browser antigo (simulado: sem as funções recentes que os polyfills repõem): a aplicação abre, carrega os
//     polyfills uma vez e as páginas abrem sem erros.
//  3. Rede lenta: com dados guardados, a página mostra-os sem esperar pela rede, com o aviso; «Actualizar» refaz a
//     página com os dados que chegaram, sem recarregar a aplicação.
//  4. Dois aparelhos, a mesma aula: a lista de faltas antiga não desfaz a que o outro aparelho gravou (conflito de versão).
// Uso: npm run build && npm run preview, a API em memória (npm run dev:memoria), e node e2e/aparelhos.cjs
const { chromium } = require('playwright');

const URL = process.env.WEB_URL ?? 'http://localhost:4173/';
const API = process.env.API_URL ?? 'http://localhost:3000/api/v1';
const PW = 'Teste#2026';
const PIN = '470918';
const passos = [];
const ok = (m) => { passos.push(m); console.log(`OK  ${m}`); };

const CONTAS = {
  director: { conta: '1011', paginas: ['', 'turmas', 'alunos', 'utilizadores', 'configuracao', 'pagamentos', 'auditoria', 'distribuicao'] },
  professor: { conta: '1016', paginas: ['', 'turmas', 'lancar-notas', 'sem-internet', 'perfil'] },
  secretaria: { conta: '1014', paginas: ['', 'alunos', 'pagamentos', 'matriculas'] },
};
const LARGURAS = [320, 360, 768, 1024, 1440];
const PUBLICAS = ['entrar', 'privacidade', 'pedir-acesso'];

async function entrar(p, perfil, conta) {
  await p.goto(`${URL}#/entrar?perfil=${perfil}`);
  await p.locator('#email').fill(conta);
  await p.getByLabel('Palavra-passe').fill(PW);
  await p.getByRole('button', { name: 'Entrar', exact: true }).click();
  const titulo = p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' });
  await Promise.race([titulo.waitFor(), p.getByRole('heading', { name: /Olá/ }).waitFor()]);
  if (await titulo.isVisible().catch(() => false)) {
    await p.locator('#pin-novo').fill(PIN);
    await p.locator('#pin-confirmar').fill(PIN);
    await p.getByRole('button', { name: 'Guardar o PIN' }).click();
    const agoraNao = p.getByRole('button', { name: 'Agora não, só o PIN' });
    if (await agoraNao.isVisible().catch(() => false)) await agoraNao.click();
  }
  await p.getByRole('heading', { name: /Olá/ }).waitFor();
}

/** Abre a página e devolve quantos píxeis passa da largura do ecrã (0 = cabe). */
async function excesso(p, caminho) {
  await p.goto(`${URL}#/${caminho}`);
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(250);
  return p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function ecras(browser) {
  const falhas = [];
  for (const largura of LARGURAS) {
    const ctx = await browser.newContext({ viewport: { width: largura, height: 800 } });
    const p = await ctx.newPage();
    for (const c of PUBLICAS) {
      const px = await excesso(p, c);
      if (px > 1) falhas.push(`${largura}px #/${c}: +${px}px`);
    }
    await ctx.close();
  }
  for (const [perfil, { conta, paginas }] of Object.entries(CONTAS)) {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 800 } });
    const p = await ctx.newPage();
    await entrar(p, perfil, conta);
    for (const largura of LARGURAS) {
      await p.setViewportSize({ width: largura, height: 800 });
      for (const c of paginas) {
        const px = await excesso(p, c);
        if (px > 1) falhas.push(`${perfil} ${largura}px #/${c}: +${px}px`);
      }
    }
    await ctx.close();
  }
  if (falhas.length) throw new Error(`Scroll horizontal em:\n${falhas.join('\n')}`);
  ok(`ecrãs de ${LARGURAS.join(', ')} px: sem scroll horizontal (${PUBLICAS.length} páginas públicas e ${Object.keys(CONTAS).length} contas)`);
}

async function browserAntigo(browser) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block' });
  // Um Chrome antigo: as funções recentes não existem até os polyfills as reporem
  await ctx.addInitScript(() => {
    delete Array.prototype.at; delete Array.prototype.findLast; delete Array.prototype.toSorted;
    delete Object.hasOwn; delete Object.groupBy; delete String.prototype.replaceAll; delete Promise.allSettled;
  });
  const p = await ctx.newPage();
  const erros = [];
  let polyfills = 0;
  p.on('pageerror', (e) => erros.push(e.message));
  p.on('request', (r) => { if (/polyfills-[^/]+\.js$/.test(r.url())) polyfills += 1; });
  await entrar(p, 'director', '1011');
  for (const c of ['turmas', 'alunos', 'pagamentos', 'configuracao']) {
    await p.goto(`${URL}#/${c}`);
    await p.waitForLoadState('networkidle').catch(() => {});
  }
  if (await p.locator('#browser-antigo').isVisible()) throw new Error('Apareceu o aviso de browser antigo');
  if (polyfills !== 1) throw new Error(`Os polyfills foram pedidos ${polyfills} vezes (esperava-se 1)`);
  if (erros.length) throw new Error(`Erros na página:\n${erros.join('\n')}`);
  ok('browser antigo (simulado): polyfills pedidos uma vez, 4 páginas sem erros, sem o aviso de browser antigo');
  await ctx.close();
}

async function redeLenta(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 800 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await entrar(p, 'director', '1011');
  await p.goto(`${URL}#/turmas`);
  const turma = p.locator('main a[href*="#/turmas/"]:visible').first();
  await turma.waitFor();
  await p.waitForLoadState('networkidle');
  // Segunda visita com rede: fica guardado também o que a página pede mais tarde (os alunos, para a nova turma)
  await p.goto(`${URL}#/`);
  await p.waitForLoadState('networkidle');
  await p.goto(`${URL}#/turmas`);
  await turma.waitFor();
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(1000);
  // A partir daqui, cada resposta da API demora 8 segundos
  await ctx.route(/\/api\/v1\//, async (r) => { await new Promise((ok2) => { setTimeout(ok2, 8000); }); await r.continue().catch(() => {}); });
  await p.evaluate(() => { window.semRecarregar = true; });
  await p.goto(`${URL}#/`);
  const inicio = Date.now();
  await p.goto(`${URL}#/turmas`);
  await p.locator('#rede-lenta').waitFor({ timeout: 7500 });
  await turma.waitFor({ timeout: 1500 });
  const ms = Date.now() - inicio;
  if (ms > 7000) throw new Error(`Os dados guardados demoraram ${ms} ms`);
  await p.getByText('Já chegaram os dados novos.').waitFor({ timeout: 15000 });
  await p.locator('#rede-lenta').getByRole('button', { name: 'Actualizar' }).click();
  await p.locator('#rede-lenta').waitFor({ state: 'detached', timeout: 3000 });
  if (!(await p.evaluate(() => window.semRecarregar === true))) throw new Error('«Actualizar» recarregou a aplicação inteira');
  ok(`rede lenta (8 s por resposta): dados guardados à vista em ${(ms / 1000).toFixed(1)} s; «Actualizar» refaz a página sem a recarregar`);
  await ctx.close();
}

async function doisAparelhos(browser) {
  const [A, B] = await Promise.all([1, 2].map(async () => (await browser.newContext({ serviceWorkers: 'block' })).newPage()));
  await entrar(A, 'professor', '1016');
  await entrar(B, 'professor', '1016');
  const token = await A.evaluate(() => JSON.parse(localStorage.getItem('gestao-escolar.token')).token);
  const turmas = await (await fetch(`${API}/turmas`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const url = `${URL}#/turmas/${(turmas.dados ?? turmas)[0].id}/faltas`;
  for (const p of [A, B]) { await p.goto(url); await p.locator('#f-disc').waitFor(); await p.waitForLoadState('networkidle'); }
  const disciplina = await A.locator('#f-disc option:not([disabled])').first().getAttribute('value');
  // Um dia sem faltas marcadas (o 5.º dia do 1.º trimestre dos dados de teste, que começa no dia 1 de há dois meses):
  // a aula está vazia nos dois aparelhos
  const h = new Date();
  const dia = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - 2, 5)).toISOString().slice(0, 10);
  for (const p of [A, B]) {
    await p.selectOption('#f-disc', disciplina);
    await p.locator('#f-dia').fill(dia);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(300);
  }
  const gravar = (p) => p.getByRole('button', { name: /^Gravar \(/ });
  const alunos = (p) => p.locator('.presenca input[type=checkbox]');
  await alunos(B).first().check();
  await gravar(B).click();
  await B.getByText(/gravadas/).waitFor();
  let aviso = '';
  A.once('dialog', async (d) => { aviso = d.message(); await d.dismiss(); });
  await alunos(A).nth(1).check();
  await gravar(A).click();
  await A.waitForFunction(() => document.querySelectorAll('.presenca input:checked').length === 1 && document.querySelector('.presenca input').checked);
  if (!/alteradas depois de as abrir/.test(aviso)) throw new Error(`Sem aviso de conflito (aviso: «${aviso}»)`);
  // Depois de ver as actuais, grava normalmente
  await alunos(A).nth(1).check();
  await gravar(A).click();
  await A.getByText(/gravadas/).waitFor();
  if ((await alunos(A).evaluateAll((l) => l.filter((i) => i.checked).length)) !== 2) throw new Error('A gravação depois de recarregar não ficou com as duas faltas');
  ok('dois aparelhos, a mesma aula: a lista antiga é recusada com aviso, mostra as faltas actuais e grava depois');
  await Promise.all([A.context().close(), B.context().close()]);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await ecras(browser);
    await browserAntigo(browser);
    await redeLenta(browser);
    await doisAparelhos(browser);
    console.log(`\n${passos.length} verificações OK`);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
