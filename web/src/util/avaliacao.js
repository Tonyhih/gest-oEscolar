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

const semNota = (v) => v === null || v === undefined || Number.isNaN(v);

/** Média do ano (MFD, MF ou CAP) = (MT1 + MT2 + MT3) / 3, ou null se faltar algum trimestre. */
export function mediaAnual(mts) {
  return mts?.length === 3 && !mts.some(semNota) ? (mts[0] + mts[1] + mts[2]) / 3 : null;
}

/**
 * Classificação final (CF), arredondada à unidade: a média do ano ou, nas classes de exame, CAP × 0,4 + PF × 0,6.
 * @param {number|null} media  a média do ano (ver mediaAnual)
 * @param {{ classeDeExame?: boolean, pf?: number|null }} [exame]
 */
export function classificacaoFinal(media, { classeDeExame = false, pf = null } = {}) {
  if (semNota(media) || (classeDeExame && semNota(pf))) return null;
  return arredondar(classeDeExame ? media * 0.4 + pf * 0.6 : media);
}
