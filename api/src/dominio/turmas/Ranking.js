/**
 * Ranking da turma num trimestre (Fase 3, saiu de services/turmas.js): a média das MT de cada aluno,
 * arredondada ao cêntimo; empates ficam na mesma posição (1, 1, 3...). Sem SQL nem HTTP.
 */
export class Ranking {
  /** O trimestre a mostrar: o pedido, ou o último com notas, ou o 1.º. */
  static trimestre(pedido, comNotas) { return pedido ?? comNotas.at(-1) ?? 1; }

  /** @param {{ id, nome, numero_processo, media, disciplinas }[]} linhas  já da maior para a menor média */
  static posicoes(linhas) {
    let posicao = 0;
    let anterior = null;
    return linhas.map((r, i) => {
      const media = Math.round(Number(r.media) * 100) / 100;
      if (media !== anterior) { posicao = i + 1; anterior = media; }
      return { posicao, media, disciplinas: r.disciplinas, aluno: { id: r.id, nome: r.nome, numeroProcesso: r.numero_processo } };
    });
  }
}
