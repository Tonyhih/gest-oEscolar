import { regra } from '../middleware/erros.js';

// Imagens pequenas enviadas pela app como «data:image/...;base64,...» (já reduzidas no navegador):
// fotografias do quadro de honra especial e o logótipo da escola.

export const ASSINATURAS = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG',
  'image/webp': (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
};

/**
 * Lê uma imagem «data:image/...;base64,...»: só JPEG, PNG ou WebP (confirmado pelos primeiros bytes, não só
 * pelo tipo declarado) e até `maximo` bytes. `mensagens` dá o texto de cada erro (tipo, grande, invalida).
 * Devolve { tipo, base64 }.
 */
export function lerImagemDataUrl(dataUrl, maximo, mensagens) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl ?? '');
  if (!m) throw regra(mensagens.tipo);
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length === 0 || bytes.length > maximo) throw regra(mensagens.grande);
  if (!ASSINATURAS[m[1]](bytes)) throw regra(mensagens.invalida);
  return { tipo: m[1], base64: bytes.toString('base64') };
}

/** Linha da base de dados (tipo e imagem em base64) → { imagem: «data:...» }. */
export const dataUrl = (tipo, b64) => `data:${tipo};base64,${b64.replace(/\s/g, '')}`;
