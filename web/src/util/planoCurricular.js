// Página Planos curriculares: as linhas que o director vê e grava, a partir da grelha do catálogo nacional
// e do plano que a escola já tem. Sem pedidos nem Vue, para testar sozinho.

/** Os grupos da lista, pela ordem das grelhas; «sem» junta as linhas sem componente. */
export const ORDEM_COMPONENTES = ['sociocultural', 'cientifica', 'tecnica', 'geral', 'especifica', 'opcao', 'sem'];

/** Limites de tempos semanais que a página assinala (DP 167/23 no técnico; I Ciclo geral com 30). */
export function limiteSemanal(classe) {
  if (!classe) return null;
  if (classe.ramo === 'tecnico_profissional') return classe.codigo === '13' ? { min: 20, max: 28 } : { min: 28, max: 32 };
  if (classe.ciclo === 'i_ciclo') return { min: 28, max: 30 };
  return null;
}

/** Os cursos do catálogo que têm grelha para esta classe (mesmo ramo, ciclo e classe), agrupados por área. */
export function cursosDoCatalogoParaClasse(catalogo, classe) {
  if (!classe) return [];
  const servem = catalogo.filter((c) => c.ramo === classe.ramo && c.ciclo === classe.ciclo
    && c.classes.some((k) => k.classe === classe.codigo));
  const grupos = new Map();
  for (const c of servem) {
    const area = c.area || 'Outros';
    if (!grupos.has(area)) grupos.set(area, []);
    grupos.get(area).push(c);
  }
  return [...grupos].map(([area, cursos]) => ({ area, cursos }));
}

/**
 * As linhas da página. Com uma grelha do catálogo: só as disciplinas dessa grelha (as do plano já gravado
 * vêm marcadas; sem plano, vêm todas marcadas com os tempos da grelha), mais as que o plano gravado tem e a
 * grelha não. Sem grelha: as disciplinas da escola, como antes.
 * Cada linha: { chave (única), disciplina (id na escola ou null), catalogo (código ou null), nome, sigla,
 *               incluida, carga, cargaCatalogo, componente, chaveDisciplina, doCatalogo, foraDaGrelha }
 */
export function linhasDoPlano({ grelha = null, plano = null, disciplinasEscola = [] }) {
  const noPlano = new Map((plano?.disciplinas ?? []).map((d) => [d.disciplina, d]));
  const linha = (base, gravada) => ({
    ...base,
    incluida: plano ? Boolean(gravada) : Boolean(base.doCatalogo),
    carga: gravada ? gravada.cargaHorariaSemanal ?? null : base.cargaCatalogo ?? null,
    componente: gravada ? gravada.componente ?? '' : base.componenteCatalogo ?? '',
    chaveDisciplina: gravada?.chave ?? false,
  });
  if (!grelha) {
    return disciplinasEscola.map((d) => linha({ chave: `e:${d.id}`, disciplina: d.id, catalogo: null, nome: d.nome, sigla: d.sigla,
                                                doCatalogo: false, foraDaGrelha: false }, noPlano.get(d.id)));
  }
  const usadas = new Set();
  const daGrelha = grelha.disciplinas.map((d) => {
    const id = d.disciplinaDaEscola ?? null;
    if (id) usadas.add(id);
    return linha({ chave: `c:${d.codigo}`, disciplina: id, catalogo: d.codigo, nome: d.nome, sigla: d.sigla, doCatalogo: true,
                   foraDaGrelha: false, cargaCatalogo: d.cargaHorariaSemanal ?? null, componenteCatalogo: d.componente ?? '' },
                 id ? noPlano.get(id) : undefined);
  });
  const extra = (plano?.disciplinas ?? []).filter((d) => !usadas.has(d.disciplina))
    .map((d) => linha({ chave: `e:${d.disciplina}`, disciplina: d.disciplina, catalogo: null, nome: d.nome, sigla: d.sigla,
                        doCatalogo: false, foraDaGrelha: true }, d));
  return [...daGrelha, ...extra];
}

/** Junta à lista uma disciplina de fora da grelha (da escola ou do catálogo), já marcada. */
export function juntarDisciplina(linhas, { disciplina = null, catalogo = null, nome, sigla }) {
  const chave = disciplina ? `e:${disciplina}` : `c:${catalogo}`;
  if (linhas.some((l) => l.chave === chave || (disciplina && l.disciplina === disciplina))) return linhas;
  return [...linhas, { chave, disciplina, catalogo, nome, sigla, incluida: true, carga: null, cargaCatalogo: null,
                       componente: '', chaveDisciplina: false, doCatalogo: false, foraDaGrelha: true }];
}

