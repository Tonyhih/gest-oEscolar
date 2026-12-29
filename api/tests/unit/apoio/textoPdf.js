import { inflateSync } from 'node:zlib';

/**
 * O texto de um PDF do pdfkit (fontes padrão, WinAnsi), para os testes dos documentos: descomprime os streams e
 * junta as cadeias hexadecimais de cada TJ. Chega para procurar frases; não é um leitor de PDF. No texto justificado
 * os espaços não são caracteres, por isso as comparações fazem-se sem espaços (semEspacos).
 */
export const textoPdf = (buffer) => linhasPdf(buffer).join(' ').replace(/\s+/g, ' ');

/** O mesmo, linha a linha: cada linha escrita à esquerda, à direita ou ao centro é uma entrada. */
export function linhasPdf(buffer) {
  const bruto = buffer.toString('latin1');
  const partes = [];
  // O pdfkit separa só com \n: um \r antes dele já é o último byte dos dados, e sem ele não se descomprime
  for (const m of bruto.matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
    let conteudo;
    try { conteudo = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { continue; }
    for (const tj of conteudo.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      const hex = [...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join('');
      partes.push(Buffer.from(hex, 'hex').toString('latin1'));
    }
  }
  return partes;
}

/** O texto sem espaços, para procurar frases em texto justificado. */
export const semEspacos = (t) => t.replace(/\s+/g, '');
