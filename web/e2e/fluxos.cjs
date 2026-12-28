// Teste de ponta a ponta no browser (Playwright): percorre os fluxos principais com vários perfis.
// Pré-requisitos: API em memória (cd api && npm run dev:memoria), front-end compilado e servido
// (npm run build && npm run preview) e o Playwright (npm i -D playwright && npx playwright install chromium).
// Uso: npm run e2e   (os dados mudam: reinicie a API em memória antes de repetir)
const { chromium } = require('playwright');
const OUT = process.env.CAPTURAS ?? require('path').join(__dirname, 'capturas');
require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.WEB_URL ?? 'http://localhost:4173/';
const PW = 'Teste#2026';
const PIN = '470918';
// 401 (login errado), 403 (conta de outro perfil), 409 (conflito) e a falta de rede são provocados de propósito.
// Sem rede, o service worker serve os ícones pedidos com «?v=2» a partir da cache (sw-modelo.js, soVersaoNaQuery);
// fica na lista por segurança, para versões antigas do service worker ainda instaladas.
const ERROS_CONHECIDOS = /status of 40[139]|ERR_INTERNET_DISCONNECTED|ERR_FAILED \(http:\/\/localhost:4173\/icones\/icone\.svg\?v=2,/;
const erros = [];
const passos = [];
const ok = (m) => { passos.push('OK  ' + m); console.log('OK  ' + m); };

/** A pauta do portal no ecrã do iPhone (390 px): o HTML de cada trimestre publicado e do ano, e o tamanho de cada parte. */
async function pautaNoIphone(p) {
  const antes = p.viewportSize();
  await p.setViewportSize({ width: 390, height: 844 });
  const seccao = p.locator('section[aria-labelledby="t-notas"]');
  const vistas = {};
  for (const v of await seccao.locator('.vistas label').allInnerTexts()) {
    await seccao.locator('.vistas label', { hasText: v }).click();
    if (v.trim() !== 'Ano') await seccao.locator('[data-cartao-disciplina]').first().waitFor();
    await p.mouse.move(0, 0);
    await p.waitForTimeout(400); // fim das transições dos botões
    vistas[v] = await seccao.evaluate((s) => ({
      html: s.innerHTML,
      medidas: [...s.querySelectorAll('*')].map((e) => { const c = e.getBoundingClientRect(); return `${e.tagName} ${Math.round(c.width)}x${Math.round(c.height)}`; }),
    }));
  }
  await p.setViewportSize(antes);
  return { aluno: await p.locator('.cabecalho h2').innerText(), vistas };
}

async function novaPagina(browser, opcoes = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...opcoes });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') erros.push(`[consola] ${m.text()} (${m.location().url || '?'}, depois de ${passos.length} passos)`); });
  page.on('pageerror', (e) => erros.push(`[página] ${e.message}`));
  // Depois de cada entrada, a aplicação pede o PIN deste aparelho: cria-o sozinho (o bloqueio testa-se à parte)
  await page.addLocatorHandler(page.getByRole('heading', { name: 'Proteja a sua conta neste aparelho' }), async () => {
    await page.locator('#pin-novo').fill(PIN);
    await page.locator('#pin-confirmar').fill(PIN);
    await page.getByRole('button', { name: 'Guardar o PIN' }).click();
  });
  await page.addLocatorHandler(page.getByRole('heading', { name: 'Usar a impressão digital ou o rosto?' }), async () => {
    await page.getByRole('button', { name: 'Agora não, só o PIN' }).click();
  });
  return page;
}
// Opção do ecrã de entrada de cada conta de teste: a API recusa contas de outro perfil
function perfilDe(email) {
  if (email.startsWith('admin@')) return 'plataforma';
  if (email.startsWith('director@')) return 'director';
  if (email.startsWith('subpedagogico@')) return 'subdirector_pedagogico';
  if (email.startsWith('subadministrativo@')) return 'subdirector_administrativo';
  if (email.startsWith('coordenador@')) return 'coordenador';
  if (email.startsWith('secretaria@')) return 'secretaria';
  if (email.endsWith('@familia.test')) return 'encarregado';
  return 'professor';
}
// A equipa da escola entra com o utilizador, o telemóvel ou o email; os testes usam os números fixos das contas de
// teste (NUMEROS_DEMO em api/scripts/demonstracao/seed.js)
const NUMEROS = {
  'director@lda101.test': '1011', 'subpedagogico@lda101.test': '1012', 'subadministrativo@lda101.test': '1013',
  'secretaria@lda101.test': '1014', 'lurdes@lda101.test': '1015', 'adao@lda101.test': '1016',
  'director@hbo201.test': '2011', 'secretaria@hbo201.test': '2012', 'coordenador@hbo201.test': '2013',
  'rui@hbo201.test': '2014', 'marta@hbo201.test': '2015',
  'director@dem301.test': '3011', 'secretaria@dem301.test': '3012', 'prof.mat@dem301.test': '3013',
};
// O director abre as turmas em Configuração › Turmas (saíram do menu dele)
async function turmasDoDirector(page) {
  if (await page.getByRole('link', { name: 'Turmas', exact: true }).count()) throw new Error('O menu do director não devia ter «Turmas»');
  await page.getByRole('link', { name: 'Configuração', exact: true }).click();
  await page.getByRole('tab', { name: 'Turmas', exact: true }).click();
  await page.getByRole('heading', { name: 'Turmas', level: 2 }).waitFor();
}

async function entrar(page, email) {
  // A administração da plataforma tem a sua entrada, fora do ecrã da escola
  await page.goto(perfilDe(email) === 'plataforma' ? `${URL}#/plataforma/entrar` : `${URL}#/entrar?perfil=${perfilDe(email)}`);
  await page.locator('#email').fill(NUMEROS[email] ?? email);
  await page.getByLabel('Palavra-passe').fill(PW);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('heading', { name: /Olá/ }).waitFor();
}

