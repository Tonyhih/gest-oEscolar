// Ajudas da pesquisa rápida de alunos.

/** Tira os acentos e põe em minúsculas, letra a letra (o texto mantém o comprimento). */
export function semAcentos(texto) {
  return [...String(texto ?? '')].map((c) => c.normalize('NFD')[0].toLowerCase()).join('');
}

/**
 * Parte o texto para realçar as palavras pesquisadas, sem ligar a acentos nem maiúsculas:
 *   partesRealce('João Manuel', 'joao') → [{ texto: 'João', realce: true }, { texto: ' Manuel', realce: false }]
 */
export function partesRealce(texto, termo) {
  const original = [...String(texto ?? '')];
  const palavras = semAcentos(String(termo ?? '')).split(/\s+/).filter(Boolean);
  if (!palavras.length) return [{ texto: original.join(''), realce: false }];
  const base = semAcentos(original.join(''));
  const marcado = original.map(() => false);
  for (const p of palavras) {
    for (let j = base.indexOf(p); j !== -1; j = base.indexOf(p, j + p.length)) marcado.fill(true, j, j + p.length);
  }
  const partes = [];
  original.forEach((c, i) => {
    const ultima = partes.at(-1);
    if (ultima && ultima.realce === marcado[i]) ultima.texto += c;
    else partes.push({ texto: c, realce: marcado[i] });
  });
  return partes;
}
