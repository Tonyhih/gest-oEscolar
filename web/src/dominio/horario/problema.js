// O problema do horário (RF119): dos dados da API para o gerador (resolver.js) e do resultado para a API. As regras
// obrigatórias são as da API (dominio/horario/RegrasHorario.js), que volta a confirmá-las ao gravar.

export const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const TURNOS = ['manha', 'tarde', 'noite'];
export const NOMES_TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
export const TEMPOS = 6;
const LUGARES = 36;
const SABADO = 5;

/**
 * As três propostas: o que cada uma prefere. A primeira é a recomendada. Em todas, dois tempos seguidos da mesma
 * disciplina valem mais do que tudo o resto (par); depois, cada professor vem em poucos dias (dia), sem dias vazios pelo
 * meio (quebra) e sem esperas entre aulas (furo).
 */
export const PROPOSTAS = Object.freeze([
  { nome: 'Equilibrado', texto: 'Professores em poucos dias, seguidos e com poucas esperas', pesos: { par: 80, dia: 26, quebra: 26, furo: 16, aluno: 0.5 } },
  { nome: 'Menos dias', texto: 'Professores vêm menos vezes à escola, mesmo com mais esperas', pesos: { par: 80, dia: 40, quebra: 20, furo: 5, aluno: 0.3 } },
  { nome: 'Melhor para os alunos', texto: 'A mesma disciplina em dias separados', pesos: { par: 80, dia: 18, quebra: 18, furo: 14, aluno: 5 } },
]);

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * Prepara o problema. Uma disciplina sem professor ou sem carga horária fica de fora (deFora).
 * @param {{ turmas: object[], professores: object[] }} dados  de GET /horario
 * @param {{ aulasAoSabado: boolean, indisponivel: Record<string, number[]> }} opcoes  dias de 1 (segunda) a 6 (sábado)
 */
export function montarProblema({ turmas, professores }, { aulasAoSabado, indisponivel }) {
  const indice = new Map(professores.map((p, i) => [p.id, i]));
  const deFora = [];
  return {
    turmas: turmas.map((t) => ({
      id: t.id, designacao: t.designacao, sala: t.sala, turno: TURNOS.indexOf(t.turno), sabado: aulasAoSabado || t.turno === 'noite',
      disciplinas: t.disciplinas.filter((d) => {
        const entra = Boolean(d.professor && d.carga);
        if (!entra) deFora.push({ turma: t.designacao, disciplina: d.nome, motivo: d.professor ? 'sem carga horária' : 'sem professor' });
        return entra;
      }).map((d) => ({ id: d.id, nome: d.nome, sigla: d.sigla, carga: d.carga, cor: d.cor, fimDoDia: d.fimDoDia, extremos: d.extremos, professor: indice.get(d.professor) })),
    })).filter((t) => t.disciplinas.length),
    professores: professores.map((p) => ({ id: p.id, nome: p.nome })),
    livre: professores.map((p) => DIAS.map((_, d) => (indisponivel[p.id]?.includes(d + 1) ? 0 : 1))),
    deFora,
  };
}

