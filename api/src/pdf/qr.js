// Código QR desenhado em vectores no PDF: fica nítido em qualquer impressora, até na térmica dos talões.
import qrcode from 'qrcode-generator';

/** A margem branca à volta do código, em módulos: a norma pede quatro, e sem ela há telemóveis que não o lêem. */
const MARGEM = 4;

/**
 * Os quadrados pretos do código, linha a linha, na menor versão em que o texto cabe e com a correcção de erros M.
 * @param {string} texto
 * @returns {{ lado: number, barras: { linha: number, coluna: number, largura: number }[] }} lado em módulos, sem a margem
 */
export function modulosQr(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const lado = qr.getModuleCount();
  const barras = [];
  for (let linha = 0; linha < lado; linha += 1) {
    for (let coluna = 0; coluna < lado; coluna += 1) {
      if (!qr.isDark(linha, coluna)) continue;
      const inicio = coluna;
      while (coluna + 1 < lado && qr.isDark(linha, coluna + 1)) coluna += 1;
      barras.push({ linha, coluna: inicio, largura: coluna - inicio + 1 });
    }
  }
  return { lado, barras };
}

/** Desenha o código num quadrado branco de `tamanho` pontos, já com a margem. */
export function desenharQr(doc, texto, { x, y, tamanho }) {
  const { lado, barras } = modulosQr(texto);
  const m = tamanho / (lado + 2 * MARGEM);
  doc.save();
  doc.rect(x, y, tamanho, tamanho).fill('#fff');
  // Um só preenchimento para todas as barras: em separado, alguns leitores de PDF mostram riscos entre elas
  for (const b of barras) doc.rect(x + (b.coluna + MARGEM) * m, y + (b.linha + MARGEM) * m, b.largura * m, m);
  doc.fill('#000').restore();
}
