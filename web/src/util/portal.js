// Contas do portal do encarregado e do aluno (sem dependências do Vue, para os testes).

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Média das MT e negativas de cada trimestre publicado (só disciplinas com nota). */
export function resumoTrimestres(disciplinas, publicados, notaMinima) {
  return publicados.map((t) => {
    const notas = disciplinas.map((d) => d.trimestres[t - 1]).filter((v) => v !== null && v !== undefined);
    const media = notas.length ? Math.round((10 * notas.reduce((a, b) => a + Number(b), 0)) / notas.length) / 10 : null;
    return { trimestre: t, media, negativas: notas.filter((v) => v < notaMinima).length, disciplinas: notas.length };
  });
}

/** Propinas por pagar: as em atraso, a próxima a vencer e as restantes (futuras). */
export function dividirPropinas(pendentes) {
  const atraso = pendentes.filter((c) => c.emAtraso);
  const futuras = pendentes.filter((c) => !c.emAtraso).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
  return { atraso, proxima: futuras[0] ?? null, futuras: futuras.slice(1) };
}

/** Faltas agrupadas por mês (as mais recentes primeiro), ex.: «Março de 2027». */
export function faltasPorMes(lista) {
  const grupos = [];
  for (const f of lista) {
    const s = String(f.data).slice(0, 10);
    const chave = s.slice(0, 7);
    let g = grupos.at(-1);
    if (!g || g.chave !== chave) {
      g = { chave, titulo: `${MESES[Number(s.slice(5, 7)) - 1]} de ${s.slice(0, 4)}`, faltas: [] };
      grupos.push(g);
    }
    g.faltas.push(f);
  }
  return grupos;
}

/**
 * Avisos para mostrar: as propinas em atraso de cada aluno juntam-se num só aviso
 * («3 propinas em atraso»), em vez de uma linha por mês. Fica por ler enquanto uma delas estiver por ler.
 */
export function agruparAvisos(avisos) {
  const res = [];
  const propinas = new Map();
  for (const a of avisos) {
    if (a.tipo !== 'propina_atraso') { res.push({ ...a, ids: [a.id] }); continue; }
    const g = propinas.get(a.alunoId);
    if (g) {
      g.ids.push(a.id);
      g.itens.push(a.titulo.replace(/^Em atraso: /, ''));
      g.lido = g.lido && a.lido;
      g.titulo = `${g.ids.length} propinas em atraso`;
      g.mensagem = `${g.itens.join(', ')}. Veja os valores e como pagar em «Propinas».`;
    } else {
      const novo = { ...a, ids: [a.id], itens: [a.titulo.replace(/^Em atraso: /, '')] };
      propinas.set(a.alunoId, novo);
      res.push(novo);
    }
  }
  return res;
}

// ---------------------------------------------------------------- Portal do aluno
const virgula = (v) => String(v).replace('.', ',');

/**
 * «Quanto preciso?»: texto de uma disciplina a partir do `alvo` calculado pela API.
 * O aluno é tratado por «tu»; o encarregado lê sobre o educando (pelo primeiro nome). Sem aluno nem nome, a frase
 * serve aos dois («Precisa de…»), como na mini pauta.
 * @param {{ precisa: number, quando: string, faltam: number, estado: string } | null} alvo
 */
export function textoAlvo(alvo, { aluno = false, nome = '' } = {}) {
  if (!alvo) return null;
  const precisa = aluno ? 'Precisas' : nome ? `${nome} precisa` : 'Precisa';
  const jaTem = aluno ? 'Já tens' : nome ? `${nome} já tem` : 'Já tem';
  const onde = alvo.quando === 'exame' ? 'na prova de exame'
    : alvo.quando === 'trimestres_e_exame' ? (alvo.faltam === 1 ? 'no 3.º trimestre e no exame' : 'nos trimestres que faltam e no exame')
      : alvo.faltam === 1 ? 'no 3.º trimestre' : `de média nos ${alvo.faltam} trimestres que faltam`;
  const ESTADOS = {
    garantida: { etiqueta: 'garantida', classe: 'text-bg-success', texto: `${jaTem} a positiva garantida.` },
    folga: { etiqueta: 'com folga', classe: 'text-bg-light border', texto: `${precisa} de pelo menos ${virgula(alvo.precisa)} ${onde}.` },
    esforco: { etiqueta: 'em perigo', classe: 'text-bg-warning', texto: `${precisa} de pelo menos ${virgula(alvo.precisa)} ${onde}.` },
    impossivel: { etiqueta: 'já não chega', classe: 'text-bg-danger',
      texto: `Mesmo com nota máxima ${onde}, não chega à positiva. ${aluno ? 'Fala com o teu director de turma.' : 'Fale com o director de turma.'}` },
  };
  return { ...ESTADOS[alvo.estado], estado: alvo.estado, emPerigo: alvo.estado === 'esforco' || alvo.estado === 'impossivel' };
}

