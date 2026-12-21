/**
 * Início da escola (Fase 3, domínio): o trimestre em curso, as turmas com o que lhes falta e as pendências.
 * Só números e designações de turmas: nenhum nome de aluno. Responsabilidade única: os cálculos, sobre os dados
 * já lidos; quem lê é o repositório.
 */
export const Inicio = {
  /** A resposta quando a escola ainda não tem ano lectivo activo. */
  semAno(financas) {
    return { anoLectivo: null, trimestre: null, totais: { alunos: 0, turmas: 0, professores: 0 }, turmas: [], pendencias: null, financas };
  },

  /** O trimestre em curso pela data; fora das datas, o último aberto; senão, o último que já começou. */
  trimestreEmCurso(trimestres, dia) {
    return trimestres.find((t) => t.inicio <= dia && dia <= t.fim)
      ?? trimestres.filter((t) => t.aberto).at(-1)
      ?? trimestres.filter((t) => t.inicio <= dia).at(-1)
      ?? null;
  },

  /** numerica: notas por trimestre; descritiva: Iniciação; estagio: só estágio e TFC (13.ª). */
  tipoAvaliacao(avaliacao) { return avaliacao.apenasEstagio ? 'estagio' : avaliacao.avaliacaoQualitativa ? 'descritiva' : 'numerica'; },

  /** As turmas (já só as activas) com o director, as disciplinas por atribuir e os trimestres publicados. */
  turmas(turmas, porAtribuir, publicados) {
    return turmas.map((t) => ({
      id: t.id, designacao: t.designacao, turno: t.turno, sala: t.sala,
      totalAlunos: t.totalAlunos, capacidade: t.capacidade, directorTurma: t.directorTurmaNome ?? null,
      disciplinasPorAtribuir: porAtribuir.get(t.id) ?? 0, publicados: publicados.get(t.id) ?? [],
      avaliacao: Inicio.tipoAvaliacao(t.avaliacao),
    }));
  },

  /**
   * As pendências da escola. `pedidos` traz os pedidos de acesso ao portal e os de documentos à secretaria,
   * já contados só para quem os trata.
   */
  pendencias(lista, trimestre, pedidos) {
    const numericas = lista.filter((t) => t.avaliacao === 'numerica');
    return {
      turmasSemDirector: lista.filter((t) => !t.directorTurma).length,
      disciplinasPorAtribuir: lista.reduce((s, t) => s + t.disciplinasPorAtribuir, 0),
      turmasCheias: lista.filter((t) => t.totalAlunos >= t.capacidade).length,
      // Turmas com notas numéricas que ainda não publicaram o trimestre em curso
      porPublicar: trimestre ? numericas.filter((t) => !t.publicados.includes(trimestre.numero)).length : 0,
      pedidosAcesso: pedidos.acesso,
      pedidosDocumentos: pedidos.documentos,
    };
  },

  totais(lista, professores) {
    return { alunos: lista.reduce((s, t) => s + t.totalAlunos, 0), turmas: lista.length, professores };
  },

  /** O resumo das propinas do mês, com os valores como números. */
  resumoFinancas(r, mes) {
    return { mes, recebidoMes: Number(r.recebidoMes), pagamentosMes: r.pagamentosMes, emAtraso: Number(r.emAtraso), alunosEmDivida: r.alunosEmDivida };
  },
};
