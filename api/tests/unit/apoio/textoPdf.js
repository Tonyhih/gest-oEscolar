import { inflateSync } from 'node:zlib';

// WinAnsi (as fontes padrão do pdfkit): os caracteres de 0x80 a 0x9F que os documentos usam
const WIN_ANSI = { 0x80: '€', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x85: '…' };
const deWinAnsi = (buffer) => [...buffer].map((b) => WIN_ANSI[b] ?? String.fromCharCode(b)).join('');

/**
 * O texto de um PDF do pdfkit (fontes padrão, WinAnsi), para os testes dos documentos: descomprime os streams e
 * junta as cadeias hexadecimais de cada TJ. Chega para procurar frases; não é um leitor de PDF. No texto justificado
 * os espaços não são caracteres, por isso as comparações fazem-se sem espaços (semEspacos).
 */
export function textoPdf(buffer) {
  const bruto = buffer.toString('latin1');
  const partes = [];
  for (const m of bruto.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let conteudo;
    try { conteudo = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { continue; }
    for (const tj of conteudo.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      const hex = [...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join('');
      partes.push(deWinAnsi(Buffer.from(hex, 'hex')));
    }
  }
  return partes.join(' ').replace(/\s+/g, ' ');
}

/** O texto sem espaços, para procurar frases em texto justificado. */
export const semEspacos = (t) => t.replace(/\s+/g, '');
