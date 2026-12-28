// Aparelhos antigos, ecrãs pequenos e rede lenta (Chromium): as verificações que antes só se faziam à mão.
//  1. Ecrãs de 320 a 1440 px: nenhuma página tem scroll horizontal (o conteúdo cabe no ecrã).
//  2. Browser antigo (simulado: sem as funções recentes que os polyfills repõem): a aplicação abre, carrega os
//     polyfills uma vez e as páginas abrem sem erros.
//  3. Rede lenta: com dados guardados, a página mostra-os sem esperar pela rede, com o aviso; «Actualizar» refaz a
//     página com os dados que chegaram, sem recarregar a aplicação.
//  4. Dois aparelhos, a mesma aula: a lista de faltas antiga não desfaz a que o outro aparelho gravou (conflito de versão).
//  5. Browser sem «gap» em flex (Chrome 64–83, iOS 12 a 14.0, simulado): os elementos não ficam colados nem fora do
//     sítio que tinham com o gap.
// Uso: npm run build && npm run preview, a API em memória (npm run dev:memoria), e node e2e/aparelhos.cjs
const { chromium } = require('playwright');

const URL = process.env.WEB_URL ?? 'http://localhost:4173/';
const API = process.env.API_URL ?? 'http://localhost:3000/api/v1';
const PW = 'Teste#2026';
const PIN = '470918';
const passos = [];
const ok = (m) => { passos.push(m); console.log(`OK  ${m}`); };

