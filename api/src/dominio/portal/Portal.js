import { regra } from '../partilhado/erros.js';

/**
 * Regras do portal do encarregado e do aluno (Fase 3, saíram de services/portal.js): só se mostra o que a
 * escola já publicou; o trimestre em curso, os avisos de faltas perto do limite e o boletim. Sem SQL nem HTTP.
 */
export class Portal {
  /** O trimestre em que estamos (pelas datas); antes do início, o 1.º; depois do fim, o último que começou. */
  static trimestreEmCurso(trimestres) {
    return trimestres.find((x) => x.comecou && x.por_acabar)?.numero ?? trimestres.filter((x) => x.comecou).at(-1)?.numero ?? 1;
  }

  /**
   * A situação no fim do ano que o aluno e o encarregado vêem. «Não transita» espera pelo fim do conselho de notas,
   * que ainda pode votar valores: até lá é «pendente», sem o motivo, e as notas são as do professor, sem os votos
   * (aplicacao/portal/partilhado.js). Os votos só somam, por isso «transita» não muda e não espera. Numa turma que nunca fez o conselho, vale quando a escola passa a outro ano lectivo.
   * @param {{ situacao: string, negativas: number, motivos: string[] } | null} situacao
   * @param {{ conselhoFechado: boolean, anoActivo: boolean }} turma
   */
  static situacaoVisivel(situacao, { conselhoFechado, anoActivo }) {
    if (situacao?.situacao !== 'nao_transita' || conselhoFechado || !anoActivo) return situacao;
    return { situacao: 'pendente', negativas: 0, motivos: ['O resultado sai depois do conselho de notas.'], aguarda: 'conselho' };
  }

  /** Faltas injustificadas perto do limite da escola no trimestre em curso (a 2 ou menos; a 1 se o limite for baixo). */
  static alertasFaltas(faltas, trimestre, limite) {
    return faltas
      .filter((f) => f.trimestre === trimestre && limite - f.injustificadas <= (limite >= 5 ? 2 : 1))
      .map((f) => ({ sigla: f.sigla, nome: f.nome, injustificadas: f.injustificadas, limite, faltam: Math.max(0, limite - f.injustificadas) }));
  }

  /** O trimestre do boletim: o pedido (se publicado) ou o último publicado. */
  static trimestreDoBoletim(pedido, publicados) {
    if (!publicados.length) throw regra('Ainda não há notas publicadas para o boletim.');
    const n = pedido ?? Math.max(...publicados);
    if (!publicados.includes(n)) throw regra(`O ${n}.º trimestre ainda não foi publicado.`);
    return n;
  }

  /** Nome do ficheiro do boletim, sem acentos nem espaços. */
  static nomeDoBoletim(trimestre, nomeAluno) {
    const nome = nomeAluno.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    return `boletim-${trimestre}-trimestre-${nome}.pdf`;
  }

  /** Nomes das duas provas do trimestre: CP1 e CP2 no técnico-profissional, NPP e NPT no geral. */
  static nomesProvas(ramo) { return ramo === 'tecnico_profissional' ? ['CP1', 'CP2'] : ['NPP', 'NPT']; }
}
