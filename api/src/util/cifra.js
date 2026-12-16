// Cifra simétrica (AES-256-GCM) para guardar as palavras-passe geridas pelo director.
// Formato: v1.<iv>.<tag>.<texto cifrado>, em base64url. A chave (32 bytes) vem do segredo da API.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export function cifrar(chave, texto) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave, iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), dados].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

/** Devolve o texto, ou null se não for possível decifrar (outra chave, valor alterado). */
export function decifrar(chave, valor) {
  try {
    const [versao, iv, tag, dados] = String(valor).split('.');
    if (versao !== 'v1') return null;
    const d = createDecipheriv('aes-256-gcm', chave, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
