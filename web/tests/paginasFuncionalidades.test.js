import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Páginas públicas de cada funcionalidade (https://pjschool.tech/funcionalidades/<nome>/): HTML simples para o Google
const raiz = join(__dirname, '..');
const SITE = 'https://pjschool.tech';
const ler = (caminho) => new DOMParser().parseFromString(readFileSync(join(raiz, caminho), 'utf8'), 'text/html');
const nomes = readdirSync(join(raiz, 'funcionalidades'), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name).sort();
const paginas = nomes.map((nome) => ({ nome, url: `${SITE}/funcionalidades/${nome}/`, doc: ler(`funcionalidades/${nome}/index.html`) }));
const meta = (doc, sel) => doc.querySelector(sel)?.getAttribute('content');
const texto = (doc) => doc.body.textContent.replace(/\s+/g, ' ');

describe('Páginas das funcionalidades', () => {
  it('existem pelo menos as páginas principais', () => {
    expect(nomes).toEqual(expect.arrayContaining(['matriculas', 'notas-e-pautas', 'portal-do-encarregado', 'faltas', 'propinas']));
    for (const nome of nomes) expect(existsSync(join(raiz, 'funcionalidades', nome, 'index.html'))).toBe(true);
  });

  it.each(paginas)('$nome: título e descrição próprios, no tamanho que o Google mostra', ({ doc }) => {
    const titulo = doc.querySelector('title').textContent;
    const descricao = meta(doc, 'meta[name="description"]');
    expect(titulo).toContain('PJschool');
    expect(titulo.length).toBeLessThanOrEqual(60);
    expect(descricao).toContain('PJschool');
    expect(descricao).toContain('Angola');
    expect(descricao.length).toBeGreaterThanOrEqual(70);
    expect(descricao.length).toBeLessThanOrEqual(160);
    expect(meta(doc, 'meta[property="og:title"]')).toBe(titulo);
    expect(meta(doc, 'meta[property="og:description"]')).toBe(descricao);
  });

  it('títulos e descrições não se repetem entre páginas nem com a página inicial', () => {
    const todas = [...paginas.map((p) => p.doc), ler('index.html'), ler('quem-somos/index.html')];
    const titulos = todas.map((d) => d.querySelector('title').textContent);
    const descricoes = todas.map((d) => meta(d, 'meta[name="description"]'));
    expect(new Set(titulos).size).toBe(todas.length);
    expect(new Set(descricoes).size).toBe(todas.length);
  });

  it.each(paginas)('$nome: endereço canónico e pré-visualização com o endereço da página', ({ doc, url }) => {
    expect(doc.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(url);
    expect(meta(doc, 'meta[property="og:url"]')).toBe(url);
    expect(meta(doc, 'meta[property="og:image"]')).toBe(`${SITE}/partilha.png?v=2`);
    expect(doc.documentElement.getAttribute('lang')).toBe('pt-AO');
  });

  it.each(paginas)('$nome: um só título principal e texto com «PJschool», «gestão escolar» e «Angola»', ({ doc }) => {
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    const t = texto(doc);
    expect(t).toContain('PJschool');
    expect(t.toLowerCase()).toContain('gestão escolar');
    expect(t).toContain('Angola');
  });

  it.each(paginas)('$nome: dados estruturados válidos, com as migalhas e as perguntas iguais às da página', ({ doc, url }) => {
    const blocos = [...doc.querySelectorAll('script[type="application/ld+json"]')];
    expect(blocos).toHaveLength(1);
    const grafo = JSON.parse(blocos[0].textContent)['@graph'];
    const pagina = grafo.find((g) => g['@type'] === 'WebPage');
    expect(pagina.url).toBe(url);
    expect(pagina.about['@id']).toBe(`${SITE}/#aplicacao`);
    const migalhas = grafo.find((g) => g['@type'] === 'BreadcrumbList').itemListElement;
    expect(migalhas.map((m) => m.item)).toEqual([`${SITE}/`, url]);
    expect(migalhas[1].name).toBe(doc.querySelector('.pi-migalhas [aria-current="page"]').textContent);
    const faq = grafo.find((g) => g['@type'] === 'FAQPage');
    const naPagina = [...doc.querySelectorAll('details')].map((d) => ({
      pergunta: d.querySelector('summary').textContent.trim(),
      resposta: d.querySelector('p').textContent.replace(/\s+/g, ' ').trim(),
    }));
    expect(naPagina.length).toBeGreaterThanOrEqual(2);
    expect(faq.mainEntity.map((q) => ({ pergunta: q.name, resposta: q.acceptedAnswer.text }))).toEqual(naPagina);
  });

  it.each(paginas)('$nome: os contactos são os do rodapé da aplicação (ContactosRodape.vue)', ({ doc }) => {
    const vue = readFileSync(join(raiz, 'src/components/ContactosRodape.vue'), 'utf8');
    const telefone = vue.match(/TELEFONE = '([^']+)'/)[1];
    const email = vue.match(/EMAIL = '([^']+)'/)[1];
    const contactos = doc.querySelector('.pi-contactos');
    expect(contactos.querySelector('a[href^="tel:"]').getAttribute('href')).toBe(`tel:${telefone.replace(/\D/g, '')}`);
    expect(contactos.textContent).toContain(`WhatsApp: ${telefone}`);
    expect(contactos.querySelector('a[href^="mailto:"]').getAttribute('href')).toBe(`mailto:${email}`);
  });

  it.each(paginas)('$nome: entrar na aplicação e voltar à página inicial', ({ doc }) => {
    expect(doc.querySelector('.pi-topo a[href="/#/entrar"]').textContent).toBe('Entrar');
    expect(doc.querySelector('.pi-topo a.pi-marca').getAttribute('href')).toBe('/');
    // Âncoras para secções que existem nesta página
    for (const a of doc.querySelectorAll('a[href^="#"]')) expect(doc.getElementById(a.getAttribute('href').slice(1))).not.toBeNull();
  });

  it.each(paginas)('$nome: o botão principal pede a demonstração por WhatsApp, com a mensagem escrita', ({ doc }) => {
    const endereco = new URL(doc.querySelector('.pi-heroi .pi-accoes a.pi-botao-amarelo').getAttribute('href'));
    expect(endereco.origin + endereco.pathname).toBe('https://wa.me/244923833743');
    expect(endereco.searchParams.get('text')).toContain('PJschool');
  });

  it.each(paginas)('$nome: liga a todas as outras funcionalidades', ({ doc, nome }) => {
    const ligacoes = new Set([...doc.querySelectorAll('a[href^="/funcionalidades/"]')].map((a) => a.getAttribute('href')));
    for (const outro of nomes.filter((n) => n !== nome)) expect(ligacoes).toContain(`/funcionalidades/${outro}/`);
  });

  it.each(paginas)('$nome: só HTML e CSS (sem a aplicação nem scripts de fora)', ({ doc }) => {
    expect(doc.querySelectorAll('script[src]')).toHaveLength(0);
    expect(doc.querySelector('link[rel="stylesheet"]').getAttribute('href')).toBe('/src/publico/publico.css');
    expect(doc.querySelector('#app')).toBeNull();
  });
});