/** As causas que tornam o horário impossível, em português, para dizer antes de tentar. Vazio: vale a pena tentar. */
export function diagnosticar({ turmas, professores, livre }) {
  const causas = [];
  for (const t of turmas) {
    const total = t.disciplinas.reduce((n, d) => n + d.carga, 0);
    const dias = t.sabado ? 6 : 5;
    if (total > dias * TEMPOS) {
      // O sábado só se sugere quando chega para resolver
      const conselho = !t.sabado && total <= LUGARES ? ' Pode ligar as aulas ao sábado.' : ` Reduza a carga horária: o máximo é de ${LUGARES} tempos, com sábado.`;
      causas.push(`${t.designacao} tem ${total} tempos por semana e em ${dias} dias só cabem ${dias * TEMPOS}.${conselho}`);
    }
    if (t.disciplinas.every((d) => d.fimDoDia === 'nunca')) {
      causas.push(`${t.designacao} só tem Matemática para pôr no horário, e a Matemática não pode ficar no último tempo. Atribua professor às outras disciplinas.`);
    }
    for (const d of t.disciplinas) {
      const nDias = livre[d.professor].slice(0, dias).filter(Boolean).length;
      if (d.carga > 2 * nDias) {
        causas.push(`${professores[d.professor].nome} tem de dar ${plural(d.carga, 'tempo', 'tempos')} de ${d.nome} a ${t.designacao}: com o máximo de 2 por dia precisa de ${plural(Math.ceil(d.carga / 2), 'dia', 'dias')} e tem ${nDias}.`);
      }
    }
  }
  if (causas.length) return causas;
  professores.forEach((prof, p) => {
    const turnos = [0, 0, 0], comSabado = [false, false, false];
    let soMatematica = true;
    for (const t of turmas) {
      for (const d of t.disciplinas) {
        if (d.professor !== p) continue;
        turnos[t.turno] += d.carga;
        if (t.sabado) comSabado[t.turno] = true;
        if (d.fimDoDia !== 'nunca') soMatematica = false;
      }
    }
    const porDia = soMatematica ? TEMPOS - 1 : TEMPOS; // o 6.º tempo é sempre o último da turma
    const uteis = livre[p].slice(0, SABADO).filter(Boolean).length * porDia;
    const doSabado = livre[p][SABADO] ? porDia : 0;
    const nota = soMatematica ? ' (a Matemática não vai ao último tempo)' : '';
    const cheio = turnos.findIndex((c, k) => c > uteis + (comSabado[k] ? doSabado : 0));
    const total = turnos.reduce((a, b) => a + b, 0);
    if (cheio >= 0) {
      causas.push(`${prof.nome} tem ${turnos[cheio]} tempos no turno da ${NOMES_TURNOS[TURNOS[cheio]].toLowerCase()}, mas nos dias em que pode vir só cabem ${uteis + (comSabado[cheio] ? doSabado : 0)}${nota}.`);
    } else if (total > uteis * turnos.filter(Boolean).length + (comSabado.some(Boolean) ? doSabado : 0)) {
      causas.push(`${prof.nome} tem ${total} tempos por semana e não cabem nos dias em que pode vir${nota}.`);
    }
  });
  return causas;
}

/** A hora verdadeira de um lugar: ao sábado todos os turnos têm aulas de manhã. */
export const horaDe = (turma, lugar) => (lugar < 30 ? lugar + LUGARES * turma.turno : lugar);

/** A aula deste lugar tem outra da mesma disciplina no tempo antes ou no tempo depois? */
function aoLado(g, l) {
  const h = l % TEMPOS;
  return (h > 0 && g[l - 1] === g[l]) || (h < TEMPOS - 1 && g[l + 1] === g[l]);
}

/**
 * Conta o que a grelha cumpre, sem usar o gerador, para o confirmar.
 * isolados: tempos sozinhos que se podiam juntar a outro (com carga ímpar, um fica sempre sozinho e não conta).
 * diasVazios: dias sem aulas entre o primeiro e o último dia de um professor.
 * @returns {{ valido: boolean, choques, indisponiveis, matematicaNoFim, evitarNoFim, maisDeDois, furosTurma, porCumprir, isolados, furos, dias, diasVazios, comAulas }}
 */
