// Código QR como imagem (data:image/svg+xml). Mostrado num <img>, o SVG nunca executa scripts
// nem entra no HTML da página: o projecto deixa de inserir HTML gerado (etapa 07 da revisão).
export async function imagemQr(texto, opcoes = {}) {
  const { default: QRCode } = await import('qrcode');
  const svg = await QRCode.toString(texto, { type: 'svg', margin: 0, ...opcoes });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
