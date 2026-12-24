// O festejo de quem transitou: balões e fitas brilhantes que rebentam por cima da página, durante uns segundos.
// Desenhado num <canvas> que não apanha toques (a página continua a funcionar por baixo) e que se retira no fim.
// Sem imagens nem bibliotecas: funciona sem internet. A física (criarFesta, avancarFesta) não toca no ecrã, para os testes.

export const DURACAO = 6.5; // segundos
const APAGAR = 1; // o último segundo é a desaparecer

// Cada cor em cinco tons, do escuro ao brilho: a fita, ao torcer, passa por eles e parece metálica
export const CORES = {
  ouro: ['#a86a00', '#e09a00', '#fbbc05', '#ffdc6b', '#fffbe0'],
  azul: ['#0d47a1', '#1976d2', '#42a5f5', '#90caf9', '#f0f8ff'],
  coral: ['#a8280a', '#dd4319', '#ff6e40', '#ffa58a', '#fff0eb'],
  verde: ['#1b5e20', '#2e8b37', '#4cba56', '#9be3a2', '#effcf0'],
  rosa: ['#980f4b', '#d32769', '#f4568f', '#fba3c3', '#fff0f6'],
  lilas: ['#4a1a8c', '#7437c4', '#9f67ec', '#cdaaf8', '#f7f0ff'],
};
const NOMES = Object.keys(CORES);

/**
 * Prepara a festa para um ecrã. Num telemóvel há menos peças do que num computador.
 * @param {{ largura: number, altura: number, origem?: { x: number, y: number }, sorte?: () => number }} ecra
 */
export function criarFesta({ largura, altura, origem = { x: largura / 2, y: altura / 3 }, sorte = Math.random }) {
  const entre = (a, b) => a + sorte() * (b - a);
  const cor = () => NOMES[Math.floor(sorte() * NOMES.length) % NOMES.length];
  const escala = Math.min(1.25, Math.max(0.85, largura / 420));
  const muito = largura >= 768;
  const peca = (i, total, forca) => {
    // Em leque à volta da origem, com mais força para cima
    const angulo = -Math.PI / 2 + ((i + sorte()) / total - 0.5) * Math.PI * 1.7;
    const v = entre(0.35, 1) * forca * escala;
    return { x: origem.x, y: origem.y, vx: Math.cos(angulo) * v, vy: Math.sin(angulo) * v, cor: cor(), idade: 0 };
  };
  const lista = (n, forca, extra) => Array.from({ length: n }, (_, i) => ({ ...peca(i, n, forca), ...extra(i) }));

  return {
    largura, altura, tempo: 0,
    baloes: lista(muito ? 28 : 18, 640, () => ({
      raio: entre(19, 31) * escala, subida: entre(80, 165) * escala, fase: entre(0, 6.28), atraso: entre(0, 0.25),
    })),
    fitas: lista(muito ? 26 : 15, 1050, () => ({
      comprimento: Math.round(entre(16, 26)), grossura: entre(3.2, 5.2) * escala, passo: entre(5, 7) * escala, onda: entre(7, 13) * escala,
      fase: entre(0, 6.28), torce: entre(4, 8), inclina: entre(-0.7, 0.7), atraso: entre(0, 0.2),
    })),
    papeis: lista(muito ? 130 : 75, 1150, (i) => ({
      lado: entre(5, 9) * escala, redondo: i % 4 === 0, angulo: entre(0, 6.28), roda: entre(-6, 6), fase: entre(0, 6.28), vira: entre(5, 11),
      atraso: entre(0, 0.3),
    })),
  };
}

function mover(p, dt, { travao, gravidade, limite }) {
  const t = Math.exp(-travao * dt);
  p.vx *= t;
  p.vy = Math.min(p.vy * t + gravidade * dt, limite);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/** Avança a festa `dt` segundos. Devolve false quando acaba. */
export function avancarFesta(f, dt) {
  f.tempo += dt;
  const vivo = (p) => { p.idade += dt; return p.idade > p.atraso; };
  for (const b of f.baloes) {
    if (!vivo(b)) continue;
    // Primeiro a explosão, depois sobem devagar, a baloiçar
    const t = Math.exp(-2.6 * dt);
    b.vx *= t;
    b.vy = b.vy * t - b.subida * (1 - t);
    b.x += (b.vx + Math.sin(b.fase + b.idade * 1.7) * 16) * dt;
    b.y += b.vy * dt;
  }
  for (const p of f.fitas) if (vivo(p)) mover(p, dt, { travao: 2.1, gravidade: 330, limite: 150 });
  for (const p of f.papeis) {
    if (!vivo(p)) continue;
    mover(p, dt, { travao: 2.3, gravidade: 360, limite: 170 });
    p.x += Math.sin(p.fase + p.idade * 3) * 22 * dt;
  }
  return f.tempo < DURACAO;
}

const tom = (cor, brilho) => CORES[cor][Math.min(4, Math.max(0, Math.round(brilho * 4)))];

function desenharBalao(c, b) {
  const [, escuro, base, claro, brilho] = CORES[b.cor];
  // Cresce ao sair da explosão, como se enchesse
  const r = b.raio * Math.min(1, 0.25 + (b.idade - b.atraso) * 2.2);
  c.save();
  c.translate(b.x, b.y);
  c.rotate(Math.sin(b.fase + b.idade * 1.7) * 0.12);
  c.beginPath();
  c.moveTo(0, r * 1.36);
  c.bezierCurveTo(r * 0.35, r * 1.9, -r * 0.35, r * 2.3, Math.sin(b.idade * 2.4) * r * 0.3, r * 3);
  c.strokeStyle = 'rgba(120, 144, 170, 0.75)';
  c.lineWidth = 1.2;
  c.stroke();
  const g = c.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.3);
  g.addColorStop(0, claro);
  g.addColorStop(0.45, base);
  g.addColorStop(1, escuro);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, r * 1.2);
  c.bezierCurveTo(-r * 0.55, r * 1.05, -r, r * 0.45, -r, -r * 0.12);
  c.bezierCurveTo(-r, -r * 0.72, -r * 0.55, -r * 1.12, 0, -r * 1.12);
  c.bezierCurveTo(r * 0.55, -r * 1.12, r, -r * 0.72, r, -r * 0.12);
  c.bezierCurveTo(r, r * 0.45, r * 0.55, r * 1.05, 0, r * 1.2);
  c.fill();
  c.beginPath();
  c.moveTo(0, r * 1.14);
  c.lineTo(-r * 0.15, r * 1.38);
  c.lineTo(r * 0.15, r * 1.38);
  c.closePath();
  c.fill();
  c.globalAlpha *= 0.75;
  c.fillStyle = brilho;
  c.beginPath();
  c.ellipse(-r * 0.42, -r * 0.5, r * 0.13, r * 0.28, 0.55, 0, 6.29);
  c.fill();
  c.restore();
}

