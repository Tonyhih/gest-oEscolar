// O ecrã do iPhone, no motor do Safari (WebKit), em 390x844 e 414x896: as páginas de cada perfil.
//  1. Nenhuma página é mais larga do que o ecrã.
//  2. As listas passam a cartões: nenhum botão fica fora do ecrã, à espera de se deslizar para o lado.
//  3. Todos os campos têm letra de 16 px ou mais (abaixo disso, o Safari do iPhone aproxima a página ao tocar).
//  4. A barra de cima vai de ponta a ponta.
//  5. «Editar» uma escola traz o formulário para o ecrã.
//  6. No fim do ano, a situação do aluno (transitou ou não) cabe no ecrã, no princípio do Início do portal.
//  7. O PIN não é um campo de palavra-passe nem é tapado pelo CSS: mostra pontos (o iPhone guardava-o por cima da
//     palavra-passe da conta).
// O WebKit do Playwright não é o iPhone: a barra de endereços, o teclado e o zoom ao tocar só se vêem num aparelho.
// Uso: npm run build && npm run preview, a API em memória (npm run dev:memoria), e node e2e/iphone.cjs
const { webkit } = require('playwright');

const URL = process.env.WEB_URL ?? 'http://localhost:4173/';
const PW = 'Teste#2026';
const PIN = '470918';
const ECRAS = [{ width: 390, height: 844 }, { width: 414, height: 896 }];
const PUBLICAS = ['', '#/entrar', '#/entrar?perfil=director', '#/entrar?perfil=encarregado', '#/plataforma/entrar', '#/recuperar', '#/pedir-acesso', '#/privacidade'];
const SEPARADORES = ['anos', 'classes', 'turmas', 'cursos', 'planos', 'carga', 'escola', 'permissoes'].map((s) => `configuracao?separador=${s}`);
const CONTAS = [
  { perfil: 'plataforma', conta: 'admin@plataforma.test', paginas: ['plataforma/escolas', 'plataforma/cobranca', 'plataforma/acesso-restrito'] },
  { perfil: 'director', conta: '1011', paginas: ['', ...SEPARADORES, 'distribuicao', 'horario', 'matriculas', 'credenciais', 'alunos', 'utilizadores', 'pagamentos', 'acompanhamento', 'conselhos', 'mapa-geral', 'auditoria', 'perfil'] },
  { perfil: 'secretaria', conta: '1014', paginas: ['', 'alunos', 'matriculas', 'pagamentos', 'pedidos-documentos'] },
  { perfil: 'professor', conta: '1016', paginas: ['', 'turmas', 'lancar-notas', 'direccao-turma', 'conselhos', 'auditoria-notas', 'o-meu-horario'] },
  { perfil: 'aluno', conta: 'LDA-101-0008', paginas: ['portal', 'portal/notas', 'portal/faltas', 'portal/propinas', 'portal/provas', 'portal/avisos'] },
];

