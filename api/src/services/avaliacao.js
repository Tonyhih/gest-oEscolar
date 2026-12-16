/**
 * Regras de transição (RF29, RN13–RN17). Funções puras, sem acesso à base de dados.
 * As médias (MT, MFD, CF) são calculadas em numeric pela vista v_resultados_disciplina;
 * aqui só se decide com base nas notas finais, que já são inteiros.
 */

/**
 * @param {{ notaMinimaAprovacao: number, minimoNegativa: number, maxNegativas: number, classeDeExame: boolean }} classe
 * @param {{ notaFinal: number|null, chave: boolean }[]} resultados  um por disciplina do plano
 * @returns {{ situacao: 'transita'|'nao_transita'|'pendente', negativas: number, motivos: string[] }}
 */
export function decidirTransicao(classe, resultados) {
  if (resultados.length === 0 || resultados.some((r) => r.notaFinal === null || r.notaFinal === undefined)) {
    return { situacao: 'pendente', negativas: 0, motivos: ['Há disciplinas sem nota final.'] };
  }

  const negativas = resultados.filter((r) => r.notaFinal < classe.notaMinimaAprovacao);
  const motivos = [];

  if (classe.classeDeExame) {
    // RN17: nas classes de exame todas as disciplinas têm de ter positiva
    if (negativas.length > 0) motivos.push('Classe de exame: todas as disciplinas têm de ter positiva.');
  } else {
    if (negativas.length > classe.maxNegativas) {
      motivos.push(`Mais de ${classe.maxNegativas} negativas.`);
    }
    if (negativas.some((r) => r.notaFinal <= classe.minimoNegativa)) {
      motivos.push(`Negativa igual ou inferior a ${classe.minimoNegativa}.`);
    }
    if (negativas.some((r) => r.chave)) {
      motivos.push('Negativa numa disciplina-chave.');
    }
  }

  return { situacao: motivos.length ? 'nao_transita' : 'transita', negativas: negativas.length, motivos };
}

const umaCasaAcima = (x) => Math.ceil(x * 10 - 1e-9) / 10;

/**
 * «Quanto preciso?» (portal do aluno): a nota mínima no que falta para a nota final da disciplina ficar
 * positiva, com as mesmas contas da vista v_resultados_disciplina:
 *   · classe normal: MF = arred((MT1 + MT2 + MT3) / 3) → média mínima nas MT dos trimestres que faltam;
 *   · classe de exame: CF = arred(0,4 × CAP + 0,6 × PF), CAP = (MT1 + MT2 + MT3) / 3 → com o 3.º trimestre
 *     publicado, a nota mínima no exame; antes, a nota mínima se tiver a mesma nota nos trimestres que faltam
 *     e no exame.
 * Devolve null quando não há nada a calcular (sem trimestres publicados, ano fechado ou notas em falta).
 * @param {{ mts: (number|null)[], classeDeExame: boolean, notaMinima: number, escalaMaxima: number, exame?: number|null }} d
 * @returns {{ precisa: number, quando: 'trimestres'|'exame'|'trimestres_e_exame', faltam: number,
 *             estado: 'garantida'|'folga'|'esforco'|'impossivel' } | null}
 */
export function notaNecessaria({ mts, classeDeExame, notaMinima, escalaMaxima, exame = null }) {
  const publicadas = [];
  for (const mt of mts) {
    if (mt === null || mt === undefined) break;
    publicadas.push(Number(mt));
  }
  if (!publicadas.length || mts.slice(publicadas.length).some((x) => x !== null && x !== undefined)) return null;
  const faltam = 3 - publicadas.length;
  const soma = publicadas.reduce((s, x) => s + x, 0);
  const alvo = notaMinima - 0.5; // arredondado à unidade, ≥ mínimo − 0,5 já é positiva
  let precisa;
  let quando;
  if (!classeDeExame) {
    if (faltam === 0) return null;
    precisa = (3 * alvo - soma) / faltam;
    quando = 'trimestres';
  } else {
    if (exame !== null && exame !== undefined) return null;
    if (faltam === 0) {
      precisa = (alvo - 0.4 * (soma / 3)) / 0.6;
      quando = 'exame';
    } else {
      precisa = (alvo - (0.4 * soma) / 3) / ((0.4 * faltam) / 3 + 0.6);
      quando = 'trimestres_e_exame';
    }
  }
  const estado = precisa <= 0 ? 'garantida'
    : precisa > escalaMaxima ? 'impossivel'
      : precisa >= notaMinima ? 'esforco' : 'folga';
  return { precisa: Math.max(0, umaCasaAcima(precisa)), quando, faltam, estado };
}