describe('Página «Quem somos»', () => {
  const doc = ler('quem-somos/index.html');
  const url = `${SITE}/quem-somos/`;

  it('título, descrição e endereço próprios, no tamanho que o Google mostra', () => {
    const titulo = doc.querySelector('title').textContent;
    const descricao = meta(doc, 'meta[name="description"]');
    expect(titulo).toContain('PJschool');
    expect(titulo.length).toBeLessThanOrEqual(60);
    expect(descricao.length).toBeLessThanOrEqual(160);
    expect(meta(doc, 'meta[property="og:title"]')).toBe(titulo);
    expect(meta(doc, 'meta[property="og:description"]')).toBe(descricao);
    expect(doc.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(url);
    expect(meta(doc, 'meta[property="og:url"]')).toBe(url);
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
  });

  it('dados estruturados válidos e só HTML e CSS', () => {
    const grafo = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
    expect(grafo.find((g) => g['@type'] === 'AboutPage').url).toBe(url);
    expect(grafo.find((g) => g['@type'] === 'BreadcrumbList').itemListElement.map((m) => m.item)).toEqual([`${SITE}/`, url]);
    expect(doc.querySelectorAll('script[src]')).toHaveLength(0);
  });

  it('não vai para o ar com partes por preencher', () => {
    expect(readFileSync(join(raiz, 'quem-somos/index.html'), 'utf8')).not.toContain('POR FAZER');
  });

  it.each(paginas)('$nome liga a «Quem somos»', ({ doc: outra }) => {
    expect(outra.querySelector('.pi-rodape a[href="/quem-somos/"]')).not.toBeNull();
  });
});

describe('Ligações, sitemap, build e servidor', () => {
  it('a página inicial liga a cada página de funcionalidade', () => {
    const inicio = ler('index.html');
    const ligacoes = [...inicio.querySelectorAll('#pagina-inicial a.pi-saber-mais')].map((a) => a.getAttribute('href'));
    expect([...new Set(ligacoes)].sort()).toEqual(nomes.map((n) => `/funcionalidades/${n}/`).sort());
  });

  it('o sitemap tem a página inicial, «Quem somos» e todas as páginas de funcionalidade, e nada mais', () => {
    const sitemap = readFileSync(join(raiz, 'public/sitemap.xml'), 'utf8');
    const enderecos = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
    expect(enderecos).toEqual([`${SITE}/`, `${SITE}/quem-somos/`, ...paginas.map((p) => p.url)].sort());
  });

  it('o Caddy serve o index.html de cada pasta e não guarda as páginas em cache', () => {
    const caddy = readFileSync(join(raiz, 'Caddyfile'), 'utf8');
    expect(caddy).toMatch(/try_files \{path\} \{path\}index\.html \/index\.html/);
    expect(caddy).toMatch(/@semCache path [^\n]*\/funcionalidades\/\*/);
    expect(caddy).toMatch(/redir @funcionalidadeSemBarra \{path\}\/ 308/);
    expect(caddy).toMatch(/@semCache path [^\n]*\/quem-somos\/\*/);
    expect(caddy).toContain('redir /quem-somos /quem-somos/ 308');
  });

  it('o Caddy passa as páginas de www para o endereço do canonical, sem mexer na API nem no service worker', () => {
    const caddy = readFileSync(join(raiz, 'Caddyfile'), 'utf8');
    const regra = caddy.match(/@paginaEmWww \{([\s\S]*?)\n\t\}/)[1];
    expect(regra).toContain('host www.pjschool.tech');
    expect(regra).toContain('header Accept *text/html*');
    expect(regra).toContain('not path /api/* /sw.js');
    expect(caddy).toContain(`redir @paginaEmWww ${SITE}{uri} 308`);
  });
});

// O service worker respondia a qualquer navegação com o index.html: as páginas públicas mostravam a página inicial
describe('Service worker: cada navegação recebe a sua página', () => {
  const modelo = readFileSync(join(raiz, 'sw-modelo.js'), 'utf8');
  const fonte = modelo.match(/function paginaDaNavegacao[\s\S]*?\n}\n/)[0];
  const FICHEIROS = ['./', 'index.html', 'funcionalidades/faltas/index.html', 'assets/main.js'];
  const pagina = new Function('FICHEIROS', 'BASE', `${fonte}; return paginaDaNavegacao;`)(FICHEIROS, new URL('https://pjschool.tech/'));

  it('página pública com e sem a barra final', () => {
    expect(pagina('/funcionalidades/faltas/')).toBe('funcionalidades/faltas/index.html');
    expect(pagina('/funcionalidades/faltas')).toBe('funcionalidades/faltas/index.html');
    expect(pagina('/funcionalidades/faltas/index.html')).toBe('funcionalidades/faltas/index.html');
  });

  it('o resto continua a ser a aplicação (index.html)', () => {
    for (const c of ['/', '/funcionalidades/nada/', '/qualquer', '/assets/main.js']) expect(pagina(c)).toBe('./');
  });
});
