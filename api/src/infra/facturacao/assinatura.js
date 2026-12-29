import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

// Como o PJschool e a PJ Facturação se reconhecem: cada pedido vai assinado (Ed25519) por quem o faz. O mesmo nos dois
// sentidos: os nossos pedidos com a nossa chave, os avisos dela com a dela.

/** Quanto a hora de um aviso pode diferir da nossa. */
const FOLGA_MS = 5 * 60 * 1000;

/** O texto que se assina: prende o pedido ao caminho, a uma só ligação, à hora e ao conteúdo. */
const texto = ({ metodo, caminho, quem, instante, corpo = '' }) => Buffer.from(
  [metodo, caminho, quem, instante, createHash('sha256').update(corpo).digest('hex')].join('\n'));

const daEd25519 = (chave) => { if (chave.asymmetricKeyType !== 'ed25519') throw new TypeError('A chave não é Ed25519.'); return chave; };
/** @param {string} base64 PKCS8 */
export const lerPrivada = (base64) => daEd25519(createPrivateKey({ key: Buffer.from(base64, 'base64'), format: 'der', type: 'pkcs8' }));
/** @param {string} base64 SPKI */
export const lerPublica = (base64) => daEd25519(createPublicKey({ key: Buffer.from(base64, 'base64'), format: 'der', type: 'spki' }));

/**
 * @param {import('node:crypto').KeyObject} privada
 * @param {{ metodo: string, caminho: string, quem: string, instante: string, corpo?: string }} pedido caminho: com os filtros; quem: a ligação ou, ao ligar, o programa
 */
export const assinar = (privada, pedido) => sign(null, texto(pedido), privada).toString('base64url');

/**
 * @param {import('node:crypto').KeyObject} publica
 * @param {string} assinatura
 * @param {{ metodo: string, caminho: string, quem: string, instante: string, corpo?: Buffer|string }} pedido
 * @param {number} [agora]
 */
export function confere(publica, assinatura, pedido, agora = Date.now()) {
  if (!/^[A-Za-z0-9_-]{86}$/.test(assinatura)) return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(pedido.instante) || !(Math.abs(Date.parse(pedido.instante) - agora) <= FOLGA_MS)) return false;
  return verify(null, texto(pedido), publica, Buffer.from(assinatura, 'base64url'));
}
