/**
 * Lê um CSV simples (vírgulas, aspas duplas, primeira linha com os nomes das colunas) para uma lista de
 * objectos. Chega para os ficheiros do catálogo; não justifica uma dependência nova.
 */
export function lerCsv(texto) {
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i += 1; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i += 1;
      linha.push(campo); campo = '';
      if (linha.some((x) => x !== '')) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); if (linha.some((x) => x !== '')) linhas.push(linha); }
  const [cabecalho, ...resto] = linhas;
  const nomes = cabecalho.map((n) => n.replace(/^\uFEFF/, '').trim());
  return resto.map((l, n) => {
    if (l.length !== nomes.length) throw new Error(`Linha ${n + 2}: ${l.length} colunas em vez de ${nomes.length}.`);
    return Object.fromEntries(nomes.map((k, i) => [k, l[i].trim()]));
  });
}
