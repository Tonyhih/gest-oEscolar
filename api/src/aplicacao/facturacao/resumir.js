import { createHash } from 'node:crypto';

/** O SHA-256 de um texto, em hexadecimal: o resumo dos documentos fiscais (dominio/facturacao/ConteudoFiscal.js). */
export const resumir = (texto) => createHash('sha256').update(texto, 'utf8').digest('hex');