/** Disciplinas por ordem de perigo (já não chega → em perigo → com folga → garantida), só as que têm alvo. */
export function disciplinasPorPerigo(disciplinas) {
  const ordem = { impossivel: 0, esforco: 1, folga: 2, garantida: 3 };
  return disciplinas.filter((d) => d.alvo)
    .sort((a, b) => ordem[a.alvo.estado] - ordem[b.alvo.estado] || b.alvo.precisa - a.alvo.precisa || a.nome.localeCompare(b.nome));
}

/**
 * Evolução de cada disciplina entre os dois últimos trimestres publicados: ▲ subiu, ▼ desceu, = igual.
 * @returns {{ de: number, para: number, linhas: { sigla, nome, antes, depois, diferenca, sentido }[] } | null}
 */
export function evolucaoDisciplinas(disciplinas, publicados) {
  if (publicados.length < 2) return null;
  const [de, para] = publicados.slice(-2);
  const linhas = disciplinas
    .map((d) => ({ sigla: d.sigla, nome: d.nome, antes: d.trimestres[de - 1], depois: d.trimestres[para - 1] }))
    .filter((l) => l.antes !== null && l.antes !== undefined && l.depois !== null && l.depois !== undefined)
    .map((l) => {
      const diferenca = Math.round(10 * (Number(l.depois) - Number(l.antes))) / 10;
      return { ...l, diferenca, sentido: diferenca > 0 ? 'sobe' : diferenca < 0 ? 'desce' : 'igual' };
    });
  return { de, para, linhas };
}

/**
 * Pontos do gráfico da média geral por trimestre (SVG de largura × altura, escala 0–máximo, sempre a partir do zero).
 * @param {{ trimestre: number, media: number }[]} medias
 */
export function pontosEvolucao(medias, { largura = 280, altura = 120, margem = 24, maximo = 20 } = {}) {
  const passo = (largura - 2 * margem) / 2; // três trimestres, sempre nas mesmas posições
  const y = (v) => Math.round(altura - margem - ((altura - 2 * margem) * Math.min(v, maximo)) / maximo);
  return {
    y,
    pontos: medias.filter((m) => m.media !== null).map((m) => ({ ...m, x: Math.round(margem + passo * (m.trimestre - 1)), y: y(m.media) })),
    eixo: [1, 2, 3].map((t) => ({ trimestre: t, x: Math.round(margem + passo * (t - 1)) })),
  };
}

/** Aviso de faltas perto do limite da escola, no trimestre em curso. */
export function textoAlertaFaltas(a, { aluno = false, nome = '' } = {}) {
  const faltas = (n) => `${n} ${n === 1 ? 'falta' : 'faltas'}`;
  if (a.faltam <= 0) {
    return aluno
      ? `Chegaste ao limite de faltas injustificadas em ${a.nome} (${a.injustificadas} de ${a.limite}). Fala com o teu director de turma.`
      : `${nome} chegou ao limite de faltas injustificadas em ${a.nome} (${a.injustificadas} de ${a.limite}). Fale com o director de turma.`;
  }
  return aluno
    ? `Estás a ${faltas(a.faltam)} do limite em ${a.nome} (${a.injustificadas} de ${a.limite} injustificadas neste trimestre).`
    : `${nome} está a ${faltas(a.faltam)} do limite em ${a.nome} (${a.injustificadas} de ${a.limite} injustificadas neste trimestre).`;
}

/** Dias que faltam para uma data (AAAA-MM-DD), em texto: «hoje», «amanhã», «daqui a 5 dias». */
export function quandoE(data, hoje = new Date()) {
  const [a, m, d] = data.slice(0, 10).split('-').map(Number);
  const dias = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86400000);
  return dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : `daqui a ${dias} dias`;
}

/** Iniciais de um nome (primeiro e último), para o avatar. */
export const iniciaisNome = (nome) => nome.split(/\s+/).filter(Boolean)
  .filter((_, i, l) => i === 0 || i === l.length - 1).map((p) => p[0]).join('').toUpperCase();
export const primeiroNome = (nome) => nome.split(/\s+/)[0];

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/**
 * Faltas por mês para o gráfico do início, do mês mais antigo para o mais recente (no máximo os últimos `meses`).
 * As faltas vermelhas (disciplinares) contam à parte; as outras dividem-se em justificadas e injustificadas.
 */
export function contagemFaltasMes(lista, { meses = 6 } = {}) {
  const porMes = new Map();
  for (const f of lista) {
    const s = String(f.data).slice(0, 10);
    const chave = s.slice(0, 7);
    const m = porMes.get(chave) ?? { chave, rotulo: `${MESES_CURTOS[Number(s.slice(5, 7)) - 1]} ${s.slice(2, 4)}`,
      justificadas: 0, injustificadas: 0, vermelhas: 0, total: 0 };
    if (f.tipo === 'disciplinar') m.vermelhas += 1;
    else if (f.estado === 'justificada') m.justificadas += 1;
    else m.injustificadas += 1;
    m.total += 1;
    porMes.set(chave, m);
  }
  return [...porMes.values()].sort((a, b) => a.chave.localeCompare(b.chave)).slice(-meses);
}

