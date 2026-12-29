import { inflateSync } from 'node:zlib';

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
      partes.push(Buffer.from(hex, 'hex').toString('latin1'));
    }
  }
  return partes.join(' ').replace(/\s+/g, ' ');
}

/** O texto sem espaços, para procurar frases em texto justificado. */
export const semEspacos = (t) => t.replace(/\s+/g, '');

/** O texto de cada linha impressa: junta, por ordem, os pedaços escritos à mesma altura da página. */
export function linhasPdf(buffer) {
  const linhas = [];
  for (const m of buffer.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let conteudo;
    try { conteudo = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { continue; }
    const alturas = new Map();
    for (const [, y, tj] of conteudo.matchAll(/1 0 0 1 [\d.]+ ([\d.]+) Tm\s[^[]*\[([^\]]*)\]\s*TJ/g)) {
      const hex = [...tj.matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join('');
      alturas.set(y, `${alturas.get(y) ?? ''}${Buffer.from(hex, 'hex').toString('latin1')}`);
    }
    linhas.push(...alturas.values());
  }
  return linhas;
}