const CONTAS = {
  director: { conta: '1011', paginas: ['', 'turmas', 'alunos', 'utilizadores', 'configuracao', 'pagamentos', 'auditoria', 'distribuicao', 'horario'] },
  professor: { conta: '1016', paginas: ['', 'turmas', 'lancar-notas', 'sem-internet', 'perfil', 'o-meu-horario'] },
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

/**
 * Simula um browser sem «gap» em flex na página aberta: guarda o gap de cada elemento flex, desliga o gap, marca o
 * <html> com sem-gap-flex e trata o texto solto (como util/gapFlex.js), e compara as posições dos filhos com as de antes.
 */
function medirSemGap() {
  const visivel = (c) => { const r = c.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !/absolute|fixed/.test(getComputedStyle(c).position); };
  // Um filho que é ele próprio um grupo flex-wrap começa mais à esquerda de propósito (a compensação das margens dos
  // seus filhos): conta o seu conteúdo (texto e elementos lá dentro), que fica no mesmo sítio, e não a caixa
  const conteudo = (c) => {
    const r = document.createRange();
    r.selectNodeContents(c);
    const q = r.getBoundingClientRect();
    return q.width && q.height ? q : c.getBoundingClientRect();
  };
  const grupos = new Set();
  // Texto solto (por exemplo um ícone seguido de texto) também é um item do flex: conta a caixa do texto
  const caixaTexto = (t) => { const r = document.createRange(); r.selectNodeContents(t); return r.getBoundingClientRect(); };
  const posicoes = (el) => [...el.childNodes]
    .filter((n) => (n.nodeType === 1 ? visivel(n) : n.nodeType === 3 && n.textContent.trim()))
    .map((n) => (n.nodeType === 3 ? caixaTexto(n) : grupos.has(n) ? conteudo(n) : n.getBoundingClientRect()));
  const flex = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (!/flex/.test(cs.display) || !el.getBoundingClientRect().width) continue;
    const coluna = parseFloat(cs.columnGap) || 0;
    const linha = parseFloat(cs.rowGap) || 0;
    if (coluna + linha === 0) continue;
    const emColuna = cs.flexDirection.startsWith('column');
    const quebra = cs.flexWrap === 'wrap' && !emColuna;
    flex.push({ el, coluna, linha, emColuna, quebra });
    if (quebra) grupos.add(el);
  }
  for (const f of flex) f.antes = posicoes(f.el);
  // Sem gap em flex (no próprio elemento, para vencer também o !important das classes gap-N do Bootstrap)
  for (const { el } of flex) { el.style.setProperty('row-gap', '0', 'important'); el.style.setProperty('column-gap', '0', 'important'); }
  window.pjschoolSemGapFlex();
  const diferentes = [];
  for (const { el, coluna, linha, emColuna, quebra, antes } of flex) {
    const depois = posicoes(el);
    let motivo = depois.length !== antes.length ? 'filhos' : '';
    for (let i = 1; !motivo && i < depois.length; i += 1) {
      const [a, b] = [depois[i - 1], depois[i]];
      // Colados: dois filhos lado a lado (ou um por baixo do outro) sem metade do espaço do gap
      const mesmaLinha = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      if (coluna && mesmaLinha && b.left > a.left && b.left - a.right < coluna / 2) motivo = 'colados';
      if (linha && !mesmaLinha && b.top > a.top && b.top - a.bottom < linha / 2 && Math.min(a.right, b.right) > Math.max(a.left, b.left)) motivo = 'colados';
      // Fora do sítio: mais longe do que o próprio gap da posição que tinham com o gap (uma linha seguinte que começa
      // um pouco para dentro, nas caixas com fundo ou borda, fica dentro deste limite)
      // (num grupo de uma só linha, só no eixo do gap: no outro, a diferença vem de o texto mudar de linha)
      const dx = (b.left - depois[0].left) - (antes[i].left - antes[0].left);
      const dy = (b.top - depois[0].top) - (antes[i].top - antes[0].top);
      const foraX = Math.abs(dx) > Math.max(coluna, 2) + 1;
      const foraY = Math.abs(dy) > Math.max(linha, 2) + 1;
      // Numa só linha, um filho pode encolher (o pai deu-lhe menos largura): só conta se o espaço entre os dois mudou
      const [x, y] = [antes[i - 1], antes[i]];
      const espacoMudou = Math.abs(emColuna ? (b.top - a.bottom) - (y.top - x.bottom) : (b.left - a.right) - (y.left - x.right)) > 2;
      if (quebra ? foraX || foraY : (emColuna ? foraY : foraX) && espacoMudou) motivo = `fora do sítio (${Math.round(dx)}, ${Math.round(dy)} px)`;
    }
    if (motivo) diferentes.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${motivo}`);
  }
  return { diferentes, excesso: document.documentElement.scrollWidth - window.innerWidth, medidos: flex.length };
}

async function semGapFlex(browser) {
  const falhas = [];
  const PARADO = '*,*::before,*::after{animation-play-state:paused!important;transition:none!important}';
  let medidos = 0;
  const medir = async (p, nome) => {
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.addStyleTag({ content: PARADO });
    await p.waitForTimeout(250);
    const r = await p.evaluate(medirSemGap);
    medidos += r.medidos;
    if (r.diferentes.length) falhas.push(`${nome}: ${[...new Set(r.diferentes)].join(', ')}`);
    if (r.excesso > 1) falhas.push(`${nome}: scroll horizontal +${r.excesso}px`);
  };
  for (const largura of [360, 1280]) {
    const ctx = await browser.newContext({ viewport: { width: largura, height: 800 }, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    // Recarrega cada página: a medição deixa a anterior sem gap
    for (const c of PUBLICAS) { await p.goto(`${URL}#/${c}`); await p.reload(); await medir(p, `${largura}px #/${c}`); }
    await p.goto(URL); await p.reload(); await medir(p, `${largura}px página inicial`);
    await ctx.close();
    for (const [perfil, { conta, paginas }] of Object.entries(CONTAS)) {
      const c2 = await browser.newContext({ viewport: { width: largura, height: 800 }, serviceWorkers: 'block' });
      const q = await c2.newPage();
      await entrar(q, perfil, conta);
      for (const c of paginas) { await q.goto(`${URL}#/${c}`); await q.reload(); await medir(q, `${perfil} ${largura}px #/${c}`); }
      if (largura < 992) {
        // O menu aberto no telemóvel
        await q.goto(`${URL}#/`); await q.reload();
        await q.getByRole('button', { name: 'Abrir o menu' }).click();
        await medir(q, `${perfil} ${largura}px menu aberto`);
      }
      await c2.close();
    }
  }
  if (falhas.length) throw new Error(`Sem «gap» em flex:\n${falhas.join('\n')}`);
  ok(`browser sem «gap» em flex (simulado): ${medidos} grupos medidos, nenhum com elementos colados ou fora do sítio, sem scroll horizontal`);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await ecras(browser);
    await browserAntigo(browser);
    await redeLenta(browser);
    await doisAparelhos(browser);
    await semGapFlex(browser);
    console.log(`\n${passos.length} verificações OK`);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
