/**
 * O voto do conselho de notas nas avaliações contínuas (AV). O voto leva a nota final à positiva, mas não se soma à
 * média nem às provas: acrescenta-se o mesmo valor a todas as AV lançadas nos três trimestres (sem passar a escala),
 * o menor que chega para a nota final, com as contas de sempre, ficar na nota mínima.
 *
 * É a conta inversa da vista v_resultados_disciplina (como NotaNecessaria). A nota oficial continua a ser a da vista:
 * quem grava o voto confirma-a na base de dados e, se faltar um arredondamento, pede o passo seguinte (`folga`).
 *
 *   MT = (MAC + provas) / 3 (só o MAC no 3.º trimestre das classes de exame do geral); MFD = (MT1 + MT2 + MT3) / 3;
 *   CF = 0,4 × MFD + 0,6 × PF. A nota arredonda-se à unidade: chega a mínima − 0,5.
 */
export class AjusteVoto {
  /** O acréscimo vai de décima em décima. */
  static PASSOS_POR_VALOR = 10;

  /**
   * @typedef {{ ac: (number|null)[], mac: number, npp: number|null, npt: number|null, soMac: boolean }} Trimestre
   * @param {{ trimestres: Trimestre[], pesos: number[], escala: number, minima: number, classeDeExame: boolean, exame?: number|null }} d
   *   os três trimestres por ordem
   * @param {number} [folga]  passos a mais depois do primeiro que chega
   * @returns {{ acrescimo: number, ac: (number|null)[][], mac: number[] } | null}  null se nem com as AV no máximo chega
   */
  static calcular({ trimestres, pesos, escala, minima, classeDeExame, exame = null }, folga = 0) {
    const alvo = minima - 0.5;
    const passos = Math.round(escala * AjusteVoto.PASSOS_POR_VALOR);
    let porSaltar = folga;
    for (let k = 1; k <= passos; k += 1) {
      const acrescimo = k / AjusteVoto.PASSOS_POR_VALOR;
      const ajustados = trimestres.map((t) => AjusteVoto.#ajustar(t, acrescimo, pesos, escala));
      const nota = AjusteVoto.#nota(trimestres, ajustados.map((a) => a.mac), classeDeExame, exame);
      if (nota >= alvo - 1e-9) {
        if (porSaltar > 0) { porSaltar -= 1; continue; }
        return { acrescimo, ac: ajustados.map((a) => a.ac), mac: ajustados.map((a) => a.mac) };
      }
    }
    return null;
  }

  static #ajustar(t, acrescimo, pesos, escala) {
    const somar = (v) => Math.min(escala, Math.round((v + acrescimo) * 100) / 100);
    // Uma AV com peso 0 não conta para o MAC: fica como está
    const ac = t.ac.map((v, i) => (v === null || !pesos[i] ? v : somar(v)));
    // Nota antiga, só com o MAC lançado (sem AV): o acréscimo entra no próprio MAC
    if (ac.every((v) => v === null)) return { ac, mac: somar(t.mac) };
    let soma = 0;
    let peso = 0;
    ac.forEach((v, i) => { if (v !== null) { soma += v * pesos[i]; peso += pesos[i]; } });
    return { ac, mac: peso ? soma / peso : t.mac };
  }

  static #nota(trimestres, macs, classeDeExame, exame) {
    const mfd = trimestres.reduce((s, t, i) => s + (t.soMac ? macs[i] : (macs[i] + t.npp + t.npt) / 3), 0) / 3;
    return classeDeExame ? 0.4 * mfd + 0.6 * exame : mfd;
  }
}
