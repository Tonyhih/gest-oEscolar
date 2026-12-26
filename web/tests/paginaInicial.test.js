import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rotaDaAplicacao, esperarPelaAplicacao } from '@/paginaInicial.js';
import { apanharInstalacao, estadoInstalacao, aoMudarInstalacao, pedidoUsado } from '@/util/instalacao.js';

// Página inicial pública (https://pjschool.tech/ sem sessão): texto para o Google e para quem procura o PJschool
const raiz = join(__dirname, '..');
const html = readFileSync(join(raiz, 'index.html'), 'utf8');
const pagina = new DOMParser().parseFromString(html, 'text/html');
const meta = (sel) => pagina.querySelector(sel)?.getAttribute('content');

describe('Página inicial: o que o Google e o WhatsApp mostram', () => {
  it('título e descrição com «PJschool», «gestão escolar» e «Angola», no tamanho que o Google mostra', () => {
    const titulo = pagina.querySelector('title').textContent;
    const descricao = meta('meta[name="description"]');
    for (const t of [titulo, descricao]) {
      expect(t).toContain('PJschool');
      expect(t.toLowerCase()).toContain('gestão escolar');
      expect(t).toContain('Angola');
    }
    expect(titulo.length).toBeLessThanOrEqual(60);
    expect(descricao.length).toBeGreaterThanOrEqual(70);
    expect(descricao.length).toBeLessThanOrEqual(160);
    expect(pagina.querySelectorAll('title')).toHaveLength(1);
  });

  it('endereço canónico e pré-visualização (Open Graph) com a imagem de 1200 × 630', () => {
    expect(pagina.querySelector('link[rel="canonical"]').getAttribute('href')).toBe('https://pjschool.tech/');
    expect(meta('meta[property="og:url"]')).toBe('https://pjschool.tech/');
    expect(meta('meta[property="og:title"]')).toContain('PJschool');
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image');
    const imagem = meta('meta[property="og:image"]');
    expect(imagem).toBe('https://pjschool.tech/partilha.png?v=2');
    const png = readFileSync(join(raiz, 'public', new URL(imagem).pathname));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(300 * 1024); // o WhatsApp não mostra imagens grandes
  });

  it('dados estruturados válidos: organização, aplicação e perguntas iguais às da página', () => {
    const blocos = [...pagina.querySelectorAll('script[type="application/ld+json"]')];
    expect(blocos).toHaveLength(1);
    const dados = JSON.parse(blocos[0].textContent);
    const tipos = dados['@graph'].map((g) => g['@type']);
    expect(tipos).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'WebApplication', 'FAQPage']));
    const faq = dados['@graph'].find((g) => g['@type'] === 'FAQPage');
    const naPagina = [...pagina.querySelectorAll('#pagina-inicial details')].map((d) => ({
      pergunta: d.querySelector('summary').textContent.trim(),
      resposta: d.querySelector('p').textContent.replace(/\s+/g, ' ').trim(),
    }));
    expect(faq.mainEntity.map((q) => ({ pergunta: q.name, resposta: q.acceptedAnswer.text }))).toEqual(naPagina);
  });

  it('um só título principal, com o nome e o assunto', () => {
    const h1 = pagina.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(h1[0].textContent).toMatch(/PJschool.*gestão escolar.*angola/i);
  });

  it('os contactos são os do rodapé da aplicação (ContactosRodape.vue)', () => {
    const vue = readFileSync(join(raiz, 'src/components/ContactosRodape.vue'), 'utf8');
    const telefone = vue.match(/TELEFONE = '([^']+)'/)[1];
    const email = vue.match(/EMAIL = '([^']+)'/)[1];
    const contactos = pagina.querySelector('#pagina-inicial .pi-contactos');
    expect(contactos.querySelector('a[href^="tel:"]').getAttribute('href')).toBe(`tel:${telefone.replace(/\D/g, '')}`);
    expect(contactos.textContent).toContain(`WhatsApp: ${telefone}`);
    expect(contactos.querySelector('a[href^="mailto:"]').getAttribute('href')).toBe(`mailto:${email}`);
    const dados = JSON.stringify(JSON.parse(pagina.querySelector('script[type="application/ld+json"]').textContent));
    expect(dados).toContain(email);
    expect(dados).toContain(`+244 ${telefone}`);
  });

  it('a entrada na aplicação está à vista, no topo e no início da página', () => {
    const entrar = [...pagina.querySelectorAll('#pagina-inicial a[href="#/entrar"]')];
    expect(entrar.length).toBeGreaterThanOrEqual(2);
    expect(pagina.querySelector('.pi-topo a[href="#/entrar"]').textContent).toBe('Entrar');
    expect(pagina.querySelector('.pi-heroi a[href="#/entrar?perfil=encarregado"]')).not.toBeNull();
  });

  it('a promoção é o botão principal e a demonstração o segundo: WhatsApp do contacto, com a mensagem escrita', () => {
    const vue = readFileSync(join(raiz, 'src/components/ContactosRodape.vue'), 'utf8');
    const telefone = vue.match(/TELEFONE = '([^']+)'/)[1].replace(/\D/g, '');
    const principal = pagina.querySelector('.pi-heroi .pi-accoes a.pi-botao-amarelo');
    const endereco = new URL(principal.getAttribute('href'));
    expect(endereco.origin + endereco.pathname).toBe(`https://wa.me/244${telefone}`);
    expect(endereco.searchParams.get('text')).toContain('promoção do PJschool');
    const segundo = new URL(pagina.querySelector('.pi-heroi .pi-accoes a.pi-botao-contorno').getAttribute('href'));
    expect(segundo.origin + segundo.pathname).toBe(`https://wa.me/244${telefone}`);
    expect(segundo.searchParams.get('text')).toContain('demonstração do PJschool');
    expect(pagina.querySelectorAll('#pagina-inicial a.pi-botao-amarelo[href^="https://wa.me/"]').length).toBeGreaterThanOrEqual(3);
  });

  it('as âncoras da página apontam para secções que existem, e há ligação para «Quem somos»', () => {
    for (const a of pagina.querySelectorAll('#pagina-inicial a[href^="#"]')) {
      const alvo = a.getAttribute('href').slice(1);
      if (!alvo.startsWith('/')) expect(pagina.getElementById(alvo)).not.toBeNull();
    }
    expect(pagina.querySelector('.pi-rodape a[href="/quem-somos/"]')).not.toBeNull();
  });

  it('o sitemap e o robots.txt apontam para a página inicial', () => {
    expect(readFileSync(join(raiz, 'public/sitemap.xml'), 'utf8')).toContain('<loc>https://pjschool.tech/</loc>');
    expect(readFileSync(join(raiz, 'public/robots.txt'), 'utf8')).toContain('Sitemap: https://pjschool.tech/sitemap.xml');
  });
});

