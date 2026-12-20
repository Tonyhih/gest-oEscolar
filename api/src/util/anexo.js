import { regra } from '../middleware/erros.js';
import { ASSINATURAS } from './imagem.js';

// Documentos digitalizados enviados pela app como «data:...;base64,...»: PDF ou fotografia (JPEG, PNG, WebP).
// Usado no pedido de redefinição da palavra-passe do director, assinado e carimbado.

const TIPOS = { 'application/pdf': (b) => b.toString('latin1', 0, 5) === '%PDF-', ...ASSINATURAS };

/**
 * Lê um anexo «data:<tipo>;base64,...»: só PDF, JPEG, PNG ou WebP (confirmado pelos primeiros bytes, não só
 * pelo tipo declarado) e até `maximo` bytes. Devolve { tipo, bytes }.
 */
export function lerAnexoDataUrl(dataUrl, maximo, mensagens) {
  const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl ?? '');
  if (!m) throw regra(mensagens.tipo);
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length === 0 || bytes.length > maximo) throw regra(mensagens.grande);
  if (!TIPOS[m[1]](bytes)) throw regra(mensagens.invalido);
  return { tipo: m[1], bytes };
}