function desenharFita(c, p) {
  const t = p.idade;
  // Uma tira em caracol: em cada ponto, a largura e o tom mudam com a torção
  const ponto = (i) => {
    const f = p.fase + t * 3.2 + i * 0.5;
    const y = (i - p.comprimento / 2) * p.passo;
    return { x: Math.sin(f) * p.onda + y * p.inclina, y: y + Math.cos(f) * p.onda * 0.45, vira: Math.cos(p.fase + t * p.torce + i * 0.42) };
  };
  let a = ponto(0);
  for (let i = 1; i <= p.comprimento; i += 1) {
    const b = ponto(i);
    const la = Math.max(0.7, Math.abs(a.vira) * p.grossura);
    const lb = Math.max(0.7, Math.abs(b.vira) * p.grossura);
    c.fillStyle = tom(p.cor, (a.vira + 1) / 2);
    c.beginPath();
    c.moveTo(p.x + a.x - la, p.y + a.y);
    c.lineTo(p.x + a.x + la, p.y + a.y);
    c.lineTo(p.x + b.x + lb, p.y + b.y + 0.6);
    c.lineTo(p.x + b.x - lb, p.y + b.y + 0.6);
    c.closePath();
    c.fill();
    a = b;
  }
}

function desenharPapel(c, p) {
  const vira = Math.cos(p.fase + p.idade * p.vira);
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.angulo + p.idade * p.roda);
  c.scale(1, Math.max(0.12, Math.abs(vira)));
  c.fillStyle = tom(p.cor, (vira + 1) / 2);
  c.beginPath();
  if (p.redondo) c.arc(0, 0, p.lado * 0.6, 0, 6.29);
  else c.rect(-p.lado / 2, -p.lado * 0.8, p.lado, p.lado * 1.6);
  c.fill();
  c.restore();
}

/** Desenha um instante da festa (as peças ainda por sair não aparecem). */
export function desenharFesta(c, f) {
  c.clearRect(0, 0, f.largura, f.altura);
  c.globalAlpha = Math.max(0, Math.min(1, (DURACAO - f.tempo) / APAGAR));
  const fora = (p) => p.idade <= p.atraso || p.y > f.altura + 160 || p.y < -160;
  for (const p of f.papeis) if (!fora(p)) desenharPapel(c, p);
  for (const p of f.fitas) if (!fora(p)) desenharFita(c, p);
  for (const b of f.baloes) if (!fora(b)) desenharBalao(c, b);
}

/** Quem pediu menos movimento no telemóvel ou no computador. */
export const menosMovimento = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Lança a festa por cima da página, a partir do meio de `elemento`. Devolve a função que a pára e retira.
 * Com «reduzir movimento», ou num browser sem canvas, não faz nada.
 * @param {Element|null} elemento
 */
export function lancarFesta(elemento) {
  if (menosMovimento()) return () => {};
  const tela = document.createElement('canvas');
  const c = tela.getContext?.('2d');
  if (!c) return () => {};
  const largura = window.innerWidth;
  const altura = window.innerHeight;
  const densidade = Math.min(2, window.devicePixelRatio || 1);
  tela.width = Math.round(largura * densidade);
  tela.height = Math.round(altura * densidade);
  tela.className = 'nao-imprimir';
  tela.setAttribute('aria-hidden', 'true');
  tela.setAttribute('data-festejo', '');
  // Por cima da barra do telemóvel (1030), por baixo do menu aberto (1050) e das janelas
  tela.style.cssText = `position:fixed;left:0;top:0;width:${largura}px;height:${altura}px;z-index:1040;pointer-events:none`;
  c.scale(densidade, densidade);
  document.body.appendChild(tela);

  const r = elemento?.getBoundingClientRect();
  const origem = r?.width ? { x: r.left + r.width / 2, y: Math.min(altura * 0.8, Math.max(60, r.top + r.height / 2)) } : undefined;
  const festa = criarFesta({ largura, altura, origem });
  let pedido = 0;
  let antes = null;
  const parar = () => { cancelAnimationFrame(pedido); tela.remove(); };
  const quadro = (agora) => {
    // Depois de o separador ficar escondido, não salta: no máximo 1/20 s por quadro
    const dt = antes === null ? 0 : Math.min(0.05, (agora - antes) / 1000);
    antes = agora;
    if (!avancarFesta(festa, dt)) { parar(); return; }
    desenharFesta(c, festa);
    pedido = requestAnimationFrame(quadro);
  };
  pedido = requestAnimationFrame(quadro);
  return parar;
}
