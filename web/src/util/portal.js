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
