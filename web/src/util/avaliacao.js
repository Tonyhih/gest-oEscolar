// Cálculos de avaliação feitos no ecrã só como previsão: os valores oficiais vêm do servidor.

/** Pesos por omissão das 5 avaliações contínuas (%). */
export const PESOS_AC = [20, 20, 20, 20, 20];

/**
 * MAC = média ponderada das avaliações contínuas lançadas. Se faltar alguma, os pesos
 * das lançadas são reajustados (divide-se pela soma dos pesos usados).
 * @param {(number|null)[]} acs  5 notas (null = por lançar)
 * @param {number[]} pesos       5 pesos em %
 * @returns {number|null}        null se não houver nenhuma AC (ou só com peso 0)
 */
export function macPonderada(acs, pesos = PESOS_AC) {
  let soma = 0;
  let pesoUsado = 0;
  acs.forEach((a, i) => {
    if (a === null || a === undefined || Number.isNaN(a)) return;
    soma += a * pesos[i];
    pesoUsado += pesos[i];
  });
  return pesoUsado === 0 ? null : soma / pesoUsado;
}

/** MT = (MAC + NPP + NPT) / 3, ou null se faltar alguma. */
export function mtDe(mac, npp, npt) {
  const v = [mac, npp, npt];
  return v.some((x) => x === null || x === undefined || Number.isNaN(x)) ? null : (mac + npp + npt) / 3;
}

/**
 * Arredonda à unidade, com as metades para cima (9,5 → 10), como o servidor.
 * A pequena folga corrige o erro da vírgula flutuante (ex.: 9,4999999… que devia ser 9,5).
 */
export function arredondar(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return null;
  return Math.floor(Math.round(v * 1e9) / 1e9 + 0.5);
}
