// Quadro de honra: os períodos que se podem escolher e os textos do cartão.

/** Os três trimestres e o ano lectivo (os valores são os que a API aceita em ?periodo=). */
export const PERIODOS_QUADRO = [
  { valor: '1', texto: '1.º T' },
  { valor: '2', texto: '2.º T' },
  { valor: '3', texto: '3.º T' },
  { valor: 'ano', texto: 'Ano' },
];

/** «1.º trimestre», «ano lectivo». */
export function textoPeriodo(periodo) {
  if (periodo === 'ano') return 'ano lectivo';
  return ['1', '2', '3'].includes(String(periodo)) ? `${periodo}.º trimestre` : 'trimestre';
}

/** Texto do cartão vazio; no portal, lembra que só contam as notas publicadas. */
export function textoVazioQuadro(periodo, { portal = false } = {}) {
  const base = `Ainda não há alunos com média de 15 ou mais no ${textoPeriodo(periodo)}.`;
  return portal ? `${base} Só contam as notas já publicadas pela escola.` : base;
}

/** Quem prepara e publica o quadro de honra especial no portal. */
export const PERFIS_QUADRO_ESPECIAL = ['director', 'subdirector_pedagogico', 'secretaria'];

/** Lado maior da fotografia guardada (px) e tamanho máximo em bytes (o mesmo que a API aceita). */
export const LADO_FOTOGRAFIA = 360;
export const MAX_FOTOGRAFIA = 70000;

/** Medidas da fotografia reduzida: o lado maior fica com `lado` px (nunca aumenta), mantendo a proporção. */
export function medidasReduzidas(largura, altura, lado = LADO_FOTOGRAFIA) {
  const k = Math.min(1, lado / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * k)), altura: Math.max(1, Math.round(altura * k)) };
}

/** Bytes de uma imagem em «data:...;base64,...» (sem a descodificar). */
export function bytesDataUrl(dataUrl) {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

/**
 * Reduz uma fotografia escolhida no telemóvel ou no computador para JPEG pequeno (lado maior de 360 px),
 * baixando a qualidade até caber no limite. Devolve o «data:image/jpeg;base64,...».
 */
export async function reduzirFotografia(ficheiro) {
  const imagem = await createImageBitmap(ficheiro);
  const { largura, altura } = medidasReduzidas(imagem.width, imagem.height);
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  tela.getContext('2d').drawImage(imagem, 0, 0, largura, altura);
  imagem.close?.();
  for (const qualidade of [0.85, 0.75, 0.65, 0.5, 0.4]) {
    const url = tela.toDataURL('image/jpeg', qualidade);
    if (bytesDataUrl(url) <= MAX_FOTOGRAFIA) return url;
  }
  throw new Error('Não foi possível reduzir esta fotografia. Escolha outra.');
}