async function entrar(p, { perfil, conta }) {
  await p.goto(perfil === 'plataforma' ? `${URL}#/plataforma/entrar` : `${URL}#/entrar?perfil=${perfil}`);
  await p.locator('#email').fill(conta);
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

/** O que está mal na página aberta (lista vazia: está bem). */
function problemas() {
  const largura = window.innerWidth;
  const visivel = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const nome = (e) => (e.innerText || e.getAttribute('aria-label') || e.id || e.className || e.tagName).toString().replace(/\s+/g, ' ').trim().slice(0, 40);
  const lista = [];
  const excesso = document.documentElement.scrollWidth - largura;
  if (excesso > 1) lista.push(`${excesso}px mais larga do que o ecrã`);
  for (const caixa of document.querySelectorAll('.tabela-cartoes')) {
    if ([...caixa.querySelectorAll('tbody td:not([colspan])')].some((c) => !c.hasAttribute('data-rotulo'))) lista.push('um cartão sem os nomes das colunas');
    for (const b of caixa.querySelectorAll('a, button, input, select')) {
      if (visivel(b) && b.getBoundingClientRect().right > largura) lista.push(`«${nome(b)}» fora do ecrã`);
    }
  }
  for (const c of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea')) {
    if (visivel(c) && parseFloat(getComputedStyle(c).fontSize) < 16) lista.push(`campo «${nome(c)}» com ${getComputedStyle(c).fontSize}`);
  }
  const barra = document.querySelector('.lateral');
  if (barra && visivel(barra)) {
    const r = barra.getBoundingClientRect();
    if (r.left > 0.5 || r.right < largura - 0.5) lista.push('a barra de cima não vai de ponta a ponta');
  }
  return [...new Set(lista)];
}

async function ver(p, endereco, falhas, onde) {
  await p.goto(`${URL}${endereco}`);
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(250);
  const mal = await p.evaluate(problemas);
  if (mal.length) falhas.push(`${onde} ${endereco || '/'}: ${mal.join('; ')}`);
}

async function percorrer(browser, conta, falhas) {
  const ctx = await browser.newContext({ viewport: ECRAS[0], hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  if (conta) await entrar(p, conta);
  for (const ecra of ECRAS) {
    await p.setViewportSize(ecra);
    for (const c of conta ? conta.paginas.map((x) => `#/${x}`) : PUBLICAS) await ver(p, c, falhas, `${conta?.conta ?? 'sem sessão'} ${ecra.width}px`);
  }
  await ctx.close();
}

/**
 * O que o Safari vê nos campos do PIN: texto simples, sem tapar pelo CSS (o Safari também guarda esses como a
 * palavra-passe do site) e só com pontos (os algarismos não estão no campo).
 */
async function pinTapado(p, ids, onde) {
  for (const id of ids) {
    const c = await p.locator(`#${id}`).evaluate((e) => ({ tipo: e.type, tapado: getComputedStyle(e).webkitTextSecurity, valor: e.value }));
    if (c.tipo !== 'text' || (c.tapado && c.tapado !== 'none') || !/^•*$/.test(c.valor)) {
      throw new Error(`PIN (${onde}): #${id} é «${c.tipo}», tapado pelo CSS: «${c.tapado}», com «${c.valor}»`);
    }
  }
}

async function pinForaDasPalavrasPasse(browser) {
  const ctx = await browser.newContext({ viewport: ECRAS[0], hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.goto(`${URL}#/entrar?perfil=secretaria`);
  await p.locator('#email').fill('1014');
  await p.locator('#palavra-passe').fill(PW);
  await p.locator('#palavra-passe').press('Enter');
  await p.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' }).waitFor();
  await pinTapado(p, ['pin-novo', 'pin-confirmar'], 'criar');
  // Logo depois de entrar, quando o iPhone propõe guardar a palavra-passe, não há outro campo desses no ecrã
  if (await p.locator('input[type=password]').count()) throw new Error('Há um campo de palavra-passe no ecrã do PIN');
  await p.locator('#pin-novo').pressSequentially('47a0918999');
  // Só aceita 6 algarismos, e no campo ficam só os pontos
  if (await p.locator('#pin-novo').inputValue() !== '••••••') throw new Error('O campo do PIN devia ter 6 pontos, e nunca os algarismos');
  await p.locator('#pin-confirmar').fill(PIN);
  await p.locator('#pin-confirmar').press('Enter');
  const agoraNao = p.getByRole('button', { name: 'Agora não, só o PIN' });
  await Promise.race([agoraNao.waitFor(), p.locator('.disposicao h1').first().waitFor()]);
  if (await agoraNao.isVisible().catch(() => false)) await agoraNao.click();
  await p.locator('.ecra-bloqueio').waitFor({ state: 'detached' });
  await p.goto(`${URL}#/perfil`);
  await p.getByRole('button', { name: 'Mudar o PIN' }).click();
  await pinTapado(p, ['pin-actual', 'pin-novo-perfil', 'pin-repetir-perfil'], 'Perfil');
  // Mudar a palavra-passe: o formulário diz de que conta é, com o que se escreveu ao entrar
  await p.goto(`${URL}#/trocar-palavra-passe`);
  const conta = p.locator('input[autocomplete=username]');
  if (await conta.inputValue() !== '1014') throw new Error(`Mudar a palavra-passe: conta «${await conta.inputValue()}», esperada «1014»`);
  await ctx.close();
}

/** A situação no fim do ano: os dados de teste não têm o 3.º trimestre publicado, por isso junta-se à resposta da API. */
async function situacaoDoAluno(browser) {
  const aluno = CONTAS.find((c) => c.perfil === 'aluno');
  const AVISOS = {
    transita: { motivos: [], frase: 'Parabéns, você transitou!' },
    nao_transita: { motivos: ['Mais de 2 negativas.', 'Negativa numa disciplina-chave.'], frase: 'Oops, você não transitou.' },
    pendente: { motivos: ['O resultado sai depois do conselho de notas.'], aguarda: 'conselho', frase: 'A sua situação ainda não está decidida' },
  };
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const ctx = await browser.newContext({ viewport: ECRAS[0], hasTouch: true, serviceWorkers: 'block', reducedMotion });
    const p = await ctx.newPage();
    let situacao = 'transita';
    await p.route(/\/portal\/alunos\/[^/?]+$/, async (rota) => {
      const resposta = await rota.fetch();
      await rota.fulfill({ response: resposta, json: { ...(await resposta.json()), situacao: { situacao, negativas: 0, motivos: AVISOS[situacao].motivos, aguarda: AVISOS[situacao].aguarda } } });
    });
    await entrar(p, aluno);
    for (situacao of Object.keys(AVISOS)) {
      for (const ecra of [{ width: 320, height: 568 }, ...ECRAS]) {
        const onde = `Situação «${situacao}» ${ecra.width}px (movimento: ${reducedMotion})`;
        await p.setViewportSize(ecra);
        // Sai e volta ao portal, para pedir os dados outra vez
        await p.goto(`${URL}#/perfil`);
        await p.goto(`${URL}#/portal`);
        const aviso = p.locator(`[data-situacao="${situacao}"]`);
        await aviso.waitFor();
        const festejo = situacao === 'transita' && reducedMotion === 'no-preference';
        if (festejo) await p.locator('canvas[data-festejo]').waitFor({ state: 'attached' });
        const frase = (await aviso.locator('h2').innerText()).replace(/\s+/g, ' ').trim();
        if (frase !== AVISOS[situacao].frase) throw new Error(`${onde}: «${frase}»`);
        const mal = await p.evaluate(problemas);
        if (mal.length) throw new Error(`${onde}: ${mal.join('; ')}`);
        const cabe = await aviso.evaluate((e) => {
          const h = e.querySelector('h2');
          const r = e.getBoundingClientRect();
          return h.scrollWidth <= h.clientWidth && r.top < window.innerHeight && r.bottom <= document.querySelector('.indicadores').getBoundingClientRect().top;
        });
        if (!cabe) throw new Error(`${onde}: a frase não cabe no cartão, ou o cartão não está no princípio da página`);
        // O festejo não prende os toques e acaba sozinho; sem ele, não há tela nenhuma
        if (festejo && ecra === ECRAS[0]) await p.locator('canvas[data-festejo]').waitFor({ state: 'detached', timeout: 20000 });
        if (!festejo && await p.locator('canvas[data-festejo]').count()) throw new Error(`${onde}: não devia haver festejo`);
      }
    }
    // Um pedido ainda a meio quando a página fecha não é uma falha: tudo o que se verifica já foi verificado
    await p.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
  }
}

async function editarEscola(browser) {
  const ctx = await browser.newContext({ viewport: ECRAS[0], hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await entrar(p, CONTAS[0]);
  await p.goto(`${URL}#/plataforma/escolas`);
  await p.getByRole('button', { name: 'Editar' }).first().click();
  await p.waitForFunction(() => {
    const r = document.getElementById('edicao-titulo')?.getBoundingClientRect();
    return r && r.top >= document.querySelector('.lateral').getBoundingClientRect().bottom && r.bottom <= window.innerHeight;
  }, null, { timeout: 5000 });
  await ctx.close();
}

(async () => {
  const browser = await webkit.launch();
  try {
    const falhas = [];
    await percorrer(browser, null, falhas);
    for (const conta of CONTAS) await percorrer(browser, conta, falhas);
    if (falhas.length) throw new Error(`No ecrã do iPhone:\n${falhas.join('\n')}`);
    const paginas = PUBLICAS.length + CONTAS.reduce((n, c) => n + c.paginas.length, 0);
    console.log(`OK  iPhone (WebKit, ${ECRAS.map((e) => e.width).join(' e ')} px): ${paginas} páginas cabem no ecrã, sem botões escondidos nem campos com letra pequena`);
    await pinForaDasPalavrasPasse(browser);
    console.log('OK  iPhone: o PIN fica tapado sem ser um campo de palavra-passe, e mudar a palavra-passe diz de que conta é');
    await situacaoDoAluno(browser);
    console.log('OK  iPhone (320, 390 e 414 px): a situação do aluno no fim do ano cabe no princípio do portal, com e sem «reduzir movimento»');
    await editarEscola(browser);
    console.log('OK  iPhone: «Editar» uma escola traz o formulário para o ecrã, por baixo da barra');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
