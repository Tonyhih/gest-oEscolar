/**
 * Regras de transição de classe (RF29, RN13–RN17). Decide só com as notas finais por disciplina, que já
 * são inteiros (as médias são calculadas em numeric pela vista v_resultados_disciplina).
 */
export class RegraTransicao {
  #c;

  /** @param {{ notaMinimaAprovacao: number, minimoNegativa: number, maxNegativas: number, classeDeExame: boolean }} classe */
  constructor({ notaMinimaAprovacao, minimoNegativa, maxNegativas, classeDeExame }) {
    this.#c = Object.freeze({ notaMinimaAprovacao, minimoNegativa, maxNegativas, classeDeExame: Boolean(classeDeExame) });
    Object.freeze(this);
  }

  static daTurma(turma) {
    return new RegraTransicao({
      notaMinimaAprovacao: turma.nota_minima_aprovacao, minimoNegativa: turma.minimo_negativa,
      maxNegativas: turma.max_negativas, classeDeExame: turma.classe_de_exame,
    });
  }

  get notaMinimaAprovacao() { return this.#c.notaMinimaAprovacao; }

  /** Quantas notas (ignorando as vazias) estão abaixo do mínimo de aprovação. */
  contarNegativas(notas) {
    return notas.filter((v) => v !== null && v !== undefined && v < this.#c.notaMinimaAprovacao).length;
  }

  /**
   * @param {{ notaFinal: number|null, chave: boolean }[]} resultados  um por disciplina do plano
   * @returns {{ situacao: 'transita'|'nao_transita'|'pendente', negativas: number, motivos: string[] }}
   */
  decidir(resultados) {
    const c = this.#c;
    if (resultados.length === 0 || resultados.some((r) => r.notaFinal === null || r.notaFinal === undefined)) {
      return { situacao: 'pendente', negativas: 0, motivos: ['Há disciplinas sem nota final.'] };
    }

    const negativas = resultados.filter((r) => r.notaFinal < c.notaMinimaAprovacao);
    const motivos = [];

    if (c.classeDeExame) {
      // RN17: nas classes de exame todas as disciplinas têm de ter positiva
      if (negativas.length > 0) motivos.push('Classe de exame: todas as disciplinas têm de ter positiva.');
    } else {
      if (negativas.length > c.maxNegativas) motivos.push(`Mais de ${c.maxNegativas} negativas.`);
      if (negativas.some((r) => r.notaFinal <= c.minimoNegativa)) motivos.push(`Negativa igual ou inferior a ${c.minimoNegativa}.`);
      if (negativas.some((r) => r.chave)) motivos.push('Negativa numa disciplina-chave.');
    }

    return { situacao: motivos.length ? 'nao_transita' : 'transita', negativas: negativas.length, motivos };
  }

  /**
   * Iniciação (RN21): não há notas nem retenção, por isso a criança transita quando tem a avaliação descritiva
   * dos três trimestres; até lá a situação fica pendente.
   * @param {Record<1|2|3, string|null>} avaliacoes  o texto de cada trimestre
   * @returns {{ situacao: 'transita'|'pendente', negativas: 0, motivos: string[] }}
   */
  static decidirDescritiva(avaliacoes) {
    const emFalta = [1, 2, 3].filter((t) => !avaliacoes[t]?.trim());
    return {
      situacao: emFalta.length ? 'pendente' : 'transita', negativas: 0,
      motivos: emFalta.map((t) => `Falta a avaliação do ${t}.º trimestre.`),
    };
  }
}

/**
 * Atalho para quem decide uma só vez: new RegraTransicao(classe).decidir(resultados).
 * @param {{ notaMinimaAprovacao: number, minimoNegativa: number, maxNegativas: number, classeDeExame: boolean }} classe
 * @param {{ notaFinal: number|null, chave: boolean }[]} resultados  um por disciplina do plano
 */
export function decidirTransicao(classe, resultados) {
  return new RegraTransicao(classe).decidir(resultados);
}
