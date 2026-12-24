const SITUACOES = { transita: 'Transita', nao_transita: 'Não transita', pendente: 'Pendente', concluido: 'Concluído' };

const cabecalho = (turma, disciplinas) => ({
  turma: { id: turma.id, designacao: turma.designacao_curta, escalaMaxima: turma.escala_maxima,
           notaMinimaAprovacao: turma.nota_minima_aprovacao, classeDeExame: turma.classe_de_exame },
  disciplinas: disciplinas.map((d) => ({ id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave })),
});

/** Injecção de fórmulas (OWASP CSV Injection) e separadores: um texto que comece por = + - @ seria uma fórmula no Excel. */
function celula(v) {
  if (v === null || v === undefined) return '';
  let t = String(v);
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t)) t = `'${t}`; // os números (notas) ficam como estão
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

const ficheiroCsv = (linhas) => `\uFEFF${linhas.map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`;

/** Vistas das pautas: JSON da API e CSV (o PDF está em src/pdf). */
export const ApresentadorPauta = {
  /** @param {{ turma: object, disciplinas: object[], trimestre: number|null, publicada?: boolean, linhas: object[] }} pauta */
  json({ turma, disciplinas, trimestre, publicada, linhas }) {
    return { ...cabecalho(turma, disciplinas), trimestre, ...(publicada === undefined ? {} : { publicada }), linhas };
  },

  /** RF34: pauta final em CSV, separador ';' para abrir no Excel em português, com BOM para o UTF-8. */
  csv(pauta) {
    const p = this.json(pauta);
    if (p.linhas[0]?.avaliacoes) return ficheiroCsv([
      ['N.º processo', 'Nome', '1.º trimestre', '2.º trimestre', '3.º trimestre', 'Situação'],
      ...p.linhas.map((l) => [l.aluno.numeroProcesso, l.aluno.nome, ...[1, 2, 3].map((t) => l.avaliacoes[t]), SITUACOES[l.situacao] ?? '']),
    ]);
    const siglas = Object.keys(p.linhas[0]?.notas ?? Object.fromEntries(p.disciplinas.map((d) => [d.sigla, 0])));
    return ficheiroCsv([
      ['N.º processo', 'Nome', ...siglas, 'Negativas', 'Situação'],
      ...p.linhas.map((l) => [l.aluno.numeroProcesso, l.aluno.nome, ...siglas.map((s) => l.notas[s]), l.negativas, SITUACOES[l.situacao] ?? '']),
    ]);
  },
};