// O script em linha do index.html escolhe, antes de a página aparecer, entre a página pública e a aplicação
describe('Página pública ou aplicação (script do index.html)', () => {
  const codigo = [...pagina.querySelectorAll('head script:not([type])')]
    .map((s) => s.textContent).find((c) => c.includes('gestao-escolar.token'));

  function correr({ hash = '', token = null, instalada = false, semArmazenamento = false, semMatchMedia = false } = {}) {
    const classes = new Set();
    const documento = { documentElement: { classList: { add: (c) => classes.add(c) } } };
    const armazem = { getItem: (k) => { if (semArmazenamento) throw new Error('bloqueado'); return k === 'gestao-escolar.token' && token ? JSON.stringify({ token, em: 1 }) : null; } };
    const janela = { matchMedia: (q) => { if (semMatchMedia) throw new Error('sem matchMedia'); return { matches: instalada && q.includes('standalone') }; } };
    new Function('location', 'localStorage', 'window', 'navigator', 'document', codigo)({ hash }, armazem, janela, {}, documento);
    return classes.has('app');
  }

  it('usa a mesma chave da sessão que a aplicação', () => {
    const auth = readFileSync(join(raiz, 'src/stores/autenticacao.js'), 'utf8');
    expect(auth).toMatch(/const CHAVE = 'gestao-escolar\.token'/);
  });

  it('sem sessão e sem rota: página pública (também em «#/» e nas âncoras da página)', () => {
    for (const hash of ['', '#', '#/', '#pi-perguntas']) expect(correr({ hash })).toBe(false);
    expect(correr({ semArmazenamento: true })).toBe(false);
  });

  it('com uma rota da aplicação, uma sessão guardada ou a app instalada: aplicação', () => {
    expect(correr({ hash: '#/entrar' })).toBe(true);
    expect(correr({ hash: '#/activar?codigo=ABC' })).toBe(true);
    expect(correr({ token: 'x.y.z' })).toBe(true);
    expect(correr({ instalada: true })).toBe(true);
  });

  it('se algo falhar, abre a aplicação (nunca deixa quem trabalha sem a app)', () => {
    expect(correr({ semMatchMedia: true })).toBe(true);
  });

  it('esconde uma ou a outra com a classe «app»', () => {
    const estilo = [...pagina.querySelectorAll('head style')].map((s) => s.textContent).join('\n');
    expect(estilo).toContain('html:not(.app) #app { display: none; }');
    expect(estilo).toContain('html.app #pagina-inicial { display: none; }');
  });
});

