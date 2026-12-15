// Cor fixa de cada disciplina (pela sigla), para a reconhecer de relance nos cartões e no mapa geral.
const CORES = 6;

/** Classe CSS da cor da disciplina: disc-cor-0 … disc-cor-5. */
export function corDisciplina(sigla = '') {
  let h = 0;
  for (const c of sigla) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `disc-cor-${h % CORES}`;
}

/** Iniciais de um nome, sem o texto entre parênteses: "Lurdes Cambuta (fictícia)" → "LC". */
export function iniciais(nome = '') {
  const partes = nome.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes.at(-1)[0] : '')).toUpperCase();
}

/** Primeiro nome, para cumprimentar. */
export const primeiroNome = (nome = '') => nome.replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] ?? '';
/** Só o primeiro e o último nome ("Beatriz da Conceição Chilombo" → "Beatriz Chilombo"). */
export function primeiroEUltimoNome(nome = '') {
  const partes = nome.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  return partes.length <= 2 ? partes.join(' ') : `${partes[0]} ${partes.at(-1)}`;
}
