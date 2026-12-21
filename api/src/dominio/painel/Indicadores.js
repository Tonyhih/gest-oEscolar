import { regra } from '../partilhado/erros.js';
import { RegraTransicao } from '../avaliacao/RegraTransicao.js';

/**
 * Painel do director, RF38 (Fase 3, domínio): indicadores do ano lectivo, só números agregados, sem nomes de
 * alunos. A transição usa as mesmas regras da pauta final (RegraTransicao). Responsabilidade única: os cálculos,
 * sobre os dados já lidos; quem lê é o repositório.
 */
export const Indicadores = {
  exigirAno(ano) {
    if (!ano) throw regra('Não há ano lectivo activo.');
    return ano;
  },

  /**
   * Transição por classe. `linhas` tem uma linha por aluno e disciplina do plano; `finais` as notas finais
   * (lidas à parte: numa só consulta, com a RLS ligada, o PostgreSQL escolhia um plano que demorava minutos).
   * A Iniciação (avaliação descritiva) não tem transição por notas; as turmas só de estágio transitam com o curso
   * concluído. A percentagem conta só os alunos já decididos; os pendentes aparecem à parte.
   */
  aprovacaoPorClasse(linhas, finais) {
    const notaFinal = new Map(finais.map((f) => [`${f.matricula_id}|${f.disciplina_id}`, f.nota_final]));
    const porAluno = new Map();
    for (const r of linhas) {
      if (!porAluno.has(r.matricula)) porAluno.set(r.matricula, { r, resultados: [] });
      if (!r.avaliacao_qualitativa && !r.apenas_estagio) {
        porAluno.get(r.matricula).resultados.push({ notaFinal: notaFinal.get(`${r.matricula}|${r.disciplina_id}`) ?? null, chave: r.chave });
      }
    }
    const porClasse = new Map();
    for (const { r, resultados } of porAluno.values()) {
      if (r.avaliacao_qualitativa) continue;
      const situacao = r.apenas_estagio
        ? (r.curso_concluido ? 'transita' : 'pendente')
        : new RegraTransicao({
          notaMinimaAprovacao: r.nota_minima_aprovacao, minimoNegativa: r.minimo_negativa,
          maxNegativas: r.max_negativas, classeDeExame: r.classe_de_exame,
        }).decidir(resultados).situacao;
      if (!porClasse.has(r.classe)) porClasse.set(r.classe, { classe: r.classe, ordem: r.ordem, total: 0, transitam: 0, naoTransitam: 0, pendentes: 0 });
      const c = porClasse.get(r.classe);
      c.total += 1;
      if (situacao === 'transita') c.transitam += 1;
      else if (situacao === 'nao_transita') c.naoTransitam += 1;
      else c.pendentes += 1;
    }
    return [...porClasse.values()].sort((a, b) => a.ordem - b.ordem).map(({ ordem, ...c }) => ({
      ...c,
      percentagem: c.total - c.pendentes > 0 ? Math.round((1000 * c.transitam) / (c.total - c.pendentes)) / 10 : null,
    }));
  },
};