describe('A aplicação só carrega quando é precisa (paginaInicial.js)', () => {
  function janelaFalsa(hash = '') {
    const alvo = new EventTarget();
    const documentElement = document.createElement('html');
    return {
      location: { hash },
      document: { documentElement },
      addEventListener: alvo.addEventListener.bind(alvo),
      removeEventListener: alvo.removeEventListener.bind(alvo),
      mudar(h) { this.location.hash = h; alvo.dispatchEvent(new Event('hashchange')); },
    };
  }

  it('reconhece as rotas da aplicação', () => {
    expect(rotaDaAplicacao('#/entrar')).toBe(true);
    expect(rotaDaAplicacao('#/portal')).toBe(true);
    for (const h of ['', '#', '#/', '#pi-contacto', null, undefined]) expect(rotaDaAplicacao(h)).toBe(false);
  });

  it('com a classe «app» (sessão), arranca logo', () => {
    const j = janelaFalsa();
    j.document.documentElement.classList.add('app');
    const iniciar = vi.fn();
    esperarPelaAplicacao(iniciar, j);
    expect(iniciar).toHaveBeenCalledTimes(1);
  });

  it('na página pública espera pelo «Entrar» (#/entrar) e arranca uma só vez', () => {
    const j = janelaFalsa();
    const iniciar = vi.fn();
    esperarPelaAplicacao(iniciar, j);
    expect(iniciar).not.toHaveBeenCalled();
    j.mudar('#pi-perguntas');
    expect(iniciar).not.toHaveBeenCalled();
    j.mudar('#/entrar');
    expect(iniciar).toHaveBeenCalledTimes(1);
    expect(j.document.documentElement.classList.contains('app')).toBe(true);
    j.mudar('#/pedir-acesso');
    expect(iniciar).toHaveBeenCalledTimes(1);
  });

  it('com uma rota no endereço, arranca logo mesmo sem a classe', () => {
    const j = janelaFalsa('#/privacidade');
    const iniciar = vi.fn();
    esperarPelaAplicacao(iniciar, j);
    expect(iniciar).toHaveBeenCalledTimes(1);
  });

  it('o main.js carrega a aplicação com import dinâmico (Vue e Bootstrap fora da página pública)', () => {
    const main = readFileSync(join(raiz, 'src/main.js'), 'utf8');
    expect(main).toMatch(/import\('\.\/arranque\.js'\)/);
    expect(main).not.toMatch(/from 'vue'|bootstrap|App\.vue/);
  });
});

describe('«Instalar como aplicação» apanhado na página pública', () => {
  beforeEach(() => pedidoUsado(false));

  it('guarda o pedido do navegador e avisa quem está à escuta', () => {
    const alvo = new EventTarget();
    const janela = { addEventListener: alvo.addEventListener.bind(alvo), matchMedia: () => ({ matches: false }), navigator: {} };
    const ouvinte = vi.fn();
    const largar = aoMudarInstalacao(ouvinte);
    apanharInstalacao(janela);
    const evento = new Event('beforeinstallprompt', { cancelable: true });
    alvo.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(estadoInstalacao().pedido).toBe(evento);
    expect(ouvinte).toHaveBeenLastCalledWith({ pedido: evento, instalada: false });
    pedidoUsado(true);
    expect(estadoInstalacao()).toEqual({ pedido: null, instalada: true });
    largar();
  });
});