/** Volta a pôr no plano uma linha retirada (da grelha ou da escola), pela sua chave. */
export const reporLinha = (linhas, chave) => linhas.map((l) => (l.chave === chave ? { ...l, incluida: true } : l));

/** Tira uma linha do plano: fica na lista (desmarcada) para se poder juntar de novo antes de gravar. */
export const retirarLinha = (linhas, chave) => linhas.map((l) => (l.chave === chave ? { ...l, incluida: false } : l));

/** Os nomes das disciplinas que estavam no plano gravado e saem com esta gravação (para confirmar antes). */
export function retiradasDoPlano(plano, linhas) {
  const ficam = new Set(linhas.filter((l) => l.incluida && l.disciplina).map((l) => l.disciplina));
  return (plano?.disciplinas ?? []).filter((d) => !ficam.has(d.disciplina)).map((d) => d.nome);
}

/** O que a página compara para saber se há alterações por gravar. */
export const estadoDasLinhas = (linhas) => JSON.stringify(linhas.filter((l) => l.incluida)
  .map((l) => [l.chave, Number(l.carga) || null, l.componente || '', Boolean(l.chaveDisciplina)]).sort());

/** As linhas marcadas, agrupadas por componente (só os grupos com linhas). */
export function gruposPorComponente(linhas) {
  const grupos = new Map(ORDEM_COMPONENTES.map((c) => [c, []]));
  for (const l of linhas) grupos.get(ORDEM_COMPONENTES.includes(l.componente) ? l.componente : 'sem').push(l);
  return [...grupos].filter(([, ls]) => ls.length).map(([componente, ls]) => ({ componente, linhas: ls }));
}

export const totalSemanal = (linhas) => linhas.filter((l) => l.incluida).reduce((t, l) => t + (Number(l.carga) || 0), 0);

/** Avisos da página: total fora dos limites, disciplinas sem horas, grelha incompleta ou com nota da fonte. */
export function avisosDoPlano({ linhas, classe, grelha }) {
  const avisos = [];
  const incluidas = linhas.filter((l) => l.incluida);
  const total = totalSemanal(linhas);
  const limite = limiteSemanal(classe);
  if (limite && incluidas.length && (total < limite.min || total > limite.max)) {
    avisos.push(`O total é de ${total} tempos por semana; o habitual nesta classe é entre ${limite.min} e ${limite.max}.`);
  }
  const semHoras = incluidas.filter((l) => !l.carga).length;
  if (semHoras) avisos.push(semHoras === 1 ? 'Uma disciplina está sem tempos semanais.' : `${semHoras} disciplinas estão sem tempos semanais.`);
  if (grelha && !grelha.completo) avisos.push('A grelha do catálogo está incompleta: confirme as disciplinas e os tempos com o plano oficial da escola.');
  if (grelha?.nota) avisos.push(grelha.nota);
  return avisos;
}

/** As disciplinas e as horas que mudaram em relação à grelha do catálogo (para assinalar na lista). */
export const diferenteDoCatalogo = (l) => l.doCatalogo && (!l.incluida || (l.cargaCatalogo ?? null) !== (l.carga === '' ? null : l.carga ?? null));

/** O corpo de POST /planos-curriculares/do-catalogo. */
export function corpoDoCatalogo({ classe, catalogoCurso, linhas, comComponente }) {
  return {
    classe, catalogoCurso,
    disciplinas: linhas.filter((l) => l.incluida).map((l) => ({
      ...(l.disciplina ? { disciplina: l.disciplina } : { catalogo: l.catalogo }),
      chave: l.chaveDisciplina,
      cargaHorariaSemanal: l.carga ? Number(l.carga) : undefined,
      componente: comComponente ? l.componente || null : undefined,
    })),
  };
}

/** O corpo de POST/PUT /planos-curriculares (curso da escola sem catálogo, como antes). */
export function corpoDaEscola(linhas, comComponente) {
  return linhas.filter((l) => l.incluida).map((l) => ({
    disciplina: l.disciplina, chave: l.chaveDisciplina, cargaHorariaSemanal: l.carga ? Number(l.carga) : undefined,
    componente: comComponente ? l.componente || null : undefined,
  }));
}
