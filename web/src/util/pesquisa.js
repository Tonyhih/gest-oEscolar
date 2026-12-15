// Ajudas da pesquisa rápida de alunos.

/** Tira os acentos e põe em minúsculas, letra a letra (o texto mantém o comprimento). */
export function semAcentos(texto) {
  return [...String(texto ?? '')].map((c) => c.normalize('NFD')[0].toLowerCase()).join('');
}

/**
 * Parte o texto para realçar o termo pesquisado, sem ligar a acentos nem maiúsculas:
 *   partesRealce('João Manuel', 'joao') → [{ texto: 'João', realce: true }, { texto: ' Manuel', realce: false }]
 */
export function partesRealce(texto, termo) {
  const original = [...String(texto ?? '')];
  const procura = semAcentos(String(termo ?? '').trim());
  if (!procura) return [{ texto: original.join(''), realce: false }];
  const base = semAcentos(original.join(''));
  const partes = [];
  let i = 0;
  for (let j = base.indexOf(procura); j !== -1; j = base.indexOf(procura, i)) {
    if (j > i) partes.push({ texto: original.slice(i, j).join(''), realce: false });
    partes.push({ texto: original.slice(j, j + procura.length).join(''), realce: true });
    i = j + procura.length;
  }
  if (i < original.length) partes.push({ texto: original.slice(i).join(''), realce: false });
  return partes;
}
