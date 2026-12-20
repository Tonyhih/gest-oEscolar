// Filtros da lista de turmas que os avisos do início abrem já ligados («?filtro=sem-dt», «?filtro=cheias»).

export const FILTROS_TURMAS = {
  'sem-dt': 'as turmas sem director de turma',
  cheias: 'as turmas que chegaram à lotação máxima',
};

/**
 * @param {{ directorTurmaId?: string | null, totalAlunos: number, capacidade: number }[]} turmas
 * @param {string} filtro
 */
export function filtrarTurmas(turmas, filtro) {
  const lista = turmas ?? [];
  if (filtro === 'sem-dt') return lista.filter((t) => !t.directorTurmaId);
  if (filtro === 'cheias') return lista.filter((t) => t.totalAlunos >= t.capacidade);
  return lista;
}
