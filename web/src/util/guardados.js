// Resumo do que está guardado neste aparelho para usar sem internet (página «Disponível sem internet»): as respostas
// da API guardadas no IndexedDB, agrupadas por turma e por tipo, com a data de cada uma.

const TURMA = /^\/turmas\/([^/?]+)(\/.*)?$/;

/** O caminho sem a query e a query como objecto. */
function partir(url) {
  const [caminho, q = ''] = String(url).split('?');
  return { caminho, query: Object.fromEntries(new URLSearchParams(q)) };
}

/** Os nomes das turmas que se conhecem pelo que está guardado (a turma, a lista de turmas, a área do professor). */
function nomesDasTurmas(respostas) {
  const nomes = new Map();
  for (const r of respostas) {
    const { caminho } = partir(r.url);
    const d = r.dados;
    if (caminho === '/turmas' && Array.isArray(d)) for (const t of d) if (t?.id && t.designacao) nomes.set(t.id, t.designacao);
    if (caminho === '/professores/eu') for (const t of d?.turmas ?? []) if (t?.id && t.designacao) nomes.set(t.id, t.designacao);
    const m = TURMA.exec(caminho);
    if (m && !m[2] && d?.designacao) nomes.set(m[1], d.designacao);
  }
  return nomes;
}

/**
 * @param {Array<{ url: string, dados: any, em: number }>} respostas
 * @returns {{ turmas: Array<{ id: string, nome: string, partes: string[], em: number }>,
 *            grupos: Array<{ titulo: string, detalhe: string, em: number }>, maisAntigo: number|null, total: number }}
 */
export function resumirGuardados(respostas) {
  const nomes = nomesDasTurmas(respostas);
  const turmas = new Map();
  const grupos = new Map();
  const juntar = (mapa, chave, base, em) => {
    const g = mapa.get(chave) ?? { ...base, em, n: 0 };
    g.em = Math.min(g.em, em);
    g.n += 1;
    mapa.set(chave, g);
    return g;
  };
  const alunos = new Set();

  for (const r of respostas) {
    const { caminho, query } = partir(r.url);
    const m = TURMA.exec(caminho);
    if (m) {
      const t = juntar(turmas, m[1], { id: m[1], nome: nomes.get(m[1]) ?? 'Turma', partesSet: new Set(), notas: new Set() }, r.em);
      const resto = m[2] ?? '';
      if (!resto) t.partesSet.add('Alunos');
      else if (resto === '/faltas') t.partesSet.add('Faltas');
      else if (resto === '/atribuicoes') t.partesSet.add('Disciplinas');
      else if (/\/notas$/.test(resto)) t.notas.add(`${query.trimestre ?? '?'}`);
      else t.partesSet.add('Outros');
      continue;
    }
    if (caminho === '/alunos') {
      for (const a of r.dados?.dados ?? []) if (a?.id) alunos.add(a.id);
      juntar(grupos, 'alunos', { titulo: 'Alunos da escola (pesquisa)' }, r.em);
    } else if (/^\/alunos\/[^/]+$/.test(caminho)) juntar(grupos, 'fichas', { titulo: 'Fichas de alunos' }, r.em);
    else if (/^\/alunos\/[^/]+\/financas$/.test(caminho)) juntar(grupos, 'financas', { titulo: 'Propinas e pagamentos de alunos' }, r.em);
    else if (caminho.startsWith('/portal')) juntar(grupos, 'portal', { titulo: 'Portal (notas, faltas, propinas, avisos)' }, r.em);
    else if (caminho === '/turmas') juntar(grupos, 'lista-turmas', { titulo: 'Lista de turmas' }, r.em);
    else juntar(grupos, 'outras', { titulo: 'Outras páginas' }, r.em);
  }

  const listaTurmas = [...turmas.values()].map((t) => {
    const partes = ['Alunos', 'Disciplinas', 'Faltas'].filter((p) => t.partesSet.has(p));
    if (t.notas.size) partes.push(`Notas do ${[...t.notas].sort().map((n) => `${n}.º`).join(' e ')} trimestre`);
    return { id: t.id, nome: t.nome, partes, em: t.em };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  const listaGrupos = [...grupos.entries()].map(([chave, g]) => ({
    titulo: g.titulo,
    detalhe: chave === 'alunos' ? `${alunos.size} ${alunos.size === 1 ? 'aluno' : 'alunos'}` : `${g.n} ${g.n === 1 ? 'página' : 'páginas'}`,
    em: g.em,
  }));
  const datas = respostas.map((r) => r.em).filter(Number.isFinite);
  return { turmas: listaTurmas, grupos: listaGrupos, maisAntigo: datas.length ? Math.min(...datas) : null, total: respostas.length };
}
