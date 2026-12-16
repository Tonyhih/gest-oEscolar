// Contas do portal do encarregado e do aluno (sem dependências do Vue, para os testes).

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Média das MT e negativas de cada trimestre publicado (só disciplinas com nota). */
export function resumoTrimestres(disciplinas, publicados, notaMinima) {
  return publicados.map((t) => {
    const notas = disciplinas.map((d) => d.trimestres[t - 1]).filter((v) => v !== null && v !== undefined);
    const media = notas.length ? Math.round((10 * notas.reduce((a, b) => a + Number(b), 0)) / notas.length) / 10 : null;
    return { trimestre: t, media, negativas: notas.filter((v) => v < notaMinima).length, disciplinas: notas.length };
  });
}

/**
 * Os dois próximos dias com aulas a mostrar: hoje e amanhã nos dias úteis;
 * ao fim-de-semana (ou sem aulas), os próximos dias com aulas.
 * @returns {{ dia: number, rotulo: string }[]} dia: 1 = segunda … 6 = sábado
 */
export function proximosDias(aulas, agora = new Date()) {
  const comAulas = new Set(aulas.map((a) => a.dia));
  const res = [];
  for (let i = 0; i < 8 && res.length < 2; i++) {
    const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + i);
    const dia = d.getDay();
    if (!comAulas.has(dia)) continue;
    res.push({ dia, rotulo: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DIAS[dia] });
  }
  return res;
}

export const nomeDia = (dia) => DIAS[dia % 7];

/** Aulas de um dia, por ordem, com as horas do tempo. */
export function aulasDoDia(horario, dia) {
  const tempos = new Map((horario?.tempos ?? []).map((t) => [t.numero, t]));
  return (horario?.aulas ?? []).filter((a) => a.dia === dia).sort((a, b) => a.tempo - b.tempo)
    .map((a) => ({ ...a, inicio: tempos.get(a.tempo)?.inicio ?? '', fim: tempos.get(a.tempo)?.fim ?? '' }));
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
 * O aluno é tratado por «tu»; o encarregado lê sobre o educando (pelo primeiro nome).
 * @param {{ precisa: number, quando: string, faltam: number, estado: string } | null} alvo
 */
export function textoAlvo(alvo, { aluno = false, nome = '' } = {}) {
  if (!alvo) return null;
  const sujeito = aluno ? '' : `${nome} `;
  const precisa = aluno ? 'Precisas' : `${nome} precisa`;
  const onde = alvo.quando === 'exame' ? 'na prova de exame'
    : alvo.quando === 'trimestres_e_exame' ? (alvo.faltam === 1 ? 'no 3.º trimestre e no exame' : 'nos trimestres que faltam e no exame')
      : alvo.faltam === 1 ? 'no 3.º trimestre' : `de média nos ${alvo.faltam} trimestres que faltam`;
  const ESTADOS = {
    garantida: { etiqueta: 'garantida', classe: 'text-bg-success', texto: `${aluno ? 'Já tens' : `${sujeito}já tem`} a positiva garantida.` },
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