export function avaliar({ turmas, professores, livre }, grelha) {
  const r = { choques: 0, indisponiveis: 0, matematicaNoFim: 0, evitarNoFim: 0, maisDeDois: 0, furosTurma: 0, porCumprir: 0, isolados: 0, furos: 0, dias: 0, diasVazios: 0, comAulas: 0 };
  const ocupadas = professores.map(() => new Map());
  turmas.forEach((t, i) => {
    const g = grelha[i];
    t.disciplinas.forEach((d, k) => {
      r.porCumprir += Math.abs(d.carga - g.filter((x) => x === k).length);
      r.isolados += Math.max(0, g.filter((x, l) => x === k && !aoLado(g, l)).length - (d.carga % 2));
    });
    for (let dia = 0; dia < 6; dia += 1) {
      const doDia = g.slice(dia * TEMPOS, (dia + 1) * TEMPOS);
      const n = doDia.filter((x) => x >= 0).length;
      if (!n) continue;
      if (doDia.slice(0, n).includes(-1) || (dia === SABADO && !t.sabado)) r.furosTurma += 1;
      const ultima = t.disciplinas[doDia[n - 1]]?.fimDoDia;
      if (ultima === 'nunca') r.matematicaNoFim += 1;
      if (ultima === 'evitar') r.evitarNoFim += 1;
      t.disciplinas.forEach((_, k) => { if (doDia.filter((x) => x === k).length > 2) r.maisDeDois += 1; });
      doDia.forEach((k, h) => {
        if (k < 0) return;
        const p = t.disciplinas[k].professor;
        const hora = horaDe(t, dia * TEMPOS + h);
        if (ocupadas[p].has(hora)) r.choques += 1;
        ocupadas[p].set(hora, true);
        if (!livre[p][dia]) r.indisponiveis += 1;
      });
    }
  });
  for (const horas of ocupadas) {
    if (!horas.size) continue;
    r.comAulas += 1;
    const blocos = new Map(); // um bloco é um turno de um dia: a pausa entre dois turnos não é um furo
    for (const h of horas.keys()) {
      const b = Math.floor(h / TEMPOS);
      blocos.set(b, [...(blocos.get(b) ?? []), h]);
    }
    const dias = new Set([...blocos.keys()].map((b) => b % 6));
    r.dias += dias.size;
    r.diasVazios += Math.max(...dias) - Math.min(...dias) + 1 - dias.size;
    for (const hs of blocos.values()) r.furos += Math.max(...hs) - Math.min(...hs) + 1 - hs.length;
  }
  r.valido = !(r.choques || r.indisponiveis || r.matematicaNoFim || r.maisDeDois || r.furosTurma || r.porCumprir);
  return r;
}

/** O horário gravado (GET /horario) em grelha. Disciplinas que já não estão no problema ficam de fora. */
export function grelhaDosHorarios({ turmas }, horarios) {
  const porTurma = new Map(horarios.map((h) => [h.turma, h.disciplinas]));
  return turmas.map((t) => {
    const g = Array(LUGARES).fill(-1);
    for (const { disciplina, lugares } of porTurma.get(t.id) ?? []) {
      const k = t.disciplinas.findIndex((d) => d.id === disciplina);
      if (k >= 0) for (const l of lugares) g[l] = k;
    }
    return g;
  });
}

/** A grelha no formato de PUT /horario. */
export function horariosDaGrelha({ turmas }, grelha) {
  return turmas.map((t, i) => ({
    turma: t.id,
    disciplinas: t.disciplinas.map((d, k) => ({ disciplina: d.id, lugares: grelha[i].flatMap((x, l) => (x === k ? [l] : [])) })),
  }));
}

/** Quantas aulas mudaram de lugar entre duas grelhas. */
export const aulasMudadas = (antes, depois) => depois.reduce((n, g, t) => n + g.filter((d, l) => d >= 0 && d !== antes[t][l]).length, 0);

/** As linhas da tabela de um professor: um bloco por turno em que dá aulas (o sábado aparece no bloco da manhã). */
export function semanaDoProfessor({ turmas }, grelha, p) {
  const blocos = TURNOS.map(() => Array(LUGARES).fill(null));
  turmas.forEach((t, i) => grelha[i].forEach((k, l) => {
    if (k >= 0 && t.disciplinas[k].professor === p) blocos[l >= 30 ? 0 : t.turno][l] = { indice: i, turma: t.designacao, disciplina: t.disciplinas[k] };
  }));
  return blocos.map((lugares, turno) => ({ turno, lugares })).filter((b) => b.lugares.some(Boolean));
}