/**
 * Nota de cada disciplina no último trimestre publicado, para o gráfico de barras (da mais alta para a mais baixa).
 * Sem trimestre publicado, devolve null.
 */
export function notasUltimoTrimestre(disciplinas, publicados) {
  const t = publicados.at(-1);
  if (!t) return null;
  const linhas = disciplinas
    .map((d) => ({ sigla: d.sigla, nome: d.nome, nota: d.trimestres[t - 1] }))
    .filter((d) => d.nota !== null && d.nota !== undefined)
    .map((d) => ({ ...d, nota: Number(d.nota) }))
    .sort((a, b) => b.nota - a.nota || a.nome.localeCompare(b.nome, 'pt'));
  return { trimestre: t, linhas };
}

/** Propinas para a barra do início: pago, em atraso e por vencer (em kwanzas), com a parte de cada um. */
export function partesPropinas(totais) {
  if (!totais) return null;
  const pago = Number(totais.pago ?? 0);
  const atraso = Number(totais.emAtraso ?? 0);
  const porVencer = Math.max(0, Number(totais.pendente ?? 0) - atraso);
  const total = pago + atraso + porVencer;
  const parte = (v) => (total ? v / total : 0);
  return { total, partes: [
    { id: 'pago', texto: 'Pago', valor: pago, parte: parte(pago) },
    { id: 'atraso', texto: 'Em atraso', valor: atraso, parte: parte(atraso) },
    { id: 'porVencer', texto: 'Por vencer', valor: porVencer, parte: parte(porVencer) },
  ] };
}

/** Texto do lugar na turma: «3.º de 28». */
export const textoPosicao = (p) => (p ? `${p.posicao}.º de ${p.total}` : '—');

/**
 * Nomes das colunas da mini pauta de um trimestre: no ensino geral, PP (prova do professor) e PT (prova trimestral);
 * no técnico, CP1 e CP2. A API manda os nomes da classe (NPP/NPT ou CP1/CP2).
 */
export function colunasProvas(nomesProvas = ['NPP', 'NPT']) {
  const NOMES = {
    NPP: { curto: 'PP', longo: 'Prova do professor' }, NPT: { curto: 'PT', longo: 'Prova trimestral' },
    CP1: { curto: 'CP1', longo: '1.ª prova de conjunto' }, CP2: { curto: 'CP2', longo: '2.ª prova de conjunto' },
  };
  return nomesProvas.map((n) => NOMES[n] ?? { curto: n, longo: n });
}

/** A mini pauta de um trimestre publicado: MAC, as duas provas e a MT de cada disciplina (null onde não há nota). */
export function linhasTrimestre(disciplinas, trimestre) {
  return disciplinas.map((d) => {
    const a = d.avaliacoes?.[trimestre - 1] ?? null;
    return { sigla: d.sigla, nome: d.nome, ac: a?.ac ?? [null, null, null, null, null], mac: a?.mac ?? null, npp: a?.npp ?? null, npt: a?.npt ?? null,
      mt: a?.mt ?? d.trimestres?.[trimestre - 1] ?? null, soMac: Boolean(a?.soMac) };
  });
}

/**
 * Colunas da mini pauta do aluno, como na grelha do professor: AV1–AV5 e as duas provas (NPP e NPT, ou CP1 e CP2).
 * Sem provas quando o trimestre só tem MAC (3.º trimestre das classes de exame do ensino geral).
 */
export function colunasMiniPauta(nomesProvas = ['NPP', 'NPT'], { soMac = false } = {}) {
  const tecnico = nomesProvas[0] === 'CP1';
  const provas = soMac ? []
    : tecnico ? [{ nome: 'CP1', campo: 'npp', titulo: '1.ª prova do professor' }, { nome: 'CP2', campo: 'npt', titulo: '2.ª prova do professor' }]
      : [{ nome: 'NPP', campo: 'npp', titulo: 'Prova do professor' }, { nome: 'NPT', campo: 'npt', titulo: 'Prova trimestral' }];
  return [...[1, 2, 3, 4, 5].map((k) => ({ nome: `AV${k}`, campo: `ac${k}`, titulo: `Avaliação contínua ${k}` })), ...provas];
}

/** Valor de uma coluna da mini pauta numa linha de linhasTrimestre (ac1–ac5, npp, npt). */
export const valorMiniPauta = (l, campo) => (campo.startsWith('ac') ? l.ac?.[Number(campo.slice(2)) - 1] ?? null : l[campo] ?? null);