let telJoana = '';
let processoKiala = '';
(async () => {
  // O calendário dos dados de teste é relativo a hoje (o mesmo que a API usa no seed)
  const { calendarioDemo } = await import('../../api/src/bd/calendario-demo.js');
  const CAL = calendarioDemo();
  const browser = await chromium.launch();
  try {
    // 1. Login errado e login da secretaria
    let p = await novaPagina(browser);
    await p.goto(URL);
    // Página inicial pública (sem sessão): o texto para o Google e o botão «Entrar», que abre a aplicação
    await p.getByRole('heading', { level: 1, name: 'PJschool: o melhor, mais simples, eficiente e moderno sistema de gestão escolar angolano' }).waitFor();
    await p.locator('.pi-topo').getByRole('link', { name: 'Entrar' }).click();
    ok('a página inicial pública abre sem sessão e o «Entrar» leva à aplicação');
    // Landing: perfis, «Iniciar sessão» → escolher o perfil → formulário e «Como aceder»
    await p.getByRole('heading', { name: 'Escolha o seu perfil' }).waitFor();
    for (const nome of ['director', 'professor', 'secretária', 'aluno', 'encarregado'])
      await p.locator('#perfis').getByRole('button', { name: `Entrar como ${nome}` }).waitFor();
    await p.screenshot({ path: `${OUT}/00-landing.png` });
    await p.getByRole('button', { name: 'Iniciar sessão' }).first().click();
    const escolha = p.getByRole('dialog', { name: 'Aceder à sua conta como:' });
    await escolha.waitFor();
    // Uma opção por conta: o director, cada conta que ele cria, o aluno e o encarregado
    for (const nome of ['Director', 'Subdirector pedagógico', 'Subdirector administrativo', 'Coordenador', 'Professor', 'Secretária', 'Aluno', 'Encarregado'])
      await escolha.getByRole('button', { name: new RegExp(`^${nome}`) }).first().waitFor();
    await p.screenshot({ path: `${OUT}/00-escolher-perfil.png` });
    await escolha.getByRole('button', { name: /^Secretária/ }).click();
    await escolha.waitFor({ state: 'detached' });
    await p.getByText('Como secretária').waitFor();
    await p.getByRole('button', { name: 'Como aceder' }).click();
    const ajuda = p.getByRole('dialog', { name: 'Como aceder · Secretária' });
    await ajuda.getByText('A conta é criada pelo director da escola.').waitFor();
    await ajuda.getByRole('button', { name: 'Entrar na minha conta' }).click();
    await ajuda.waitFor({ state: 'detached' });
    ok('entrada: landing com os 5 perfis, escolha do perfil e «Como aceder»');

    // Clickjacking (revisão de segurança, etapa 14): dentro de uma moldura de outro site, a página não aparece
    {
      // Um site de outra origem (servidor local na porta 4999) que mostra o PJschool numa moldura
      const site = require('http').createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(
        `<h1>Ganhe um prémio</h1><iframe src="${URL}" width="800" height="600"></iframe>`); });
      await new Promise((ok2) => site.listen(4999, '127.0.0.1', ok2));
      // Página à parte: o Chrome avisa na consola quando recusa que a moldura mude o endereço do site falso
      const falso = await (await browser.newContext()).newPage();
      await falso.goto('http://127.0.0.1:4999/site-falso');
      await falso.waitForTimeout(2500);
      const moldura = falso.frames().find((f) => f !== falso.mainFrame() && f.url().startsWith(URL));
      const escondida = moldura ? await moldura.evaluate(() => getComputedStyle(document.documentElement).display === 'none') : false;
      const saiuDaMoldura = falso.url().startsWith(URL);
      // Na VPS os cabeçalhos X-Frame-Options e frame-ancestors fazem o próprio browser recusar a moldura
      const recusada = !moldura && falso.frames().some((f) => f.url().startsWith('chrome-error://'));
      if (!escondida && !saiuDaMoldura && !recusada) throw new Error('A aplicação apareceu dentro da moldura de outro site');
      await falso.context().close();
      site.close();
      ok(`dentro da moldura de outro site a aplicação ${recusada ? 'é recusada pelo browser' : saiuDaMoldura ? 'sai da moldura' : 'fica escondida'}`);
    }
    await p.getByLabel('Utilizador, telemóvel ou email').fill('secretaria@lda101.test');
    await p.getByLabel('Palavra-passe').fill('errada');
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByText('Email ou palavra-passe incorrectos.').waitFor();
    ok('com o email e a palavra-passe errada, a equipa vê a mensagem do email');
    await p.getByLabel('Utilizador, telemóvel ou email').fill('1014');
    await p.getByLabel('Palavra-passe').fill('errada');
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByText('Utilizador ou palavra-passe incorrectos.').waitFor();
    await p.getByText('Ainda não tem conta?').waitFor();
    ok('login errado mostra a mensagem genérica e quem cria a conta');
    await p.screenshot({ path: `${OUT}/01-login.png` });
    // Credenciais certas mas na opção errada: não entra e indica a opção certa
    await p.getByRole('button', { name: 'Mudar' }).click();
    await p.getByRole('dialog', { name: 'Aceder à sua conta como:' }).getByRole('button', { name: /^Professor/ }).click();
    await p.getByLabel('Palavra-passe').fill(PW);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByText('Esta conta não é de um professor. Para entrar com ela, escolha a opção «Secretária».').waitFor();
    if (!p.url().includes('/entrar')) throw new Error('Entrou com a opção errada');
    await p.screenshot({ path: `${OUT}/01b-perfil-diferente.png` });
    ok('a conta da secretaria não entra pela opção «Professor»');
    await p.getByRole('button', { name: 'Escolher outro perfil' }).click();
    await p.getByRole('dialog', { name: 'Aceder à sua conta como:' }).getByRole('button', { name: /^Secretária/ }).click();
    // A equipa entra também com o email (além do utilizador e do telemóvel)
    await p.getByLabel('Utilizador, telemóvel ou email').fill('secretaria@lda101.test');
    await p.getByLabel('Palavra-passe').fill(PW);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: /Olá/ }).waitFor();
    ok('secretaria entra com o email');

    // Bloqueio do aparelho: 5 minutos sem uso (simulados) e a aplicação pede o PIN; o errado conta as tentativas
    await p.evaluate(() => localStorage.setItem('pjschool.actividade', String(Date.now() - 6 * 60 * 1000)));
    const comPinPedido = []; // o que se pede à API antes do PIN
    const registar = (r) => { if (r.method() === 'GET' && r.url().includes('/api/v1/')) comPinPedido.push(r.url().split('/api/v1')[1]); };
    p.on('request', registar);
    await p.reload();
    await p.getByRole('heading', { name: 'Aplicação bloqueada' }).waitFor();
    await p.waitForTimeout(2000); // tempo para a página inicial e as listas sem internet pedirem os dados, se pedissem
    p.off('request', registar);
    if (comPinPedido.some((c) => c !== '/auth/eu')) throw new Error(`Com o PIN pedido, a aplicação pediu dados: ${comPinPedido.join(', ')}`);
    if (await p.locator('.disposicao').count()) throw new Error('Com o PIN pedido, a aplicação não devia estar na página');
    await p.screenshot({ path: `${OUT}/01c-bloqueio-pin.png` });
    await p.locator('#pin').fill('000001');
    await p.getByText('PIN errado. Restam 4 tentativas').waitFor();
    await p.locator('#pin').fill(PIN);
    await p.getByRole('heading', { name: /Olá/ }).waitFor();
    ok('5 minutos sem uso: a aplicação bloqueia e só abre com o PIN (o errado conta as tentativas)');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Graça');
    await p.getByText('Graça Lukeny').waitFor();
    ok('pesquisa de alunos');
    // Bloquear a meio do uso: a lista sai do HTML e, com o PIN, volta com a pesquisa que lá estava
    await p.evaluate(() => {
      localStorage.setItem('pjschool.actividade', String(Date.now() - 6 * 60 * 1000));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.getByRole('heading', { name: 'Aplicação bloqueada' }).waitFor();
    if ((await p.content()).includes('Graça Lukeny')) throw new Error('Com o PIN pedido, o nome do aluno continua no HTML');
    await p.locator('#pin').fill(PIN);
    await p.getByText('Graça Lukeny').waitFor();
    if (await p.locator('#pesquisa').inputValue() !== 'Graça') throw new Error('Depois do PIN, a pesquisa devia estar como ficou');
    ok('com o PIN pedido não há dados na página nem pedidos à API; depois do PIN a página volta como estava');
    // Filtro por turma: junta-se à pesquisa, mostra só a turma escolhida e mantém-se ao voltar da ficha
    const filtroTurma = p.locator('#filtro-turma');
    const lista = p.locator('.list-group-item');
    await filtroTurma.selectOption({ label: '9.ª A – Tarde' });
    await p.getByText('Nenhum aluno desta turma corresponde à pesquisa.').waitFor();
    await p.locator('#pesquisa').fill('');
    await p.getByText('Manuel Chissola').waitFor();
    if (await lista.filter({ hasNotText: '9.ª A' }).count()) throw new Error('O filtro da 9.ª A mostrou alunos de outra turma');
    await p.screenshot({ path: `${OUT}/01d-alunos-turma.png`, fullPage: true });
    await p.getByText('Manuel Chissola').click();
    await p.getByText('Encarregados de educação', { exact: true }).waitFor();
    await p.goBack();
    // A ficha também tem o nome do aluno: espera pela página da lista antes de a conferir
    await filtroTurma.waitFor();
    await lista.filter({ hasText: 'Manuel Chissola' }).waitFor();
    if (await filtroTurma.locator('option:checked').textContent() !== '9.ª A – Tarde') throw new Error('Ao voltar da ficha, a turma deixou de estar escolhida');
    if (await lista.filter({ hasNotText: '9.ª A' }).count()) throw new Error('Ao voltar da ficha, a lista perdeu a turma escolhida');
    await filtroTurma.selectOption({ label: 'Todas as turmas' });
    await p.getByText('Ana Domingos').waitFor();
    ok('alunos: o filtro por turma junta-se à pesquisa e mantém-se ao voltar da ficha');
    await p.locator('#pesquisa').fill('Graça');
    await p.getByText('Graça Lukeny').waitFor();
    await p.getByText('Graça Lukeny').click();
    await p.getByText('Encarregados de educação', { exact: true }).waitFor();
    await p.getByText('Joana Lukeny', { exact: true }).waitFor();
    ok('ficha do aluno com encarregado e matrícula');
    await p.screenshot({ path: `${OUT}/02-aluno.png`, fullPage: true });
    // Separadores da ficha: o escolhido fica no endereço e as setas mudam de separador
    await p.getByRole('tab', { name: /Matrículas/ }).click();
    await p.getByRole('heading', { name: 'Confirmar matrícula noutro ano lectivo' }).waitFor();
    if (!p.url().includes('separador=matriculas')) throw new Error('O separador não ficou no endereço');
    await p.getByRole('tab', { name: /Matrículas/ }).press('ArrowRight');
    await p.getByText('Termo de frequência e aproveitamento').waitFor();
    await p.reload();
    await p.getByText('Termo de frequência e aproveitamento').waitFor();
    await p.getByRole('tab', { name: 'Pagamentos' }).click();
    await p.getByText('Propinas e pagamentos', { exact: true }).waitFor();
    ok('ficha do aluno em separadores (Dados, Matrículas, Documentos, Pagamentos)');
    // Pesquisa rápida no menu: «/» foca a caixa; sem acentos; Enter abre a ficha
    await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.press('/');
    await p.keyboard.type('graca luk');
    const opcao = p.getByRole('option', { name: /Graça Lukeny/ });
    await opcao.waitFor();
    await p.keyboard.press('Enter');
    await p.getByRole('tab', { name: 'Dados', selected: true }).waitFor();
    await p.getByRole('heading', { level: 1, name: /Graça/ }).waitFor();
    await p.locator('#pesquisa-rapida').fill('zzzz');
    await p.getByText('Nenhum aluno encontrado.').waitFor();
    ok('pesquisa rápida de alunos no menu (atalho /, sem acentos)');
    await p.close();

    // 2. Professora Lurdes lança notas de LP na 7.ª A (1.º trimestre aberto)
    p = await novaPagina(browser);
    await entrar(p, 'lurdes@lda101.test');
    await p.locator('.secao-disciplinas').getByRole('link', { name: /7\.ª A/ }).first().click();
    // O professor vê o ranking (os 2 melhores) e não a lista de alunos da turma
    const ranking = p.locator('section.ranking');
    await ranking.getByText('Ranking · melhores médias').waitFor();
    await ranking.getByText('1.º', { exact: true }).waitFor();
    if (await ranking.locator('li').count() !== 2) throw new Error('O ranking da turma devia mostrar 2 alunos');
    if (await p.getByText(/^Alunos \(\d+\)$/).count()) throw new Error('O professor não devia ver a lista de alunos da turma');
    await ranking.getByRole('link', { name: 'Ver ranking completo' }).click();
    await p.getByRole('heading', { name: 'Ranking' }).waitFor();
    await p.screenshot({ path: `${OUT}/02b-ranking.png`, fullPage: true });
    ok('professor vê o ranking da turma (2 melhores) e o ranking completo');
    await p.goBack();
    await p.getByText('As minhas disciplinas nesta turma').waitFor();
    await p.locator('li', { hasText: 'LP' }).getByRole('link', { name: 'Notas' }).click();
    await p.getByRole('heading', { name: 'Notas de LP' }).waitFor();
    // Uma só grelha: avaliações contínuas (2 de 5, pesos iguais → MAC 12,5), provas e MT
    await p.getByLabel('AV1 de Graça Lukeny').fill('12');
    await p.getByLabel('AV2 de Graça Lukeny').fill('13');
    const macAc = await p.locator('#grelha-notas tr', { hasText: 'Graça Lukeny' }).locator('td').nth(6).innerText();
    if (macAc.trim() !== '12,5') throw new Error(`MAC previsto 12,5, obtido ${macAc}`);
    ok('MAC calculado da média ponderada das AC');
    // Provas na mesma grelha
    await p.getByLabel('NPP de Graça Lukeny').fill('14');
    await p.getByLabel('NPT de Graça Lukeny').fill('11');
    await p.getByLabel('NPT de Isabel Ndala').fill('25');
    if (!(await p.getByRole('button', { name: 'Gravar notas' }).isDisabled())) throw new Error('Gravar devia estar desactivado com nota 25');
    ok('nota acima da escala bloqueia a gravação');
    await p.getByLabel('NPT de Isabel Ndala').fill('12');
    await p.getByRole('button', { name: 'Gravar notas' }).click();
    await p.getByText('Notas gravadas.').waitFor();
    const mt = await p.locator('#grelha-notas tr', { hasText: 'Graça Lukeny' }).locator('td').nth(9).innerText();
    if (mt.trim() !== '12,5') throw new Error(`MT esperada 12,5, obtida ${mt}`);
    ok('professora grava notas; MT 12,5 calculada pelo servidor');
    await p.screenshot({ path: `${OUT}/03-notas-professor.png`, fullPage: true });
    // trimestre 2 fechado
    await p.getByText('2.º trimestre').click();
    await p.getByText('Este trimestre está fechado para lançamento.').waitFor();
    ok('2.º trimestre aparece fechado');
    await p.close();

    // 3. Director de turma (Adão) publica o 1.º trimestre e vê a pauta final
    p = await novaPagina(browser);
    await entrar(p, 'adao@lda101.test');
    await p.locator('.secao-disciplinas').getByRole('link', { name: /7\.ª A/ }).first().click();
    await p.getByRole('link', { name: 'Pautas' }).click();
    await p.getByRole('heading', { name: /Pauta final/ }).waitFor();
    const linhaIsabel = p.locator('tr', { hasText: 'Isabel Ndala' });
    await linhaIsabel.getByText('Não transita').waitFor();
    await p.locator('tr', { hasText: 'Hélder Cassoma' }).getByText('Transita').waitFor();
    ok('pauta final com situação de transição');
    await p.screenshot({ path: `${OUT}/04-pauta-final.png`, fullPage: true });
    await p.locator('label', { hasText: '1.º T' }).click();
    p.once('dialog', (d) => d.accept());
    await p.getByRole('button', { name: 'Publicar trimestre' }).click();
    await p.getByText('Trimestre publicado.').waitFor();
    ok('director de turma publica o 1.º trimestre');
    // faltas da turma (DT)
    await p.goto(p.url().replace(/pautas$/, 'faltas'));
    await p.getByRole('heading', { name: 'Resumo do trimestre' }).waitFor();
    await p.getByText('Faltas por justificar').waitFor();
    ok('director de turma vê o resumo e as faltas por justificar');
    // registar faltas de MAT
    await p.getByLabel('Disciplina').selectOption({ label: 'MAT' });
    await p.getByRole('checkbox', { name: 'Joaquim Muteka', exact: true }).check();
    await p.getByRole('button', { name: /Gravar \(1 falta\)/ }).click();
    await p.getByText(/Faltas de .* gravadas/).waitFor();
    ok('professor regista uma falta');
    p.once('dialog', (d) => d.accept('Usou o telemóvel e desrespeitou o professor'));
    await p.getByRole('button', { name: 'Falta vermelha a Graça Lukeny' }).click();
    await p.getByText('Falta vermelha registada para Graça Lukeny.').waitFor();
    await p.getByRole('heading', { name: 'Faltas vermelhas (disciplinares)' }).waitFor();
    ok('professor marca uma falta vermelha (disciplinar) com a ocorrência');
    await p.screenshot({ path: `${OUT}/05-faltas.png`, fullPage: true });
    await p.close();

    // 4. Director: exportar CSV e auditoria
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    await turmasDoDirector(p);
    await p.getByRole('link', { name: /7\.ª A/ }).click();
    await p.getByRole('link', { name: 'Pautas' }).click();
    await p.getByRole('heading', { name: /Pauta final/ }).waitFor();
    const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar CSV' }).click()]);
    const csv = require('fs').readFileSync(await download.path(), 'utf8');
    if (!csv.includes('Isabel Ndala')) throw new Error('CSV sem dados');
    ok(`director exporta a pauta em CSV (${download.suggestedFilename()})`);
    await p.getByRole('link', { name: 'Auditoria', exact: true }).click();
    await p.getByText('Publicação').first().waitFor();
    ok('auditoria mostra a publicação e a exportação');
    await p.screenshot({ path: `${OUT}/06-auditoria.png`, fullPage: true });
    await p.getByRole('link', { name: 'Configuração', exact: true }).click();
    await p.getByText(CAL.designacao).waitFor();
    await p.getByRole('tab', { name: 'Classes e avaliação' }).click();
    await p.getByText('Classe de exame').first().waitFor();
    ok('configuração: ano lectivo e regras das classes');
    await p.screenshot({ path: `${OUT}/07-configuracao.png`, fullPage: true });
    await p.close();

    // 5. Administração da plataforma: só pela sua entrada, que não está no ecrã da escola nem é indexada
    p = await novaPagina(browser);
    await p.goto(`${URL}#/entrar?perfil=director`);
    await p.locator('#email').fill('admin@plataforma.test');
    await p.getByLabel('Palavra-passe').fill(PW);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByText('Email ou palavra-passe incorrectos.').waitFor();
    ok('a administração da plataforma não entra pelo ecrã da escola (a resposta é a de uma conta que não existe)');
    await entrar(p, 'admin@plataforma.test');
    await p.getByRole('link', { name: 'Escolas' }).first().click();
    await p.getByText('Instituto Médio Técnico Fictício do Huambo').waitFor();
    ok('administrador entra pela sua entrada e vê as escolas');
    await p.getByRole('button', { name: 'Sair' }).click();
    await p.locator('[data-entrada-plataforma]').waitFor();
    const robots = await p.locator('meta[name="robots"]').getAttribute('content');
    if (robots !== 'noindex, nofollow') throw new Error(`A entrada da administração não tem noindex (${robots})`);
    await p.goto(`${URL}#/entrar?perfil=director`);
    if (await p.locator('meta[name="robots"]').count()) throw new Error('O ecrã da escola ficou com noindex');
    ok('«Sair» volta à entrada da administração, que tem noindex; o ecrã da escola não');
    await p.close();

    // 5b. Secretaria: ficha de matrícula e importação de uma lista de teste
    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    await p.getByRole('link', { name: 'Matrículas' }).first().click();
    await p.getByLabel('Nome completo').fill('Kiala Novo');
    await p.getByLabel('Data de nascimento').fill('2013-04-04');
    await p.locator('#m-ee-nome').fill('Maria Novo');
    await p.locator('#m-ee-tel').fill('+244 923 111 222');
    await p.locator('#m-turma').selectOption(await p.locator('#m-turma option', { hasText: '7.ª A' }).getAttribute('value'));
    await p.getByRole('button', { name: 'Matricular' }).click();
    await p.getByText(/Kiala Novo\s*matriculado\(a\) na 7\.ª A/).waitFor();
    ok('secretaria matricula um aluno novo com encarregado numa só ficha');
    await p.locator('.cartao-acesso [data-codigo]').waitFor();
    processoKiala = (await p.getByRole('status').filter({ hasText: 'matriculado(a)' }).innerText()).match(/processo\s+([^\s.]+(?:\.[^\s.]+)*)/)[1];
    await p.screenshot({ path: `${OUT}/14b-matricula-acesso.png`, fullPage: true });
    // O QR é uma imagem (sem v-html) e carregou
    const qrCarregado = await p.locator('.cartao-acesso .qr img').evaluate((img) => img.complete && img.naturalWidth > 0
      && img.src.startsWith('data:image/svg+xml'));
    if (!qrCarregado) throw new Error('O código QR do encarregado não apareceu como imagem');
    ok('a matrícula sai já com o código de acesso do encarregado (QR e WhatsApp)');
    await p.getByRole('tab', { name: 'Importar lista' }).click();
    await p.locator('#i-turma').selectOption(await p.locator('#i-turma option', { hasText: '9.ª A' }).getAttribute('value'));
    // Antes de escolher a lista, o botão diz porque ainda não importa
    await p.getByText('Escolha o ficheiro com a lista de alunos (ou cole a lista na caixa).').waitFor();
    // Ficheiro Excel com título, colunas por outra ordem e datas como datas (10 alunos fictícios)
    await p.locator('#i-ficheiro').setInputFiles(require('path').join(__dirname, '../tests/fixtures/lista-alunos.xlsx'));
    await p.getByText('«lista-alunos.xlsx»: 10 alunos lidos. Confira a tabela abaixo.').waitFor();
    await p.getByRole('button', { name: 'Importar 10 alunos' }).click();
    await p.getByText('10 alunos importados e matriculados na 9.ª A.').waitFor();
    ok('secretaria escolhe um ficheiro Excel e importa 10 alunos para uma turma');
    await p.screenshot({ path: `${OUT}/12-importar.png`, fullPage: true });
    await p.getByRole('tab', { name: 'Matrículas do ano' }).click();
    await p.getByText('Adelino Chipenda (teste)').waitFor();
    ok('lista de matrículas do ano mostra os importados');
    await p.close();

    // 5c. Documentos em PDF: mini-pauta (professor), pauta (director), termo e certificado (secretaria)
    const ehPdf = async (download) => require('fs').readFileSync(await download.path()).subarray(0, 5).toString() === '%PDF-';
    p = await novaPagina(browser);
    await entrar(p, 'adao@lda101.test');
    await p.locator('.secao-disciplinas').getByRole('link', { name: /7\.ª A/ }).first().click();
    await p.locator('li', { hasText: 'MAT' }).getByRole('link', { name: 'Notas' }).click();
    let [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Mini-pauta (PDF)' }).click()]);
    if (!(await ehPdf(dl))) throw new Error('Mini-pauta não é um PDF');
    ok(`professor descarrega a mini-pauta (${dl.suggestedFilename()})`);
    await p.close();

    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    await turmasDoDirector(p);
    await p.getByRole('link', { name: /9\.ª A/ }).click();
    await p.getByRole('link', { name: 'Pautas' }).click();
    await p.getByRole('heading', { name: /Pauta final/ }).waitFor();
    [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'PDF', exact: true }).click()]);
    if (!(await ehPdf(dl))) throw new Error('Pauta não é um PDF');
    ok(`director descarrega a pauta final (${dl.suggestedFilename()})`);
    await p.close();

    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Manuel');
    await p.getByText('Manuel Chissola').click();
    await p.getByRole('tab', { name: 'Documentos' }).click();
    await p.getByText('Termo de frequência e aproveitamento').waitFor();
    [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Descarregar PDF' }).click()]);
    if (!(await ehPdf(dl))) throw new Error('Termo não é um PDF');
    ok('secretaria descarrega o termo de frequência e aproveitamento');
    await p.getByRole('button', { name: 'Verificar dados' }).click();
    await p.getByText(/Tudo pronto\. Média final: 12(,0)? valores/).waitFor();
    await p.getByLabel('Livro de registo n.º').fill('7');
    p.once('dialog', (d) => d.accept());
    [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Emitir certificado' }).click()]);
    if (!(await ehPdf(dl))) throw new Error('Certificado não é um PDF');
    await p.getByText(/Certificado n\.º 1\/\d{4}/).waitFor();
    ok(`secretaria emite o certificado do I Ciclo (${dl.suggestedFilename()})`);
    p.once('dialog', (d) => d.accept());
    await p.getByLabel('Destina-se a (opcional)').fill('efeitos de abono de família');
    [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Emitir (PDF)' }).click()]);
    if (!(await ehPdf(dl))) throw new Error('Declaração não é um PDF');
    await p.getByText(/Declaração de frequência n\.º 1\/\d{4}/).waitFor();
    ok(`secretaria emite a declaração de frequência (${dl.suggestedFilename()})`);
    await p.screenshot({ path: `${OUT}/13-documentos.png`, fullPage: true });
    await p.close();

    // 5d. Histórico escolar: notas da 7.ª e da 8.ª de um aluno que só tem a 9.ª no sistema
    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Osvaldo');
    await p.getByText('Osvaldo Tchinguali').click();
    await p.getByRole('tab', { name: /Matrículas/ }).click();
    for (const [classe, ano, nota] of [['7', CAL.anteriores[0], '13'], ['8', CAL.anteriores[1], '15']]) {
      await p.getByRole('button', { name: 'Acrescentar classe' }).click();
      await p.locator('#h-classe').selectOption(classe);
      await p.locator('#h-ano').fill(ano);
      for (const d of ['Língua Portuguesa', 'Matemática', 'Física', 'Geografia', 'História']) await p.getByLabel(d, { exact: true }).fill(nota);
      await p.getByRole('button', { name: 'Gravar', exact: true }).click();
      await p.getByText(`Notas da ${classe}.ª classe gravadas.`).waitFor();
    }
    await p.getByRole('tab', { name: 'Documentos' }).click();
    await p.getByRole('button', { name: 'Verificar dados' }).click();
    await p.getByText(`${CAL.anteriores[0]} (histórico)`).waitFor();
    await p.locator('tr', { hasText: 'Matemática' }).getByText('13', { exact: true }).first().waitFor();
    ok('secretaria lança o histórico escolar e o certificado passa a ter as três classes');
    await p.screenshot({ path: `${OUT}/14-historico.png`, fullPage: true });
    await p.close();

    // 5d'. Certificado do técnico-profissional: o ciclo vem sugerido pela classe e a prévia mostra PC e PAP (fórmula
    // oficial da escola por omissão, (2 × PC + PAP) / 3, sem a nota do estágio)
    p = await novaPagina(browser);
    await entrar(p, 'secretaria@hbo201.test');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Zacarias');
    await p.getByText('Zacarias Mbumba').click();
    await p.getByRole('tab', { name: 'Documentos' }).click();
    if (await p.locator('#c-ciclo').inputValue() !== 'ii_ciclo_tecnico') throw new Error('Ciclo sugerido errado');
    await p.getByRole('button', { name: 'Verificar dados' }).click();
    await p.getByText('Faltam as notas da 10.ª classe (matrícula no sistema ou histórico escolar).').waitFor();
    await p.locator('tr', { hasText: 'Prova de Aptidão Profissional (PAP: nota do TFC)' }).getByText('14', { exact: true }).waitFor();
    await p.locator('tr', { hasText: 'Classificação Final por Curso = (2 × PC + PAP) / 3' }).waitFor();
    await p.getByLabel('Livro de termos n.º').waitFor();
    ok('certificado do técnico-profissional: ciclo sugerido, o que falta, a PAP e a fórmula da escola');
    await p.close();

    // 5e. Portal: a secretaria dá acesso à encarregada da Graça; a encarregada entra e vê o 1.º trimestre (publicado no passo 3)
    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Graça');
    await p.getByText('Graça Lukeny').click();
    const liJoana = p.locator('li', { hasText: 'Joana Lukeny' });
    telJoana = (await liJoana.locator('a[href^="tel:"]').innerText()).trim();
    await liJoana.getByRole('button', { name: 'Dar acesso com o telemóvel' }).click();
    const codigo = (await p.locator('.cartao-acesso [data-codigo]').innerText()).trim();
    if (!/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(codigo)) throw new Error(`Palavra-passe inesperada: ${codigo}`);
    await liJoana.getByText('activo, ainda não entrou').waitFor();
    await p.screenshot({ path: `${OUT}/15a-codigo-acesso.png`, fullPage: true });
    ok('secretaria dá acesso à encarregada: a conta fica logo activa (telemóvel e palavra-passe)');
    await p.getByRole('button', { name: 'Sair' }).click();
    await p.waitForURL(/#\/entrar/);
    await p.getByText('Como secretária').waitFor(); // o formulário lembra o último perfil
    // A encarregada abre a ligação do QR / WhatsApp: o ecrã de entrada já vem na opção certa, com o telemóvel
    // Abrir a ligação é carregar a página de novo (no mesmo separador, só o # mudaria e o ecrã de entrada já
    // aberto não relê o telemóvel: registado no relatório da Fase 0)
    await p.goto(`${URL}#/entrar?perfil=encarregado&u=${encodeURIComponent(telJoana)}`);
    await p.reload();
    if ((await p.locator('#email').inputValue()) !== telJoana) throw new Error('O telemóvel da ligação não foi preenchido');
    await p.locator('#palavra-passe').fill(codigo.toLowerCase());
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    // Entra directamente no portal; a palavra-passe muda-se no perfil, quando a pessoa quiser
    await p.getByRole('heading', { name: 'Os meus educandos' }).waitFor();
    await p.goto(p.url().replace(/#.*$/, '#/perfil'));
    await p.getByRole('link', { name: 'Alterar palavra-passe' }).click();
    await p.getByLabel('Palavra-passe actual').fill(codigo);
    await p.getByLabel('Nova palavra-passe', { exact: true }).fill('Familia#2025');
    await p.getByLabel('Repita a nova palavra-passe').fill('Familia#2025');
    await p.screenshot({ path: `${OUT}/15b-activar.png`, fullPage: true });
    await p.getByRole('button', { name: 'Gravar' }).click();
    const recuperacao = (await p.locator('[data-codigo-recuperacao]').innerText()).trim();
    await p.screenshot({ path: `${OUT}/15c-conta-activada.png`, fullPage: true });
    ok('encarregada entra com o telemóvel e a palavra-passe da folha, muda-a no perfil e recebe o código de recuperação');
    await p.getByRole('button', { name: 'Continuar' }).click();
    await p.getByRole('heading', { name: 'Os meus educandos' }).waitFor();
    await p.locator('[data-grafico-media]').waitFor();
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Notas', exact: true }).click();
    // A mini pauta abre no último trimestre publicado, com o MAC, as provas e a MT
    await p.locator('[data-mini-pauta-trimestre] thead').getByText('MAC').waitFor();
    const mtT1 = await p.locator('[data-mini-pauta-trimestre] tr', { hasText: 'Língua Portuguesa' }).locator('td.mt').innerText();
    if (mtT1.trim() !== '12,5') throw new Error(`MT de LP na mini pauta do 1.º trimestre: esperado 12,5, obtido ${mtT1}`);
    ok('encarregada vê o MAC, a prova do professor, a prova trimestral e a MT do 1.º trimestre');
    await p.locator('label', { hasText: /^Ano$/ }).click();
    await p.getByText('Publicados: 1.º trimestre.').waitFor(); // o rodapé da vista «Ano»
    const lp = await p.locator('tr', { hasText: 'Língua Portuguesa' }).locator('td').nth(0).innerText();
    if (lp.trim() !== '12,5') throw new Error(`MT de LP no portal: esperado 12,5, obtido ${lp}`);
    const t2 = await p.locator('tr', { hasText: 'Língua Portuguesa' }).locator('td').nth(1).innerText();
    if (t2.trim() !== '—') throw new Error('O 2.º trimestre não publicado não devia aparecer');
    ok('encarregada entra no portal e vê só o trimestre publicado');
    const pautaEncarregada = await pautaNoIphone(p);
    await p.goto(p.url().replace(/#.*$/, '#/turmas'));
    await p.getByRole('heading', { name: 'Os meus educandos' }).waitFor();
    ok('encarregada não chega às turmas: volta ao portal');
    await p.screenshot({ path: `${OUT}/15-portal.png`, fullPage: true });
    // Esqueceu-se da palavra-passe: recupera sozinha com o código de recuperação
    await p.getByRole('button', { name: 'Sair' }).click();
    await p.waitForURL(/#\/entrar/);
    await p.getByRole('link', { name: /Esqueci a palavra-passe/ }).click();
    await p.locator('#telefone').fill(telJoana);
    await p.locator('#codigo').fill(recuperacao.toLowerCase());
    await p.locator('#palavra-passe').fill('Familia#2026');
    await p.locator('#confirmar').fill('Familia#2026');
    await p.getByRole('button', { name: 'Gravar a nova palavra-passe' }).click();
    await p.getByText('Palavra-passe alterada.').waitFor();
    const novaRecuperacao = (await p.locator('[data-codigo-recuperacao]').innerText()).trim();
    if (novaRecuperacao === recuperacao) throw new Error('O código de recuperação devia mudar');
    ok('encarregada recupera a palavra-passe sozinha, com o código de recuperação');
    await p.close();

    // 5e'. Pedido de acesso: o pai do Kiala pede o acesso na página pública; a secretaria aprova
    p = await novaPagina(browser);
    await p.goto(`${URL}#/entrar?perfil=encarregado`);
    await p.getByRole('link', { name: /Ainda não tenho acesso/ }).click();
    await p.getByLabel('O seu nome').fill('Maria Novo');
    await p.getByLabel('N.º de processo do aluno').fill(processoKiala);
    await p.getByLabel('Número de telemóvel').fill('923 111 222');
    await p.getByRole('button', { name: 'Enviar o pedido' }).click();
    await p.getByText(/Pedido recebido/).waitFor();
    ok('encarregado pede o acesso sem ir à escola');
    await entrar(p, 'secretaria@lda101.test');
    await p.getByText('Pedidos de acesso ao portal').click();
    const pedido = p.locator('[data-pedido-acesso]', { hasText: 'Maria Novo' });
    await pedido.getByText(/O número é de Maria Novo/).waitFor();
    await p.waitForTimeout(400); // fim da transição da página
    await p.screenshot({ path: `${OUT}/15d-pedidos-acesso.png`, fullPage: true });
    await pedido.getByRole('button', { name: 'Aprovar' }).click();
    await p.locator('.cartao-acesso [data-codigo]').waitFor();
    await pedido.waitFor({ state: 'detached' });
    ok('secretaria vê o pedido no início, confere o número com a ficha e aprova (sai o código)');
    // Turma: estado dos acessos e folhas para a reunião de pais
    await p.getByRole('link', { name: 'Turmas', exact: true }).click();
    await p.getByRole('link', { name: /7\.ª A/ }).click();
    const acessos = p.locator('[data-acessos-turma]');
    await acessos.getByText(/já entraram no portal/).waitFor();
    // O que está nas folhas no momento de imprimir (window.print substituído no teste; o «afterprint» é dado à mão)
    await p.evaluate(() => {
      window.__folhas = [];
      window.print = () => { window.__folhas.push([...document.querySelectorAll('.folhas-impressao .folha')].map((f) => ({
        senha: [...f.querySelectorAll('.codigo')].at(-1).textContent.trim(), qr: Boolean(f.querySelector('.qr img')?.src.startsWith('data:image/svg')) }))); };
    });
    const imprimirFolhas = async (vez) => {
      await acessos.getByRole('button', { name: 'Folhas de acesso dos encarregados' }).click();
      await p.waitForFunction((n) => window.__folhas.length === n, vez, { timeout: 10000 })
        .catch(() => { throw new Error('Sem folhas de acesso para imprimir'); });
      const folhas = await p.evaluate(() => window.__folhas.at(-1));
      if (!folhas.length || folhas.some((f) => !/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(f.senha) || !f.qr)) throw new Error('Há folhas sem a palavra-passe ou sem o QR');
      await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      await p.locator('.folhas-impressao .folha').first().waitFor({ state: 'detached', timeout: 5000 })
        .catch(() => { throw new Error('As folhas ficaram na página depois de imprimir'); });
      const html = await p.content();
      if (folhas.some((f) => html.includes(f.senha))) throw new Error('Há palavras-passe na página depois de imprimir');
    };
    await imprimirFolhas(1);
    await acessos.getByText(/folhas? com a conta já activa/).waitFor();
    await p.screenshot({ path: `${OUT}/15e-acessos-turma.png`, fullPage: true });
    ok('turma mostra quem já tem acesso e prepara as folhas com QR para a reunião de pais');
    await imprimirFolhas(2);
    ok('as palavras-passe saem da página depois de imprimir, e imprimir outra vez traz folhas completas');
    await p.close();

    // 5e''. Portal do aluno: a secretaria dá o código à Graça, que activa a conta com o n.º de processo;
    // o professor marca a data de uma prova; o Hélder (conta do seed) entra com o n.º de processo
    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Graça');
    await p.getByText('Graça Lukeny').click();
    await p.locator('[data-codigo-aluno]').click();
    const codigoAluno = (await p.locator('[data-cartao-aluno] [data-codigo]').innerText()).trim();
    if (!/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(codigoAluno)) throw new Error(`Código do aluno inesperado: ${codigoAluno}`);
    await p.screenshot({ path: `${OUT}/15f-codigo-aluno.png` });
    ok('secretaria dá acesso à aluna na ficha: a conta fica logo activa (folha com QR)');
    await p.getByRole('button', { name: 'Sair' }).click();
    await p.waitForURL(/#\/entrar/);
    await p.goto(`${URL}#/entrar?perfil=aluno&u=LDA-101-0007`);
    await p.reload(); // o ecrã de entrada só lê ?u= ao abrir (achado, ver relatório da Fase 0)
    if ((await p.locator('#email').inputValue()) !== 'LDA-101-0007') throw new Error('O n.º de processo da ligação não foi preenchido');
    await p.locator('#palavra-passe').fill(codigoAluno);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: 'O meu portal' }).waitFor();
    await p.goto(p.url().replace(/#.*$/, '#/perfil'));
    await p.getByRole('link', { name: 'Alterar palavra-passe' }).click();
    await p.getByLabel('Palavra-passe actual').fill(codigoAluno);
    await p.getByLabel('Nova palavra-passe', { exact: true }).fill('Graca#2026');
    await p.getByLabel('Repita a nova palavra-passe').fill('Graca#2026');
    await p.getByRole('button', { name: 'Gravar' }).click();
    await p.locator('[data-codigo-recuperacao]').waitFor();
    await p.getByRole('button', { name: 'Continuar' }).click();
    await p.getByRole('heading', { name: 'O meu portal' }).waitFor();
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Notas', exact: true }).click();
    await p.locator('[data-quanto-preciso]').getByText('Quanto preciso?').waitFor();
    ok('aluna entra com o n.º de processo e a palavra-passe da folha, vê logo o portal e muda-a no perfil');
    // A mesma aluna nas duas contas: a pauta (em cartões, no telemóvel) é igual, elemento a elemento
    const pautaAluna = await pautaNoIphone(p);
    if (pautaAluna.aluno !== pautaEncarregada.aluno) throw new Error(`Pautas de alunos diferentes: ${pautaAluna.aluno} e ${pautaEncarregada.aluno}`);
    if (Object.keys(pautaAluna.vistas).length < 2) throw new Error('A pauta devia ter pelo menos um trimestre e o ano');
    for (const v of new Set([...Object.keys(pautaAluna.vistas), ...Object.keys(pautaEncarregada.vistas)])) {
      if (JSON.stringify(pautaAluna.vistas[v]) !== JSON.stringify(pautaEncarregada.vistas[v])) throw new Error(`No iPhone, a pauta («${v}») da aluna não é igual à da encarregada`);
    }
    ok('no ecrã do iPhone, a pauta da aluna é igual à da encarregada: cartões, notas, cores e medidas');
    await p.close();

    p = await novaPagina(browser);
    await entrar(p, 'adao@lda101.test');
    await p.goto(`${URL}#/lancar-notas`);
    await p.locator('#f-classe').selectOption({ label: '7.ª classe' });
    await p.locator('#f-disciplina').selectOption({ label: 'Física' });
    await p.locator('[data-datas-provas]').waitFor();
    // Amanhã: está sempre dentro do 1.º trimestre dos dados de teste (fecha daqui a 30 dias)
    const dataProva = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await p.locator('[data-prova="npp"]').fill(dataProva);
    await p.locator('[data-prova="npp"]').dispatchEvent('change');
    await p.locator('[data-datas-provas]').getByText('Data gravada').waitFor();
    await p.screenshot({ path: `${OUT}/15g-datas-provas.png` });
    ok('professor marca a data da prova do professor em «Lançar notas»');
    await p.close();

    p = await novaPagina(browser);
    await p.goto(`${URL}#/entrar?perfil=aluno`);
    await p.getByLabel('N.º de processo ou email').fill('LDA-101-0008');
    await p.getByLabel('Palavra-passe').fill(PW);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: 'O meu portal' }).waitFor();
    await p.locator('[data-indicador="prova"]').getByText('Física').waitFor();
    await p.locator('[data-grafico-disciplinas]').waitFor();
    await p.locator('[data-posicao-turma]').waitFor();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/15h-portal-aluno.png`, fullPage: true });
    ok('aluno entra com o n.º de processo e vê o dashboard: gráficos, a sua posição na turma e a próxima prova');
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Provas', exact: true }).click();
    await p.locator('[data-proximas-provas]').getByText('Física').waitFor();
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Notas', exact: true }).click();
    await p.locator('[data-quanto-preciso] li', { hasText: 'Geografia' }).getByText('em perigo').waitFor();
    ok('aluno vê as próximas provas e «Quanto preciso?» nas páginas do menu');
    await p.getByRole('heading', { name: /Notas · mini pauta/ }).waitFor();
    await p.locator('[data-evolucao]').waitFor();
    const [boletim] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Boletim do .* \(PDF\)/ }).click()]);
    if (!(await ehPdf(boletim))) throw new Error('O boletim não é um PDF');
    ok(`aluno vê as notas na primeira pessoa, a evolução e descarrega o boletim (${boletim.suggestedFilename()})`);
    await p.close();

    // 5f. Carga horária: o director muda as horas por semana de uma disciplina da 7.ª classe
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    await p.getByRole('link', { name: 'Configuração', exact: true }).click();
    await p.getByRole('tab', { name: 'Carga horária', exact: true }).click();
    await p.getByLabel('Classe').selectOption({ label: '7.ª classe' });
    const horasMat = p.getByLabel('Carga horária de Matemática');
    await horasMat.fill('6');
    await p.getByRole('button', { name: 'Gravar carga horária' }).click();
    await p.getByText('Carga horária gravada.').waitFor();
    if ((await horasMat.inputValue()) !== '6') throw new Error('A carga horária de Matemática não ficou gravada');
    ok(`director grava a carga horária da 7.ª classe (total ${await p.locator('[data-total]').innerText()})`);
    await p.screenshot({ path: `${OUT}/16-carga-horaria.png`, fullPage: true });
    await p.close();
    p = await novaPagina(browser);
    await entrar(p, 'adao@lda101.test');
    // 5f'. Área do professor: início com a ficha e as disciplinas, mapa geral e perfil
    await p.goto(URL);
    await p.getByRole('heading', { name: 'As minhas disciplinas' }).waitFor();
    await p.getByText('N.º de agente AG-1002').waitFor();
    await p.screenshot({ path: `${OUT}/16b-inicio-professor.png`, fullPage: true });
    ok('o início do professor mostra a ficha, os números e as disciplinas');
    await p.getByRole('link', { name: 'Mapa geral', exact: true }).click();
    // Primeiro a turma (o Adão tem mais do que uma), depois os dois botões; o mapa só aparece depois
    await p.locator('[data-turma^="7.ª A"]').click();
    await p.getByRole('button', { name: /Mapas trimestrais/ }).waitFor();
    if (await p.locator('#mapa-geral').count()) throw new Error('o mapa não devia aparecer antes de escolher');
    await p.screenshot({ path: `${OUT}/16c-mapa-geral-escolha.png`, fullPage: true });
    await p.getByRole('button', { name: /^Mapa geral/ }).click();
    await p.getByRole('heading', { name: /7\.ª A.*Mini-pauta final/ }).waitFor();
    await p.getByRole('tab', { name: 'MAT' }).waitFor();
    await p.locator('#mapa-geral tbody tr').first().waitFor();
    await p.locator('#mapa-geral thead').getByText('CF', { exact: true }).waitFor();
    // MAC, CPP e MT de cada um dos três trimestres
    await p.locator('#mapa-geral thead').getByText('2.º trimestre').waitFor();
    if ((await p.locator('#mapa-geral thead').getByText('CPP', { exact: true }).count()) !== 3) throw new Error('faltam as colunas CPP');
    await p.locator('#mapa-geral tbody tr').first().locator('[data-parte="cpp3"]').waitFor();
    if (await p.locator('#mapa-geral thead').getByText('Final', { exact: true }).count()) throw new Error('a coluna «Final» não devia existir');
    await p.locator('[data-indicador="negativas"]').waitFor();
    await p.screenshot({ path: `${OUT}/16c-mapa-geral.png`, fullPage: true });
    const [pdfFinal] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Imprimir PDF' }).click()]);
    if (!/^mini-pauta-final-.+\.pdf$/.test(pdfFinal.suggestedFilename())) throw new Error(`PDF inesperado: ${pdfFinal.suggestedFilename()}`);
    ok('mapa geral: turma → botão → mini-pauta final por disciplina, com PDF');
    await p.getByRole('button', { name: '← Voltar' }).click();
    await p.getByRole('button', { name: /Mapas trimestrais/ }).click();
    await p.locator('[data-trimestre="1"]').getByText(/^(Aberto|Fechado|Publicado)$/).waitFor();
    await p.screenshot({ path: `${OUT}/16c-mapa-geral-trimestres.png`, fullPage: true });
    await p.locator('[data-trimestre="1"]').click();
    await p.getByRole('heading', { name: /7\.ª A.*1\.º trimestre/ }).waitFor();
    await p.getByRole('tab', { name: 'FIS' }).click();
    await p.locator('#mapa-geral thead').getByText('NPT', { exact: true }).waitFor();
    await p.locator('#mapa-geral tbody tr').first().waitFor();
    await p.screenshot({ path: `${OUT}/16c-mapa-trimestral.png`, fullPage: true });
    ok('mapas trimestrais: trimestre com o estado e uma disciplina de cada vez');
    // Visão única: o director de turma vê todas as disciplinas da turma, com T1, T2, T3 e a nota final
    await p.getByRole('button', { name: '← Voltar' }).click();
    await p.getByRole('button', { name: '← Voltar' }).click();
    await p.getByRole('button', { name: /Visão única/ }).click();
    await p.getByRole('heading', { name: /7\.ª A.*Visão única/ }).waitFor();
    await p.locator('#visao-unica tbody tr').first().waitFor();
    for (const s of ['LP', 'MAT', 'FIS', 'GEO', 'HIS']) await p.locator(`#visao-unica thead [data-disciplina="${s}"]`).waitFor();
    if ((await p.locator('#visao-unica thead').getByText('T2', { exact: true }).count()) !== 5) throw new Error('faltam as colunas T2');
    await p.locator('#visao-unica tfoot').getByText('Média da turma').waitFor();
    await p.screenshot({ path: `${OUT}/16c-mapa-visao-unica.png`, fullPage: true });
    const [pdfUnica] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Imprimir PDF' }).click()]);
    if (!/^mapa-geral-7-A-.+\.pdf$/.test(pdfUnica.suggestedFilename())) throw new Error(`PDF inesperado: ${pdfUnica.suggestedFilename()}`);
    ok('visão única: os três trimestres e a nota final de todas as disciplinas, com PDF');
    // Classe de exame (9.ª), 3.º trimestre: só AC (MT = MAC), depois CAP, PF e CF; a PF lança-se com o trimestre fechado
    await p.getByRole('link', { name: 'Lançar notas', exact: true }).click();
    await p.locator('table.grelha tbody tr').first().waitFor();
    await p.locator('#f-classe').selectOption({ label: '9.ª classe' });
    await p.locator('#f-disciplina').selectOption({ label: 'Matemática' });
    await p.locator('#f-trimestre').selectOption('3');
    await p.locator('table.grelha thead').getByText('CAP', { exact: true }).waitFor();
    const cab = await p.locator('table.grelha thead th').allTextContents();
    if (cab.includes('NPP') || !cab.includes('PF') || !cab.includes('CF')) throw new Error(`colunas inesperadas: ${cab.join(' ')}`);
    const paulaPF = p.getByLabel('Prova final (exame) de Paula Samakuva');
    await paulaPF.fill('12');
    await p.getByRole('button', { name: 'Gravar' }).click();
    await p.locator('.estado.gravado').waitFor();
    const cf = await p.locator('table.grelha tbody tr', { hasText: 'Paula Samakuva' }).locator('[data-coluna="cf"]').textContent();
    if (!/^\s*\d+\s*$/.test(cf.replace(/v$/, ''))) throw new Error(`CF por calcular: ${cf}`);
    await p.screenshot({ path: `${OUT}/16d-lancar-notas-exame.png`, fullPage: true });
    ok('classe de exame, 3.º trimestre: MT = MAC, CAP, PF e CF na grelha de lançar notas');
    // 5f''. Painel do director de turma: o resumo no Início, uma turma de cada vez com separadores
    await p.goto(URL);
    await p.getByRole('heading', { name: 'Direcção de turma' }).waitFor();
    const cartaoDT = p.locator('[data-direccao-turma^="7.ª A"]');
    await cartaoDT.getByText(/em risco/).waitFor();
    if (await p.getByRole('heading', { name: 'Turmas que dirijo' }).count()) throw new Error('a secção antiga «Turmas que dirijo» devia ter saído');
    await cartaoDT.click();
    await p.getByRole('heading', { name: /Direcção de turma · 7\.ª A/ }).waitFor();
    await p.locator('[data-trimestre="1"]').click();
    await p.locator('[data-lancamento]').getByText('Publicado', { exact: true }).waitFor();
    // Cada disciplina com o professor e quantos alunos têm MT (um aluno matriculado depois da publicação ainda não tem)
    await p.locator('[data-lancamento] [data-disciplina="MAT"]').getByText(/Adão Ngola/).waitFor();
    await p.locator('[data-lancamento] [data-disciplina="MAT"]').getByText(/\d+\/\d+ ✓|faltam \d+/).waitFor();
    await p.locator('[data-em-risco]').getByText('Graça Lukeny').waitFor();
    await p.locator('[data-em-risco]').getByText(/falta vermelha/).waitFor();
    await p.screenshot({ path: `${OUT}/16e-direccao-turma-resumo.png`, fullPage: true });
    ok('painel do DT: estado do trimestre por disciplina e alunos em risco com o motivo');
    await p.getByRole('tab', { name: /^Notas/ }).click();
    await p.locator('[data-aproveitamento]').getByText(/% positivas/).first().waitFor();
    await p.getByRole('tab', { name: /^Faltas/ }).click();
    const porJustificarDT = p.locator('[data-por-justificar] li').first();
    await porJustificarDT.getByRole('button', { name: 'Justificar' }).click();
    await porJustificarDT.getByPlaceholder(/Motivo/).fill('Doença, com atestado médico');
    await porJustificarDT.getByRole('button', { name: 'Guardar' }).click();
    await p.getByText(/Falta de .* justificada\./).waitFor();
    ok('painel do DT: justifica uma falta sem sair da página');
    await p.getByRole('tab', { name: /^Alunos/ }).click();
    await p.locator('[data-contactos] [data-aluno="Graça Lukeny"]').getByRole('link', { name: 'WhatsApp de Joana Lukeny' }).waitFor();
    const [listaReuniao] = await Promise.all([p.waitForEvent('download'), p.locator('[data-lista-reuniao]').click()]);
    if (!/^reuniao-encarregados-.+\.pdf$/.test(listaReuniao.suggestedFilename())) throw new Error(`PDF inesperado: ${listaReuniao.suggestedFilename()}`);
    await p.screenshot({ path: `${OUT}/16e-direccao-turma-alunos.png`, fullPage: true });
    ok('painel do DT: contactos dos encarregados com o estado no portal e a lista da reunião de pais em PDF');
    await p.getByRole('tab', { name: /^Conselho/ }).click();
    await p.getByRole('link', { name: 'Abrir o conselho de notas' }).waitFor();
    ok('painel do DT: separador do conselho de notas');
    await p.getByRole('link', { name: 'Perfil', exact: true }).click();
    await p.getByRole('heading', { name: 'Adão Ngola (fictício)' }).waitFor();
    await p.getByRole('link', { name: 'Alterar palavra-passe' }).waitFor();
    ok('perfil do professor com a ficha e o acesso à palavra-passe');
    await p.close();

    // 5g. Pagamentos: o director cria a propina e gera as mensalidades; a secretaria recebe e emite o recibo; a encarregada vê-o
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    // Início da escola: números, o que precisa de atenção, atalhos e as turmas
    await p.getByRole('heading', { name: 'Precisa de atenção' }).waitFor();
    await p.getByText(`Ano lectivo ${CAL.designacao}`).waitFor();
    // As turmas saíram do início do director (direcção pedagógica): estão na página Turmas
    await p.screenshot({ path: `${OUT}/17b-inicio-director.png`, fullPage: true });
    ok('início do director: ano lectivo, pendências e propinas');
    await p.getByRole('link', { name: 'Pagamentos' }).first().click();
    await p.getByRole('tab', { name: 'Preçário' }).click();
    await p.getByLabel('Nome').fill('Propina mensal');
    await p.getByLabel('Valor (Kz)').fill('5000');
    await p.getByLabel('Multa por atraso (%)').fill('10');
    await p.getByRole('button', { name: 'Criar' }).click();
    await p.getByText('Rubrica criada.').waitFor();
    p.once('dialog', (d) => d.accept());
    await p.getByRole('button', { name: 'Gerar propinas' }).click();
    await p.getByText(/mensalidades geradas para \d+ alunos/).waitFor();
    ok('director cria a propina mensal e gera as mensalidades');
    await p.screenshot({ path: `${OUT}/18-precario.png`, fullPage: true });
    await p.close();

    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    await p.getByRole('link', { name: 'Pagamentos', exact: true }).click();
    await p.getByLabel('Aluno', { exact: true }).fill('Graça');
    await p.getByRole('button', { name: /Graça Lukeny/ }).click();
    await p.getByLabel(/^Propina mensal – /).first().check();
    await p.getByLabel('Forma de pagamento').selectOption('multicaixa');
    await p.getByLabel('Referência (opcional)').fill('MCX-0001');
    [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Registar pagamento/ }).click()]);
    if (!(await ehPdf(dl))) throw new Error('O recibo não é um PDF');
    await p.getByText(/Pagamento registado: recibo n\.º 1\//).waitFor();
    ok(`secretaria regista o pagamento e descarrega o recibo (${dl.suggestedFilename()})`);
    await p.screenshot({ path: `${OUT}/19-pagamento.png`, fullPage: true });
    await p.getByRole('tab', { name: 'Dívidas' }).click();
    await p.locator('tr', { hasText: 'Graça Lukeny' }).waitFor();
    ok('lista de dívidas por turma');
    await p.goto(URL);
    const recebido = p.locator('.propinas .valor').first();
    await recebido.waitFor();
    if (/^0,00/.test((await recebido.innerText()).trim())) throw new Error('O início da secretaria não mostra o pagamento do mês');
    ok('início da secretaria mostra o recebido no mês');
    await p.close();

    p = await novaPagina(browser);
    await p.goto(URL);
    // a página pública (index.html) leva o encarregado à entrada com o seu perfil
    await p.getByRole('link', { name: 'Sou encarregado de educação' }).click();
    await p.getByText('Como encarregado(a)').waitFor();
    await p.locator('#email').fill(telJoana);
    await p.locator('#palavra-passe').fill('Familia#2026');
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: 'Os meus educandos' }).waitFor();
    if (!/[1-9]/.test(await p.locator('[data-indicador="faltas"] .valor').innerText())) throw new Error('O início devia mostrar as faltas injustificadas');
    await p.locator('[data-indicador="propinas"]').getByText('Propinas em atraso').waitFor();
    await p.locator('[data-grafico-faltas]').waitFor();
    await p.locator('[data-grafico-propinas]').waitFor();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/19-dashboard-encarregado.png`, fullPage: true });
    ok('encarregada vê o dashboard: média, faltas e propinas, com os gráficos das faltas por mês e das propinas');
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: /^Avisos\b/ }).click();
    const avisos = p.locator('section', { has: p.getByRole('heading', { name: /Avisos/ }) });
    await avisos.getByText('Falta vermelha (disciplinar) a Matemática').waitFor();
    await avisos.getByText(/Pagamento recebido: recibo n\.º 1\//).waitFor();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/20-avisos.png`, fullPage: true });
    await p.getByRole('button', { name: 'Marcar todos como lidos' }).click();
    await avisos.getByText('por ler').waitFor({ state: 'detached' });
    ok('encarregada vê os avisos na página «Avisos» e marca-os como lidos');
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Faltas', exact: true }).click();
    await p.locator('[data-falta]', { hasText: 'falta vermelha' }).first().waitFor();
    await p.getByText('Faltas, dia a dia').waitFor();
    ok('encarregada vê cada falta com a data, e a ocorrência da falta vermelha');
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Propinas', exact: true }).click();
    await p.getByText('Como pagar').waitFor();
    await p.getByText(/Venceu a \d\d\/\d\d\/\d{4}/).first().waitFor();
    [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Recibo n\.º .* em PDF/ }).first().click()]);
    if (!(await ehPdf(dl))) throw new Error('O recibo do portal não é um PDF');
    await p.screenshot({ path: `${OUT}/21-propinas-portal.png`, fullPage: true });
    ok('encarregada vê as propinas em atraso, a próxima, como pagar, e descarrega o recibo');
    await p.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Contactos', exact: true }).click();
    await p.getByRole('link', { name: '+244 222 000 101' }).waitFor();
    ok('encarregada vê os contactos da escola e o director de turma');
    await p.close();

    // 6. Transição por classe no Início do director (antes no Painel) e estágios (13.ª classe)
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    await p.getByRole('heading', { name: /Transição por classe/ }).waitFor();
    await p.getByRole('img', { name: '7.ª classe: 60 % transitam' }).waitFor();
    ok('início do director com a transição por classe');
    await p.screenshot({ path: `${OUT}/10-painel.png`, fullPage: true });
    await p.close();

    p = await novaPagina(browser);
    await entrar(p, 'coordenador@hbo201.test');
    await p.getByRole('link', { name: 'Estágios', exact: true }).click();
    const cartao = p.locator('.card', { hasText: 'Albertina Sakaita' });
    await cartao.getByText('Por concluir').waitFor();
    await cartao.getByRole('button', { name: 'Actualizar' }).click();
    await p.getByLabel('Nota do estágio').fill('13');
    await p.locator('#ed-tema').fill('Rede da escola');
    await p.getByLabel('Data da defesa').fill(CAL.dia3(60));
    await p.getByLabel('Nota da defesa').fill('14,5');
    await p.getByRole('button', { name: 'Gravar' }).click();
    await p.getByText('Estágio de Albertina Sakaita gravado.').waitFor();
    await cartao.getByText('Curso concluído').waitFor();
    ok('coordenação lança estágio e TFC; curso concluído');
    await p.screenshot({ path: `${OUT}/11-estagios.png`, fullPage: true });
    await p.close();

    // 6b. Subdirectores: cada um só tem o menu da sua área
    p = await novaPagina(browser);
    await entrar(p, 'subpedagogico@lda101.test');
    await p.getByText('Subdirector(a) pedagógico(a)').first().waitFor();
    const menuDe = async () => (await p.locator('#menu .menu-ligacao').allInnerTexts()).map((t) => t.trim());
    let menu = await menuDe();
    for (const item of ['Início', 'Turmas', 'Configuração']) if (!menu.includes(item)) throw new Error(`Falta «${item}» no menu do subdirector pedagógico`);
    for (const item of ['Pagamentos', 'Utilizadores', 'Auditoria']) if (menu.includes(item)) throw new Error(`«${item}» não é do subdirector pedagógico`);
    if (!menu.includes('Acompanhamento')) throw new Error('Falta «Acompanhamento» no menu do subdirector pedagógico');
    await p.locator('#titulo-pedagogico').waitFor();
    await p.screenshot({ path: `${OUT}/21-subdirector-pedagogico.png`, fullPage: true });
    ok('subdirector pedagógico: início com o acompanhamento; painel, turmas e configuração; sem pagamentos, utilizadores nem auditoria');
    // Acompanhamento da escola: lançamento, aproveitamento (PDF) e alunos em risco
    await p.getByRole('link', { name: 'Acompanhamento', exact: true }).click();
    await p.getByRole('heading', { name: 'Acompanhamento pedagógico' }).waitFor();
    await p.getByRole('tab', { name: /Aproveitamento/ }).click();
    await p.locator('section[aria-label="Aproveitamento"]').getByText('7.ª classe').first().waitFor();
    const [relAprov] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Relatório em PDF' }).click()]);
    if (!/^aproveitamento-1-trimestre\.pdf$/.test(relAprov.suggestedFilename())) throw new Error(`Nome do PDF: ${relAprov.suggestedFilename()}`);
    await p.getByRole('tab', { name: /Em risco/ }).click();
    await p.locator('section[aria-label="Alunos em risco"]').getByText(/7\.ª A/).first().waitFor();
    await p.screenshot({ path: `${OUT}/25-acompanhamento-risco.png`, fullPage: true });
    // Mapa geral a partir da página da turma
    await p.getByRole('link', { name: 'Turmas', exact: true }).click();
    await p.getByRole('link', { name: /7\.ª A/ }).first().click();
    await p.getByRole('link', { name: 'Mapa geral' }).click();
    await p.locator('#visao-unica tbody tr').first().waitFor();
    ok('acompanhamento: aproveitamento com PDF, alunos em risco e o mapa geral a partir da turma');
    await p.close();
    p = await novaPagina(browser);
    await entrar(p, 'subadministrativo@lda101.test');
    await p.locator('#titulo-administrativo').waitFor();
    menu = await menuDe();
    for (const item of ['Matrículas', 'Pagamentos', 'Documentos', 'Alunos']) if (!menu.includes(item)) throw new Error(`Falta «${item}» no menu do subdirector administrativo`);
    for (const item of ['Painel', 'Utilizadores', 'Auditoria']) if (menu.includes(item)) throw new Error(`«${item}» não é do subdirector administrativo`);
    await p.getByRole('link', { name: 'Pagamentos', exact: true }).click();
    await p.getByRole('tab', { name: 'Preçário' }).click();
    await p.getByRole('button', { name: 'Criar' }).waitFor();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/22-subdirector-administrativo.png`, fullPage: true });
    ok('subdirector administrativo: matrículas e pagamentos com o preçário; sem painel, utilizadores nem auditoria');
    // Dívidas com o contacto do encarregado e lista em PDF; relatório do mês em PDF
    await p.getByRole('tab', { name: 'Dívidas' }).click();
    const [listaDev] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Lista em PDF' }).click()]);
    if (listaDev.suggestedFilename() !== 'propinas-em-atraso.pdf') throw new Error(`Nome do PDF: ${listaDev.suggestedFilename()}`);
    await p.getByRole('tab', { name: 'Relatório do mês' }).click();
    const [relMes] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Relatório em PDF' }).click()]);
    if (!/^relatorio-financeiro-\d{4}-\d{2}\.pdf$/.test(relMes.suggestedFilename())) throw new Error(`Nome do PDF: ${relMes.suggestedFilename()}`);
    // Pedido de documento: registar, marcar como pronto e entregar
    await p.getByRole('link', { name: 'Documentos', exact: true }).click();
    await p.getByRole('heading', { name: 'Pedidos de documentos' }).waitFor();
    await p.getByRole('button', { name: 'Novo pedido' }).click();
    await p.locator('#pd-aluno').fill('Celeste');
    await p.getByRole('button', { name: /Celeste Tchipa/ }).click();
    await p.locator('#pd-tipo').selectOption({ label: 'Declaração de frequência' });
    await p.locator('#pd-requerente').fill('A mãe');
    await p.locator('#pd-telefone').fill('923 456 789');
    await p.getByRole('button', { name: 'Registar pedido' }).click();
    await p.getByText('Pedido registado.').waitFor();
    const pedidoDoc = p.locator('li', { hasText: 'Celeste Tchipa' }).first();
    await pedidoDoc.getByRole('button', { name: 'Marcar como pronto' }).click();
    await p.getByText('Marcado como pronto.').waitFor();
    await p.getByRole('button', { name: /^Prontos/ }).click();
    await p.locator('li', { hasText: 'Celeste Tchipa' }).getByRole('link', { name: /WhatsApp/ }).waitFor();
    await p.screenshot({ path: `${OUT}/26-pedidos-documentos.png`, fullPage: true });
    await p.locator('li', { hasText: 'Celeste Tchipa' }).getByRole('button', { name: 'Entregue' }).click();
    await p.getByText('Marcado como entregue.').waitFor();
    ok('subdirector administrativo: lista de devedores e relatório do mês em PDF; pedido de documento registado, pronto (aviso por WhatsApp) e entregue');
    await p.close();

    // 6c. Lançar notas (escola de demonstração: 7.ª A com 40 alunos): filtro, Enter desce na coluna, Ctrl+S grava
    p = await novaPagina(browser);
    await entrar(p, 'prof.mat@dem301.test');
    await p.locator('.atalhos').getByRole('link', { name: /Lançar notas/ }).click();
    await p.locator('input.nota').first().waitFor();
    // só a grelha: a tabela das datas das provas também tem linhas
    if (await p.locator('table.grelha tbody tr').count() !== 40) throw new Error('A 7.ª A de demonstração devia ter 40 alunos');
    if (await p.getByRole('button', { name: /PDF/ }).count()) throw new Error('Lançar notas não deve ter o PDF');
    await p.locator('input[data-l="0"][data-c="0"]').click();
    for (const n of ['12', '14,5', '9']) { await p.keyboard.type(n); await p.keyboard.press('Enter'); }
    if (await p.evaluate(() => document.activeElement.dataset.l) !== '3') throw new Error('Enter devia passar ao aluno seguinte');
    for (const [l, c, v] of [[0, 5, '13'], [0, 6, '11']]) await p.locator(`input[data-l="${l}"][data-c="${c}"]`).fill(v);
    await p.locator('.estado.por-gravar').waitFor();
    await p.keyboard.press('Control+s');
    await p.locator('.estado.gravado').waitFor();
    await p.screenshot({ path: `${OUT}/23-lancar-notas.png` });
    // Colar uma coluna de notas (NPT dos 3 primeiros alunos)
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.evaluate(() => navigator.clipboard.writeText('15\n16\n17\n'));
    await p.locator('input[data-l="0"][data-c="6"]').click();
    await p.keyboard.press('Control+v');
    await p.getByText('3 notas coladas.').waitFor();
    if (await p.locator('input[data-l="2"][data-c="6"]').inputValue() !== '17') throw new Error('Colar devia preencher os alunos seguintes');
    // Sem rede: fica guardado no aparelho e envia-se quando a rede volta
    await p.context().setOffline(true);
    await p.keyboard.press('Control+s');
    await p.locator('.estado.sem-rede').waitFor();
    await p.context().setOffline(false);
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.locator('.estado.gravado').waitFor();
    // Mini-pauta em Excel: descarregar o modelo (com as notas), preencher fora e carregar de volta
    const [modelo] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Descarregar modelo' }).click()]);
    if (!/^mini-pauta-MAT-7A-1T\.xlsx$/.test(modelo.suggestedFilename())) throw new Error(`Modelo da mini-pauta: ${modelo.suggestedFilename()}`);
    await modelo.saveAs(`${OUT}/mini-pauta-modelo.xlsx`);
    const { unzipSync, zipSync, strFromU8, strToU8 } = require('fflate');
    const partes = unzipSync(require('fs').readFileSync(`${OUT}/mini-pauta-modelo.xlsx`));
    let folhaXml = strFromU8(partes['xl/worksheets/sheet1.xml']);
    if (!folhaXml.includes('<v>14.5</v>')) throw new Error('O modelo devia trazer as notas já lançadas');
    // O professor escreve AV2 = 16,5 no 2.º aluno e AV1 = 18 no 4.º (A N.º, B Nome, C AV1, D AV2)
    if (folhaXml.includes('N.º de processo')) throw new Error('O modelo já não tem o n.º de processo');
    for (const [ref, v] of [['D13', '16.5'], ['C15', '18']]) {
      folhaXml = folhaXml.replace(new RegExp(`<c r="${ref}" s="6"(/>|>.*?</c>)`), `<c r="${ref}" s="6"><v>${v}</v></c>`);
    }
    partes['xl/worksheets/sheet1.xml'] = strToU8(folhaXml);
    await p.getByLabel('Ficheiro da mini-pauta em Excel').setInputFiles({
      name: 'mini-pauta-preenchida.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(zipSync(partes)),
    });
    await p.getByText('2 notas carregadas de 2 alunos.', { exact: false }).waitFor();
    if (await p.locator('input[data-l="1"][data-c="1"]').inputValue() !== '16,5') throw new Error('A nota do Excel devia entrar na grelha');
    await p.screenshot({ path: `${OUT}/23b-lancar-notas-excel.png` });
    await p.getByRole('button', { name: 'Gravar' }).click();
    await p.locator('.estado.gravado').waitFor();
    if (await p.locator('input[data-l="3"][data-c="0"]').inputValue() !== '18') throw new Error('A nota do Excel devia ficar gravada');
    // O Início mostra o que falta lançar, com o prazo
    await p.locator('a.marca').click();
    await p.locator('.lista-falta').getByText(/Faltam \d+ de 40 alunos/).waitFor();
    await p.screenshot({ path: `${OUT}/24-o-que-falta.png` });
    await p.goto(`${URL}#/lancar-notas`);
    await p.locator('input.nota').first().waitFor();
    await p.locator('#f-trimestre').selectOption('2');
    await p.getByText('Trimestre fechado: só consulta.').waitFor();
    ok('lançar notas: filtro, 40 alunos, Enter, colar uma coluna, sem rede fica no aparelho e envia ao voltar, mini-pauta em Excel (modelo e carregar), o que falta no Início, trimestre fechado só consulta');
    await p.close();

    // 6c. Director: contas geradas (utilizador numérico e palavra-passe), lista de acessos em PDF e acesso mestre às notas
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    await p.getByRole('link', { name: 'Utilizadores', exact: true }).click();
    await p.getByLabel('Nome').fill('Professora Gerada');
    await p.getByRole('button', { name: 'Criar e gerar acesso' }).click();
    const pj = (await p.locator('#novo-utilizador').innerText()).trim();
    const senhaGerada = (await p.locator('#nova-palavra-passe').innerText()).trim();
    if (!/^[1-9]\d{3}$/.test(pj)) throw new Error(`Utilizador gerado inválido: ${pj}`);
    await p.screenshot({ path: `${OUT}/29-utilizador-gerado.png` });
    const [listaAcessos] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Lista de acessos (PDF)' }).click()]);
    if (listaAcessos.suggestedFilename() !== 'lista-de-acessos.pdf') throw new Error('Lista de acessos: nome do ficheiro');
    await listaAcessos.saveAs(`${OUT}/lista-acessos.pdf`);
    // A palavra-passe só aparece agora: a folha para imprimir leva-a (window.print substituído no teste)
    await p.evaluate(() => { window.print = () => { window.__imprimiu = true; }; });
    await p.getByRole('button', { name: 'Imprimir folha de acesso' }).click();
    await p.waitForFunction(() => window.__imprimiu === true);
    const folhaTexto = await p.locator('.folha-acesso-equipa').textContent();
    if (!folhaTexto.includes(senhaGerada) || !folhaTexto.includes(pj)) throw new Error('A folha de acesso não tem o utilizador e a palavra-passe');
    ok('director cria uma conta sem email: utilizador numérico e palavra-passe mostrados uma vez, folha para imprimir e lista de acessos sem palavras-passe');
    await p.getByRole('link', { name: 'Acesso mestre' }).first().click();
    await p.locator('#mestre-activo').check();
    await p.locator('#menu').getByText('Activo').waitFor();
    const linhaTurma = p.locator('.list-group-item', { hasText: '7.ª A' }).first();
    await linhaTurma.getByRole('button', { name: 'Notas' }).click();
    await linhaTurma.getByRole('link', { name: 'FIS', exact: true }).waitFor();
    await p.screenshot({ path: `${OUT}/30-acesso-mestre.png` });
    await linhaTurma.getByRole('link', { name: 'FIS', exact: true }).click();
    await p.getByText('Acesso mestre activo.').waitFor();
    await p.getByLabel('AV1 de Graça Lukeny').fill('15');
    const gravarMestre = p.getByRole('button', { name: 'Gravar notas' });
    if (await gravarMestre.isEnabled()) throw new Error('O acesso mestre gravou sem justificação num trimestre publicado');
    await p.getByLabel(/Justificação \(obrigatória/).fill('Correcção pedida pelo conselho pedagógico');
    await gravarMestre.click();
    await p.getByText('Notas gravadas pelo acesso mestre e registadas na auditoria.').waitFor();
    await p.screenshot({ path: `${OUT}/31-acesso-mestre-notas.png`, fullPage: true });
    ok('acesso mestre: o director altera as notas de um trimestre publicado, com justificação');
    await p.getByRole('link', { name: 'Auditoria' }).first().click();
    await p.getByText('Correcção pedida pelo conselho pedagógico').waitFor();
    await p.getByText('Alteração pelo acesso mestre').first().waitFor();
    ok('a alteração pelo acesso mestre fica na auditoria com a justificação');

    // Acesso mestre: a mesma mini-pauta em Excel (modelo e carregar) nas notas do director
    await p.goBack();
    await p.getByText('Acesso mestre activo.').waitFor();
    const [modeloMestre] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Descarregar modelo' }).click()]);
    if (!/^mini-pauta-FIS-7A-1T\.xlsx$/.test(modeloMestre.suggestedFilename())) throw new Error(`Modelo do acesso mestre: ${modeloMestre.suggestedFilename()}`);
    {
      const { unzipSync, zipSync, strFromU8, strToU8 } = require('fflate');
      const partes = unzipSync(require('fs').readFileSync(await modeloMestre.path()));
      let xml = strFromU8(partes['xl/worksheets/sheet1.xml']);
      const nome = xml.match(/<c r="B12"[^>]*><is><t[^>]*>(.*?)<\/t>/)[1];
      xml = xml.replace(/<c r="C12" s="(\d+)"(\/>|>.*?<\/c>)/, '<c r="C12" s="$1"><v>13</v></c>');
      partes['xl/worksheets/sheet1.xml'] = strToU8(xml);
      await p.getByLabel('Ficheiro da mini-pauta em Excel').setInputFiles({
        name: 'mini-pauta-fis.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(zipSync(partes)),
      });
      await p.getByText(/1 nota carregada|notas carregadas/).waitFor();
      if (await p.getByLabel(`AV1 de ${nome}`).inputValue() !== '13') throw new Error('A nota do Excel devia entrar na grelha do acesso mestre');
      await p.getByLabel(/Justificação \(obrigatória/).fill('Notas corrigidas a partir da mini-pauta em Excel');
      await p.screenshot({ path: `${OUT}/31b-acesso-mestre-excel.png`, fullPage: true });
      await p.getByRole('button', { name: 'Gravar notas' }).click();
      await p.waitForTimeout(300);
      await p.getByText('Notas gravadas pelo acesso mestre e registadas na auditoria.').waitFor();
    }
    ok('acesso mestre: mini-pauta em Excel (modelo da disciplina e carregar), gravada com justificação');

    // Utilizadores: lista do Excel (nome, n.º de agente, email, perfil) gera as credenciais de várias pessoas
    await p.getByRole('link', { name: 'Utilizadores', exact: true }).click();
    const [modeloEquipa] = await Promise.all([p.waitForEvent('download'), p.locator('[data-lista-excel]').getByRole('button', { name: 'Descarregar modelo' }).click()]);
    if (modeloEquipa.suggestedFilename() !== 'lista-da-equipa.xlsx') throw new Error('Modelo da lista da equipa: nome do ficheiro');
    await p.getByLabel('Ficheiro da lista da equipa em Excel').setInputFiles({ name: 'equipa.csv', mimeType: 'text/csv', buffer: Buffer.from(
      'Nome;N.º de agente;Email (opcional);Perfil (opcional)\r\nProfessor Da Lista (fictício);AG-7001;;\r\n'
      + 'Coordenadora Da Lista (fictícia);;coord.lista@lda101.test;Coordenador\r\nSem Agente Da Lista (fictício);;;\r\n') });
    await p.getByText('2 pessoas prontas').waitFor();
    await p.getByText('Falta o n.º de agente.').waitFor();
    await p.getByRole('button', { name: 'Gerar acessos (2)' }).click();
    await p.getByText('2 acessos criados.').waitFor();
    const credLista = p.locator('[data-importados] tbody tr');
    if (await credLista.count() !== 2) throw new Error('A lista devia mostrar 2 credenciais');
    if (!/^[1-9]\d{3}$/.test((await credLista.first().locator('td').nth(4).innerText()).trim())) throw new Error('Credencial da lista sem utilizador numérico');
    await p.screenshot({ path: `${OUT}/29b-utilizadores-lista-excel.png`, fullPage: true });
    await p.evaluate(() => { window.__imprimiu = false; window.print = () => { window.__imprimiu = true; }; });
    await p.getByRole('button', { name: 'Imprimir folhas de acesso (2)' }).click();
    await p.waitForFunction(() => window.__imprimiu === true);
    if (await p.locator('.folha-acesso-equipa').count() !== 2) throw new Error('Devia haver uma folha de acesso por pessoa');
    if (!(await p.locator('.folha-acesso-equipa').first().textContent()).includes('AG-7001')) throw new Error('A folha devia ter o n.º de agente');
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    ok('utilizadores: lista do Excel com n.º de agente gera 2 acessos (1 linha recusada com o motivo) e uma folha por pessoa');

    // Configuração > Permissões: o director tira ao subdirector pedagógico a autorização de criar turmas
    await p.getByRole('link', { name: 'Configuração', exact: true }).click();
    await p.getByRole('tab', { name: 'Permissões' }).click();
    await p.locator('#aut-ped').uncheck();
    await p.getByText('Subdirector pedagógico: já não pode criar turmas.').waitFor();
    await p.screenshot({ path: `${OUT}/32-autorizacao-turmas.png` });

    // Distribuição: painel do menu com as turmas, as disciplinas, a carga horária e a carga de cada professor
    await p.getByRole('link', { name: 'Distribuição', exact: true }).click();
    await p.locator('#d-turma').selectOption({ label: await p.locator('#d-turma option', { hasText: '7.ª A' }).first().innerText() });
    const profMat = p.getByLabel('Professor de Matemática na 7.ª A', { exact: false });
    const original = await profMat.inputValue();
    await profMat.selectOption({ label: 'Lurdes Cambuta (fictícia)' });
    await p.getByText('por gravar', { exact: true }).waitFor();
    await p.locator('form', { has: profMat }).getByRole('button', { name: /^Gravar/ }).click();
    await p.getByText(/7\.ª A.*: distribuição gravada\./).waitFor();
    await p.locator('[data-cargas]').getByText('Lurdes Cambuta (fictícia)').waitFor();
    await p.screenshot({ path: `${OUT}/33-distribuicao.png`, fullPage: true });
    await profMat.selectOption(original);
    await p.locator('form', { has: profMat }).getByRole('button', { name: /^Gravar/ }).click();
    await p.waitForFunction((v) => document.querySelector('[aria-label^="Professor de Matemática na 7.ª A"]')?.value === v, original);
    await p.locator('form', { has: profMat }).getByText('por gravar', { exact: true }).waitFor({ state: 'detached' });
    ok('distribuição: o director muda o professor de uma disciplina da 7.ª A, vê a carga por professor e repõe');
    await p.close();

    // O subdirector pedagógico sem autorização não vê «Nova turma»; o director volta a autorizar
    p = await novaPagina(browser);
    await entrar(p, 'subpedagogico@lda101.test');
    await p.getByRole('link', { name: 'Turmas', exact: true }).click();
    await p.getByText('O director não autorizou o seu perfil a criar turmas.').waitFor();
    if (await p.getByRole('button', { name: 'Nova turma' }).count()) throw new Error('Sem autorização, o subdirector não devia ver «Nova turma»');
    await p.getByRole('link', { name: 'Distribuição', exact: true }).waitFor();
    await p.close();
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    // a autorização está só em Configuração > Permissões (já não na página Turmas)
    await p.getByRole('link', { name: 'Configuração', exact: true }).click();
    await p.getByRole('tab', { name: 'Permissões' }).click();
    await p.locator('#aut-ped').check();
    await p.getByText('Subdirector pedagógico: pode criar turmas.').waitFor();
    ok('turmas: sem autorização do director, o subdirector pedagógico não cria turmas; o director volta a autorizar');
    await p.close();

    // A professora criada entra com o utilizador numérico (em minúsculas também) e a palavra-passe que o
    // director lhe deu, sem ter de a trocar; muda-a no perfil e, daí em diante, entra com a sua
    p = await novaPagina(browser);
    await p.goto(`${URL}#/entrar?perfil=professor`);
    await p.getByLabel('Utilizador, telemóvel ou email').fill(pj.toLowerCase());
    await p.getByLabel('Palavra-passe').fill(senhaGerada);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: /Olá/ }).waitFor();
    await p.goto(p.url().replace(/#.*$/, '#/perfil'));
    await p.getByRole('link', { name: 'Alterar palavra-passe' }).click();
    await p.getByLabel('Palavra-passe actual').fill(senhaGerada);
    await p.getByLabel('Nova palavra-passe', { exact: true }).fill('Professora#2026');
    await p.getByLabel('Repita a nova palavra-passe').fill('Professora#2026');
    await p.getByRole('button', { name: 'Gravar' }).click();
    await p.getByText('Palavra-passe alterada.').waitFor();
    await p.close();
    p = await novaPagina(browser);
    await p.goto(`${URL}#/entrar?perfil=professor`);
    await p.getByLabel('Utilizador, telemóvel ou email').fill(pj);
    await p.getByLabel('Palavra-passe').fill(senhaGerada);
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByText('Utilizador ou palavra-passe incorrectos.').waitFor();
    await p.getByLabel('Palavra-passe').fill('Professora#2026');
    await p.getByRole('button', { name: 'Entrar', exact: true }).click();
    await p.getByRole('heading', { name: /Olá/ }).waitFor();
    ok('a conta criada pelo director entra sem trocar a palavra-passe, muda-a no perfil e passa a entrar com a sua (a antiga deixa de servir)');
    await p.close();

    // 7. Telemóvel (360 px): professora a lançar notas
    p = await novaPagina(browser, { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await entrar(p, 'marta@hbo201.test');
    await p.screenshot({ path: `${OUT}/08-telemovel-inicio.png` });
    await p.locator('.secao-disciplinas').getByRole('link', { name: /10\.ª A/ }).first().click();
    await p.locator('li', { hasText: 'PROG' }).getByRole('link', { name: 'Notas' }).click();
    await p.getByRole('heading', { name: 'Notas de PROG' }).waitFor();
    const larg = await p.evaluate(() => document.documentElement.scrollWidth);
    if (larg > 360) throw new Error(`A página tem scroll horizontal: ${larg}px`);
    ok('telemóvel: grelha de notas sem scroll horizontal da página');
    await p.screenshot({ path: `${OUT}/09-telemovel-notas.png`, fullPage: true });
    // Menu do telemóvel: botão à esquerda e menu em ecrã inteiro, sem nada por baixo
    const botaoMenu = p.getByRole('button', { name: 'Abrir o menu' });
    const marca = p.locator('.lateral-topo').getByText('PJschool');
    if ((await botaoMenu.boundingBox()).x > (await marca.boundingBox()).x) throw new Error('O botão do menu não está à esquerda');
    await botaoMenu.click();
    await p.waitForTimeout(400); // fim da animação de entrada
    const caixa = await p.locator('aside.lateral.aberta').boundingBox();
    if (caixa.x !== 0 || caixa.y !== 0 || caixa.width < 360 || caixa.height < 740) throw new Error(`O menu não cobre o ecrã: ${JSON.stringify(caixa)}`);
    await p.screenshot({ path: `${OUT}/09b-telemovel-menu.png` });
    await p.getByRole('link', { name: 'Perfil', exact: true }).click();
    await p.locator('aside.lateral.aberta').waitFor({ state: 'detached' });
    ok('telemóvel: o menu abre à esquerda em ecrã inteiro e fecha ao navegar');
    await p.close();

    // 8. Landing no telemóvel: menu à esquerda em ecrã inteiro, sem scroll horizontal
    p = await novaPagina(browser, { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.goto(URL);
    await p.getByRole('heading', { level: 1, name: 'PJschool: o melhor, mais simples, eficiente e moderno sistema de gestão escolar angolano' }).waitFor();
    if ((await p.evaluate(() => document.documentElement.scrollWidth)) > 360) throw new Error('A página inicial pública tem scroll horizontal');
    await p.screenshot({ path: `${OUT}/00-pagina-inicial-telemovel.png`, fullPage: true });
    await p.goto(`${URL}#/entrar`);
    await p.getByRole('heading', { name: 'Escolha o seu perfil' }).waitFor();
    if ((await p.evaluate(() => document.documentElement.scrollWidth)) > 360) throw new Error('A landing tem scroll horizontal');
    await p.getByRole('button', { name: 'Iniciar sessão' }).first().click();
    const escolhaMovel = p.getByRole('dialog', { name: 'Aceder à sua conta como:' });
    await escolhaMovel.waitFor();
    await p.waitForTimeout(300);
    const enc = await escolhaMovel.getByRole('button', { name: /^Encarregado/ }).boundingBox();
    if (enc.y + enc.height > 740) throw new Error('A opção Encarregado fica fora do ecrã');
    await p.screenshot({ path: `${OUT}/00-escolher-telemovel.png` });
    await p.keyboard.press('Escape');
    await escolhaMovel.waitFor({ state: 'detached' });
    await p.getByRole('button', { name: 'Abrir o menu' }).click();
    const menuLanding = p.getByRole('dialog', { name: 'Menu' });
    await menuLanding.waitFor();
    await p.screenshot({ path: `${OUT}/00-landing-menu.png` });
    await menuLanding.getByRole('button', { name: /^Professor/ }).click();
    await p.getByText('Como professor(a)').waitFor();
    ok('landing no telemóvel: os 5 perfis cabem no ecrã e o menu em ecrã inteiro leva ao formulário');
    await p.close();

    // 9. Sem internet (telemóvel): a aplicação abre com a sessão e os dados guardados; o pagamento fica no
    //    telemóvel e é enviado sozinho (uma só vez) quando a rede volta; «Sair» apaga o que ficou guardado
    p = await novaPagina(browser, { viewport: { width: 390, height: 844 } });
    const ctxOff = p.context();
    await entrar(p, 'secretaria@lda101.test');
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    await p.goto(`${URL}#/pagamentos`);
    await p.getByLabel('Aluno', { exact: true }).fill('Ana Domingos');
    await p.getByRole('button', { name: /Ana Domingos/ }).click();
    await p.getByLabel(/^Propina mensal – /).first().waitFor();
    await p.waitForTimeout(2500); // lista de alunos guardada para a pesquisa sem rede
    await ctxOff.setOffline(true);
    await p.close();
    p = await ctxOff.newPage();
    p.on('console', (m) => { if (m.type() === 'error') erros.push(`[consola] ${m.text()} (${m.location().url || '?'}, depois de ${passos.length} passos)`); });
    p.on('pageerror', (e) => erros.push(`[página] ${e.message}`));
    await p.goto(`${URL}#/pagamentos`);
    await p.locator('#sem-internet').waitFor();
    await p.getByLabel('Aluno', { exact: true }).fill('domingos ana');
    await p.getByRole('button', { name: /Ana Domingos/ }).click();
    await p.getByLabel(/^Propina mensal – /).first().check();
    await p.getByRole('button', { name: /Registar pagamento/ }).click();
    await p.getByText(/ficou guardado neste telemóvel/).first().waitFor();
    await p.locator('#por-enviar').getByText('1 registo por enviar').waitFor();
    // Recibo provisório para entregar já; a propina paga não se pode pagar outra vez enquanto não seguir
    await p.locator('[data-pagamentos-por-enviar]').getByRole('button', { name: 'Recibo provisório' }).waitFor();
    if (!(await p.getByLabel(/^Propina mensal – /).first().isDisabled())) throw new Error('A propina por enviar ainda se pode pagar outra vez');
    await p.screenshot({ path: `${OUT}/32-sem-internet.png`, fullPage: true });
    ok('sem internet: a aplicação abre, pesquisa nos dados guardados e o pagamento fica no telemóvel, com recibo provisório');
    await p.getByRole('link', { name: 'O que está guardado' }).click();
    await p.getByRole('heading', { name: 'Disponível sem internet' }).waitFor();
    await p.getByText('Alunos da escola (pesquisa)').waitFor();
    if (!(await p.locator('[data-actualizar-tudo]').isDisabled())) throw new Error('«Actualizar tudo agora» devia esperar pela rede');
    ok('«Disponível sem internet» mostra o que está guardado no telemóvel');
    await p.goto(`${URL}#/pagamentos`);
    await p.locator('#sem-internet').waitFor();
    await p.getByLabel('Aluno', { exact: true }).fill('domingos ana');
    await p.getByRole('button', { name: /Ana Domingos/ }).click();
    await p.locator('[data-pagamentos-por-enviar]').waitFor();
    await ctxOff.setOffline(false);
    await p.getByText('1 registo feito sem internet foi enviado.').waitFor({ timeout: 45000 });
    await p.getByText(/^Recibo n\.º/).first().waitFor();
    if ((await p.getByText(/^Recibo n\.º/).count()) > 1) throw new Error('O pagamento foi registado mais de uma vez');
    ok('a rede volta: o pagamento é enviado sozinho, uma só vez, e a página actualiza-se');
    await p.getByRole('button', { name: 'Abrir o menu' }).click();
    await p.getByRole('button', { name: 'Sair' }).click();
    await p.waitForURL(/#\/entrar/);
    await p.waitForTimeout(500);
    const guardadas = await p.evaluate(() => new Promise((ok2) => {
      const r = indexedDB.open('pjschool-offline');
      r.onsuccess = () => { const c = r.result.transaction('respostas').objectStore('respostas').count(); c.onsuccess = () => ok2(c.result); };
    }));
    if (guardadas !== 0 || (await p.evaluate(() => localStorage.getItem('gestao-escolar.token')))) throw new Error('«Sair» não apagou os dados do telemóvel');
    ok('«Sair» apaga a sessão e os dados guardados no telemóvel');
    await p.close();

    // 10. Director: apagar o que criou por engano (pede confirmação); o que já tem dados recusa e explica porquê
    p = await novaPagina(browser);
    await entrar(p, 'director@lda101.test');
    p.on('dialog', (d) => d.accept());
    await p.getByRole('link', { name: 'Configuração', exact: true }).click();
    await p.getByRole('tab', { name: 'Cursos e disciplinas' }).click();
    await p.locator('#di-nome').fill('Disciplina Por Engano');
    await p.locator('#di-sig').fill('ENG');
    await p.getByRole('button', { name: 'Criar disciplina' }).click();
    await p.getByText('Disciplina criada.').waitFor();
    await p.getByRole('button', { name: 'Apagar a disciplina Disciplina Por Engano' }).click();
    await p.getByText('Disciplina «Disciplina Por Engano» apagada.').waitFor();
    if (await p.getByText('Disciplina Por Engano', { exact: true }).count()) throw new Error('A disciplina continua na lista');
    ok('configuração: a disciplina criada por engano apaga-se (com confirmação)');
    await p.getByRole('button', { name: /^Apagar a disciplina Língua Portuguesa/ }).click();
    await p.getByText(/Não é possível apagar a disciplina Língua Portuguesa: faz parte de/).waitFor();
    await p.screenshot({ path: `${OUT}/33-apagar-recusado.png`, fullPage: true });
    ok('uma disciplina usada nos planos não se apaga: a mensagem diz porquê e o que fazer');
    await turmasDoDirector(p);
    await p.getByRole('button', { name: 'Nova turma' }).click();
    // A turma nasce do catálogo: só o curso (ou nível) e a classe; a escola já tem a 7.ª e o plano, que ficam como estão
    await p.locator('#t-cat-curso').selectOption('c040');
    await p.locator('#t-cat-classe').selectOption('7');
    await p.locator('#t-nome').fill('Z');
    await p.getByRole('button', { name: 'Criar turma' }).click();
    await p.getByText(/^Turma criada/).first().waitFor();
    await p.getByRole('button', { name: /^Apagar a turma 7\.ª Z/ }).click();
    await p.getByText(/^Turma 7\.ª Z.* apagada\.$/).waitFor();
    if (await p.getByRole('button', { name: /^Apagar a turma 7\.ª A/ }).count()) throw new Error('A 7.ª A tem alunos e não devia mostrar «Apagar»');
    ok('turmas: nova turma só com o nível e a classe do catálogo; uma turma vazia apaga-se; as que têm alunos não mostram «Apagar»');
    await p.close();

    // 11. Facturas do director (facturação electrónica): o módulo está desligado em todas as escolas e aqui não há enviador, por
    //     isso as respostas da API são fingidas. Prova-se o ecrã: que cabe no telemóvel e que as janelas funcionam no browser
    p = await novaPagina(browser, { viewport: { width: 390, height: 844 } });
    const recusada = { id: 'f1', numero: 'FR FRA1/7', tipo: 'FR', data: '2027-02-05', total: 45000, estado: 'rejeitado', semValorFiscal: true, factura: null, natureza: null, motivo: null,
      clienteNome: 'Maria Exemplo', clienteNif: '5000000077', alunoId: 'a1', alunoNome: 'João Exemplo', recibo: '7/2027', accao: 'nif',
      erros: [{ codigo: 'E11', descricao: 'NIF desconhecido' }], explicacao: 'A AGT não aceitou o NIF de quem compra.' };
    let porResolver = true;
    let porAvisar = true; // entrega 12: uma contingência de que a AGT ainda não foi informada
    let porVer = true; //    e uma factura que o comprador recusou
    let porFacturar = true; // e um pagamento registado com a emissão parada
    const serie = { id: 's1', codigo: 'FR27SMY72CHB31N', tipo: 'FR', ano: 2027, contingencia: false, recuperacao: false, estado: 'U', usados: 1204, faltam: 98796, estabelecimento: 'Sede' };
    await p.route(/\/api\/v1\/escola$/, async (rota) => { const r = await rota.fetch(); await rota.fulfill({ response: r, json: { ...(await r.json()), facturacaoElectronica: true } }); });
    await p.route(/\/api\/v1\/facturacao\/acompanhamento$/, (rota) => rota.fulfill({ json: {
      totais: { rejeitados: porResolver ? 1 : 0, aEspera: 1, atrasados: porResolver ? 1 : 0, atrasadosGraves: 0, paragensDaEscola: 0, porFacturar: porFacturar ? 1 : 0, valorPorFacturar: 46500 },
      rejeitados: porResolver ? [recusada] : [], atrasados: porResolver ? [{ ...recusada, id: 'f2', numero: 'FR FRA1/8', estado: 'enviado', horas: 3, grave: false }] : [], paragens: [], comAviso: [],
      notasCredito: [{ ...recusada, id: 'n1', numero: 'NC NCA1/1', tipo: 'NC', factura: 'FR FRA1/5', natureza: 'anulacao', motivo: 'Pagamento em duplicado', estado: 'valido' }],
      porFacturar: porFacturar ? [{ pagamentoId: 'p1', recibo: '9/2027', data: '2027-02-05', total: 46500, motivos: ['emissao_parada'], alunoId: 'a1', alunoNome: 'João Exemplo', estabelecimentoId: 'e1', limite: '2027-02-12', foraDoPrazo: true }] : [],
      adiantamentos: [],
      comunicacao: { impedimento: null, contingencia: false, dias: 0, nivel: null, anoSeguinte: 2028 }, reposicao: null, conferencia: { dia: '2027-12-19', feitaEm: '2027-12-20T03:05:00Z', naAgt: 4, aqui: 4 },
      contingencias: porAvisar ? [{ id: 'k1', inicio: '2027-12-20T08:10:00Z', fim: '2027-12-20T11:00:00Z', avisadaEm: null, documentos: 3 }] : [],
      diferencas: porVer ? [{ id: 'x1', tipo: 'comprador', numero: 'FR FRA1/5', dia: '2027-12-12', total: 45000, totalAgt: 45000, alunoId: 'a1', alunoNome: 'João Exemplo', documentoId: 'f5', recusaMotivo: null, comNota: false }] : [],
      series: [serie, { ...serie, id: 's2', codigo: 'FR27SMY72CHB33C', contingencia: true }, { ...serie, id: 's3', codigo: 'FR28SMY72CHB36N', ano: 2028 }], pedidosSeries: [] } }));
    await p.route(/\/api\/v1\/facturacao\/contingencias\/k1\/avisada$/, (rota) => { porAvisar = false; return rota.fulfill({ json: { id: 'k1' } }); });
    await p.route(/\/api\/v1\/facturacao\/diferencas\/x1\/recusa$/, (rota) => { porVer = false; return rota.fulfill({ json: { id: 'x1', tratada: true } }); });
    await p.route(/\/api\/v1\/facturacao\/pagamentos\/p1\/facturar$/, (rota) => { porFacturar = false; return rota.fulfill({ json: { facturas: ['FR FRA1/10'] } }); });
    await p.route(/\/api\/v1\/facturacao\/facturas\/f1\/substituir$/, (rota) => { porResolver = false; return rota.fulfill({ json: { id: 'f9', numero: 'FR FRA1/9' } }); });
    await entrar(p, 'director@lda101.test');
    await p.goto(`${URL}#/pagamentos?separador=facturas`);
    await p.getByRole('heading', { name: 'Recusadas pela AGT (1)' }).waitFor();
    if ((await p.evaluate(() => document.documentElement.scrollWidth)) > 390) throw new Error('As facturas do director têm scroll horizontal no telemóvel');
    await p.screenshot({ path: `${OUT}/34-facturas-director.png`, fullPage: true });
    await p.getByRole('button', { name: 'Emitir outra no lugar da FR FRA1/7' }).click();
    const outraFactura = p.getByRole('dialog', { name: 'Emitir outra factura' });
    await outraFactura.getByLabel('NIF certo').fill('5000000078');
    await p.screenshot({ path: `${OUT}/35-emitir-outra.png` });
    await outraFactura.getByRole('button', { name: 'Emitir a factura' }).click();
    await p.getByText('Saiu a FR FRA1/9 no lugar da FR FRA1/7.').first().waitFor();
    await p.getByRole('button', { name: 'Já informei a AGT' }).click();
    await p.locator('[data-contingencia]').waitFor({ state: 'detached' });
    await p.getByRole('button', { name: 'Facturar o recibo 9/2027' }).click();
    await p.locator('[data-por-facturar]').waitFor({ state: 'detached' });
    await p.getByLabel('Pergunte ao encarregado porque a recusou').fill('Diz que já tinha pago');
    await p.getByLabel('Prova do serviço da FR FRA1/5').fill('Matrícula, na pasta do aluno');
    await p.getByRole('button', { name: 'Manter a factura' }).click();
    await p.locator('[data-recusas]').waitFor({ state: 'detached' });
    await p.locator('[data-tudo-em-dia]').waitFor();
    ok('facturas do director: a recusada explica-se e emite-se outra com o NIF certo; marca-se a AGT como informada, factura-se um pagamento que esperava e trata-se a que o encarregado recusou; no telemóvel e sem scroll horizontal');
    await p.close();

    // XSS guardado (revisão de segurança, etapa 27): nomes com código ficam texto em todo o lado
    p = await novaPagina(browser);
    await entrar(p, 'secretaria@lda101.test');
    const NOME_XSS = '<img src=x onerror="window.__xss=1">Teste XSS';
    const EE_XSS = '<svg onload="window.__xss=2">Encarregado XSS';
    await p.getByRole('link', { name: 'Matrículas' }).first().click();
    await p.getByLabel('Nome completo').fill(NOME_XSS);
    await p.getByLabel('Data de nascimento').fill('2013-05-05');
    await p.locator('#m-ee-nome').fill(EE_XSS);
    await p.locator('#m-ee-tel').fill('+244 923 999 777');
    await p.locator('#m-turma').selectOption(await p.locator('#m-turma option', { hasText: '7.ª A' }).getAttribute('value'));
    await p.getByRole('button', { name: 'Matricular' }).click();
    await p.getByRole('status').filter({ hasText: 'matriculado(a)' }).waitFor();
    const semCodigo = async (onde) => {
      const xss = await p.evaluate(() => window.__xss);
      const injectado = await p.locator('img[src="x"], svg[onload]').count();
      if (xss !== undefined || injectado) throw new Error(`XSS executado ou HTML injectado (${onde})`);
    };
    await semCodigo('mensagem da matrícula');
    await p.getByRole('link', { name: 'Alunos', exact: true }).click();
    await p.locator('#pesquisa').fill('Teste XSS');
    await p.getByText(NOME_XSS, { exact: true }).first().waitFor();
    await semCodigo('lista de alunos');
    await p.getByText(NOME_XSS, { exact: true }).first().click();
    await p.getByText(EE_XSS, { exact: true }).first().waitFor();
    await semCodigo('ficha do aluno');
    ok('XSS guardado: nomes com <img onerror> e <svg onload> aparecem como texto e o código nunca corre');
    await p.close();
  } catch (e) {
    erros.push(`[teste] ${e.message}`);
    console.log('FALHOU:', e.message);
    // Captura das páginas abertas no momento da falha (no CI ficam no artefacto «e2e-falhou»)
    let k = 0;
    for (const contexto of browser.contexts()) {
      for (const pagina of contexto.pages()) {
        await pagina.screenshot({ path: `${OUT}/falha-${++k}.png`, fullPage: true }).catch(() => {});
        console.log(`Captura da falha: falha-${k}.png (${pagina.url()})`);
        // O texto da página vai também para o registo, para se ver a falha sem descarregar o artefacto
        const texto = await pagina.locator('body').innerText().catch(() => '');
        console.log(texto.replace(/\n{2,}/g, '\n').slice(0, 3000));
      }
    }
  } finally {
    await browser.close();
    console.log(`\n${passos.length} passos OK`);
    console.log(erros.length ? `ERROS:\n${erros.join('\n')}` : 'Sem erros na consola.');
  }
// 401 (login errado), 403 (conta de outro perfil), 409 (conflito) e a falta de rede são provocados de propósito
})().then(() => { if (erros.some((e) => !ERROS_CONHECIDOS.test(e))) process.exitCode = 1; });
