// O problema do horário (RF119): dos dados da API para o gerador (resolver.js) e do resultado para a API. As regras
// obrigatórias são as da API (dominio/horario/RegrasHorario.js), que volta a confirmá-las ao gravar.

export const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const TURNOS = ['manha', 'tarde', 'noite'];
export const NOMES_TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
export const TEMPOS = 6;
/** O máximo de tempos de uma disciplina no mesmo dia, em cada turma, com os dois períodos juntos. O mesmo da API (MAX_POR_DIA). */
export const MAX_POR_DIA = 2;
const SABADO = 5;
/**
 * Os lugares de uma turma: de 0 a 35, os do seu turno (seis dias de seis tempos); de 36 a 65, os de segunda a sexta no
 * período oposto (RF126, RF127).
 */
export const LUGARES = 36;
export const LUGARES_TODOS = 66;
export const noOposto = (lugar) => lugar >= LUGARES;
/** O período oposto ao do turno (índices de TURNOS): manhã → tarde, tarde → manhã, noite → manhã. */
export const turnoOposto = (turno) => (turno === 0 ? 1 : 0);
export const diaDe = (lugar) => Math.floor((lugar % LUGARES) / TEMPOS);

/**
 * As três propostas: o que cada uma prefere. A primeira é a recomendada. Em todas, os tempos seguidos da mesma disciplina
 * (dois a dois e, com carga ímpar, uma vez três) valem mais do que tudo o resto (par); depois, cada professor vem em poucos
 * dias (dia), sem dias vazios pelo meio (quebra) e sem esperas entre aulas (furo).
 */
export const PROPOSTAS = Object.freeze([
  { nome: 'Equilibrado', texto: 'Professores em poucos dias, seguidos e com poucas esperas', pesos: { par: 120, dia: 26, quebra: 26, furo: 16, aluno: 0.5 } },
  { nome: 'Menos dias', texto: 'Professores vêm menos vezes à escola, mesmo com mais esperas', pesos: { par: 120, dia: 40, quebra: 20, furo: 5, aluno: 0.3 } },
  { nome: 'Melhor para os alunos', texto: 'A mesma disciplina em dias separados', pesos: { par: 120, dia: 18, quebra: 18, furo: 14, aluno: 5 } },
]);

/**
 * A pessoa por trás de um nome: sem acentos, maiúsculas nem espaços a mais. Duas fichas de professor com o mesmo nome
 * contam como uma pessoa só, para nunca darem aulas à mesma hora. A API faz o mesmo (RegrasHorario.pessoa).
 */
export const pessoa = (nome) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

/**
 * Quantos tempos convém a turma ter em cada dia (segunda a sábado). Os tempos que sobram («borlas») ficam no fim de
 * sexta-feira e, se forem muitos, no fim de quinta; de segunda a quarta, só quando já não há aulas para esses dias. O
 * sábado só se usa quando as aulas não cabem de segunda a sexta. Nenhum dia fica com um tempo só, se houver outra maneira.
 */
export function temposPorDia(total, sabado) {
  const uteis = SABADO * TEMPOS;
  const porDia = [...Array(SABADO).fill(TEMPOS), sabado && total > uteis ? Math.max(2, total - uteis) : 0];
  let sobram = Math.max(0, uteis + porDia[SABADO] - total);
  for (const [d, minimo] of [[4, 2], [3, 2], [4, 0], [3, 0], [2, 0], [1, 0], [0, 0]]) {
    const n = Math.min(sobram, porDia[d] - minimo);
    porDia[d] -= n;
    sobram -= n;
  }
  const so = porDia.indexOf(1);
  if (so > 0 && porDia[so - 1] === TEMPOS) { porDia[so - 1] -= 1; porDia[so] += 1; } else if (so > 0) { porDia[so - 1] += 1; porDia[so] = 0; }
  return porDia;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * Prepara o problema. Uma disciplina sem professor ou sem carga horária fica de fora (deFora). As fichas de professor com
 * o mesmo nome juntam-se numa pessoa, com o id da primeira; homonimos diz quais, quando mais de uma tem aulas.
 * @param {{ turmas: object[], professores: object[] }} dados  de GET /horario
 * @param {{ aulasAoSabado: boolean, indisponivel: Record<string, number[]> }} opcoes  dias de 1 (segunda) a 6 (sábado)
 */
export function montarProblema({ turmas, professores, horas }, { aulasAoSabado, indisponivel }) {
  const pessoas = [];                    // [{ id, nome, fichas: [ids] }]
  const indice = new Map();              // da ficha para a pessoa
  const porNome = new Map();
  for (const { id, nome } of professores) {
    const chave = pessoa(nome);
    if (!porNome.has(chave)) { porNome.set(chave, pessoas.length); pessoas.push({ id, nome, fichas: [] }); }
    indice.set(id, porNome.get(chave));
    pessoas[porNome.get(chave)].fichas.push(id);
  }
  const deFora = [];
  const comAulas = new Set();            // as fichas que entram no horário
  const doProblema = turmas.map((t) => {
    const disciplinas = t.disciplinas.filter((d) => {
        const entra = Boolean(d.professor && d.carga);
        if (!entra) deFora.push({ turma: t.designacao, disciplina: d.nome, motivo: d.professor ? 'sem carga horária' : 'sem professor' });
        return entra;
      }).map((d) => {
        comAulas.add(d.professor);
        return { id: d.id, nome: d.nome, sigla: d.sigla, carga: d.carga, cor: d.cor, fimDoDia: d.fimDoDia, extremos: d.extremos, oposto: Boolean(d.oposto), professor: indice.get(d.professor) };
      });
    const sabado = aulasAoSabado || t.turno === 'noite';
    return { id: t.id, designacao: t.designacao, sala: t.sala, turno: TURNOS.indexOf(t.turno), sabado,
      intervalo: horas?.[t.turno]?.intervaloDepois ?? 3, // depois de que tempo é o intervalo grande
      porDia: temposPorDia(disciplinas.reduce((n, d) => n + (d.oposto ? 0 : d.carga), 0), sabado), disciplinas };
  }).filter((t) => t.disciplinas.length);
  return {
    turmas: doProblema,
    professores: pessoas.map(({ id, nome }) => ({ id, nome })),
    livre: pessoas.map(({ fichas }) => DIAS.map((_, d) => (fichas.some((id) => indisponivel[id]?.includes(d + 1)) ? 0 : 1))),
    deFora,
    homonimos: pessoas.map(({ nome, fichas }) => ({ nome, fichas: fichas.filter((id) => comAulas.has(id)).length })).filter((p) => p.fichas > 1),
  };
}

/**
 * As causas que tornam o horário impossível, em português, para dizer antes de tentar. Vazio: vale a pena tentar.
 * @param {number[][]} [grelha]  a actual: as aulas postas à mão no período oposto não saem de lá
 */
export function diagnosticar({ turmas, professores, livre }, grelha = null) {
  const causas = [];
  const fora = (t, k) => (grelha ? grelha[t].filter((x, l) => x === k && noOposto(l)).length : 0);
  turmas.forEach((t, i) => t.disciplinas.forEach((d, k) => grelha?.[i].forEach((x, l) => {
    if (x === k && postaAMao(t, k, l) && !livre[d.professor][diaDe(l)]) {
      causas.push(`${t.designacao} tem ${d.nome} no período oposto, na ${DIAS[diaDe(l)].toLowerCase()}, e ${professores[d.professor].nome} não pode vir nesse dia. Tire essa aula ou mude-a de dia.`);
    }
  })));
  for (const [i, t] of turmas.entries()) {
    const total = t.disciplinas.reduce((n, d, k) => n + (d.oposto ? 0 : d.carga - fora(i, k)), 0);
    const dias = t.sabado ? 6 : 5;
    if (total > dias * TEMPOS) {
      // O sábado só se sugere quando chega para resolver
      const conselho = !t.sabado && total <= LUGARES ? ' Pode ligar as aulas ao sábado.' : ` Reduza a carga horária: o máximo é de ${LUGARES} tempos, com sábado.`;
      causas.push(`${t.designacao} tem ${total} tempos por semana e em ${dias} dias só cabem ${dias * TEMPOS}.${conselho}`);
    }
    if (total && t.disciplinas.every((d) => d.oposto || d.fimDoDia === 'nunca')) {
      causas.push(`${t.designacao} só tem Matemática para pôr no horário, e a Matemática não pode ficar no último tempo. Atribua professor às outras disciplinas.`);
    }
    for (const d of t.disciplinas) {
      const nDias = livre[d.professor].slice(0, d.oposto ? 5 : dias).filter(Boolean).length;
      if (d.carga > MAX_POR_DIA * nDias) {
        causas.push(`${professores[d.professor].nome} tem de dar ${plural(d.carga, 'tempo', 'tempos')} de ${d.nome} a ${t.designacao}: com o máximo de ${MAX_POR_DIA} por dia precisa de ${plural(Math.ceil(d.carga / MAX_POR_DIA), 'dia', 'dias')} e tem ${nDias}.`);
      }
    }
  }
  if (causas.length) return [...new Set(causas)];
  professores.forEach((prof, p) => {
    const turnos = [0, 0, 0], comSabado = [false, false, false];
    let soMatematica = true;
    for (const [i, t] of turmas.entries()) {
      for (const [k, d] of t.disciplinas.entries()) {
        if (d.professor !== p) continue;
        const doOposto = d.oposto ? d.carga : fora(i, k);
        turnos[t.turno] += d.carga - doOposto;
        turnos[turnoOposto(t.turno)] += doOposto;
        if (t.sabado && !d.oposto) comSabado[t.turno] = true;
        if (d.fimDoDia !== 'nunca' || doOposto) soMatematica = false;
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

/** A aula foi posta à mão no período oposto? Só a Educação Física do I e do II Ciclo lá vai sozinha. */
export const postaAMao = (turma, k, lugar) => k >= 0 && noOposto(lugar) && !turma.disciplinas[k].oposto;

/** A hora verdadeira de um lugar: ao sábado todos os turnos têm aulas de manhã. */
export function horaDe(turma, lugar) {
  if (noOposto(lugar)) return LUGARES * turnoOposto(turma.turno) + lugar - LUGARES;
  return lugar < 30 ? lugar + LUGARES * turma.turno : lugar;
}

/** Os blocos de uma disciplina: quantos tempos seguidos tem cada um. */
function blocosDe(g, k) {
  const blocos = [];
  g.forEach((x, l) => {
    if (x !== k) return;
    if (l % TEMPOS > 0 && g[l - 1] === k) blocos[blocos.length - 1] += 1; else blocos.push(1);
  });
  return blocos;
}

/** Com carga ímpar, três tempos seguidos uma vez por semana (3; 5 em 3 + 2), para nenhum ficar sozinho. */
export const precisaDeTres = (carga) => carga > 1 && carga % 2 === 1;

/**
 * Conta o que a grelha cumpre, sem usar o gerador, para o confirmar.
 * isolados: tempos sozinhos que se podiam juntar a outros (uma disciplina de um tempo por semana não conta).
 * tresAMais: blocos de três tempos que podiam ser de dois (só faz falta um, e só com carga ímpar).
 * cortados: blocos de três tempos com o intervalo grande no meio.
 * diasVazios: dias sem aulas entre o primeiro e o último dia de um professor.
 * vaziosCedo: tempos vazios no fim de um dia de segunda a quinta (os que não ficaram para sexta-feira).
 * foraDoPeriodo: aulas de Educação Física no turno da turma, quando são no período oposto.
 * @returns {{ valido: boolean, choques, foraDoPeriodo, indisponiveis, matematicaNoFim, evitarNoFim, maisDeTres, furosTurma, porCumprir, isolados, tresAMais, cortados, furos, dias, diasVazios, vaziosCedo, comAulas }}
 */
export function avaliar({ turmas, professores, livre }, grelha) {
  const r = { choques: 0, foraDoPeriodo: 0, indisponiveis: 0, matematicaNoFim: 0, evitarNoFim: 0, maisDeTres: 0, furosTurma: 0, porCumprir: 0, isolados: 0, tresAMais: 0, cortados: 0, furos: 0, dias: 0, diasVazios: 0, vaziosCedo: 0, comAulas: 0 };
  const ocupadas = professores.map(() => new Map());
  turmas.forEach((t, i) => {
    const g = grelha[i];
    t.disciplinas.forEach((d, k) => {
      r.porCumprir += Math.abs(d.carga - g.filter((x) => x === k).length);
      const blocos = blocosDe(g, k);
      r.isolados += Math.max(0, blocos.filter((n) => n === 1).length - (d.carga === 1 ? 1 : 0));
      r.tresAMais += Math.max(0, blocos.filter((n) => n === 3).length - (precisaDeTres(d.carga) ? 1 : 0));
    });
    // O tempo antes e o tempo depois do intervalo, com outro da mesma disciplina de um dos lados
    for (let l = t.intervalo; l < LUGARES; l += TEMPOS) {
      if (g[l] >= 0 && g[l - 1] === g[l] && ((l % TEMPOS > 1 && g[l - 2] === g[l]) || (l % TEMPOS < TEMPOS - 1 && g[l + 1] === g[l]))) r.cortados += 1;
    }
    for (let dia = 0; dia < 6; dia += 1) {
      const doDia = g.slice(dia * TEMPOS, (dia + 1) * TEMPOS);
      const doOposto = dia < SABADO ? g.slice(LUGARES + dia * TEMPOS, LUGARES + (dia + 1) * TEMPOS) : [];
      const n = doDia.filter((x) => x >= 0).length;
      const aula = (k, lugar) => {
        const p = t.disciplinas[k].professor;
        const hora = horaDe(t, lugar);
        if (ocupadas[p].has(hora)) r.choques += 1;
        ocupadas[p].set(hora, true);
        if (!livre[p][dia]) r.indisponiveis += 1;
      };
      t.disciplinas.forEach((_, k) => { if ([...doDia, ...doOposto].filter((x) => x === k).length > MAX_POR_DIA) r.maisDeDois += 1; });
      doOposto.forEach((k, h) => { if (k >= 0) aula(k, LUGARES + dia * TEMPOS + h); });
      if (dia < 4) r.vaziosCedo += TEMPOS - n;
      if (!n) continue;
      if (doDia.slice(0, n).includes(-1) || (dia === SABADO && !t.sabado)) r.furosTurma += 1;
      const ultima = t.disciplinas[doDia[n - 1]]?.fimDoDia;
      if (ultima === 'nunca') r.matematicaNoFim += 1;
      if (ultima === 'evitar') r.evitarNoFim += 1;
      doDia.forEach((k, h) => {
        if (k < 0) return;
        if (t.disciplinas[k].oposto) r.foraDoPeriodo += 1;
        aula(k, dia * TEMPOS + h);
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
  r.valido = !(r.choques || r.foraDoPeriodo || r.indisponiveis || r.matematicaNoFim || r.maisDeTres || r.furosTurma || r.porCumprir);
  return r;
}

/**
 * O horário gravado (GET /horario) em grelha. Ficam de fora as disciplinas que já não estão no problema e a Educação Física
 * gravada no turno da turma, quando passou a ser no período oposto: faltam aulas, e a página pede para gerar de novo.
 */
export function grelhaDosHorarios({ turmas }, horarios) {
  const porTurma = new Map(horarios.map((h) => [h.turma, h.disciplinas]));
  return turmas.map((t) => {
    const g = Array(LUGARES_TODOS).fill(-1);
    for (const { disciplina, lugares } of porTurma.get(t.id) ?? []) {
      const k = t.disciplinas.findIndex((d) => d.id === disciplina);
      if (k >= 0) for (const l of lugares) if (noOposto(l) || !t.disciplinas[k].oposto) g[l] = k;
    }
    return g;
  });
}

/**
 * O horário foi feito com regras de antes? As primeiras separavam os tempos de cada disciplina: metade ou mais das aulas
 * estão sozinhas sem precisarem (umas poucas são de quem as mudou à mão, e essas respeitam-se). As segundas deixavam três
 * tempos da mesma disciplina no mesmo dia, e um horário assim já não se pode gravar.
 */
export function feitoComRegrasAntigas(problema, grelha) {
  const aulas = grelha.reduce((n, g) => n + g.filter((k) => k >= 0).length, 0);
  const { isolados, maisDeDois } = avaliar(problema, grelha);
  return maisDeDois > 0 || (aulas > 0 && isolados >= aulas / 2);
}

/** As disciplinas da turma com carga ímpar: um dos tempos não tem par e fica sozinho. */
export const comCargaImpar = (turma) => turma.disciplinas.filter((d) => d.carga % 2);

/** A grelha no formato de PUT /horario. */
export function horariosDaGrelha({ turmas }, grelha) {
  return turmas.map((t, i) => ({
    turma: t.id,
    disciplinas: t.disciplinas.map((d, k) => ({ disciplina: d.id, lugares: grelha[i].flatMap((x, l) => (x === k ? [l] : [])) })),
  }));
}

/** Quantas aulas mudaram de lugar entre duas grelhas. */
export const aulasMudadas = (antes, depois) => depois.reduce((n, g, t) => n + g.filter((d, l) => d >= 0 && d !== antes[t][l]).length, 0);

/**
 * As linhas da tabela de um professor: um bloco por turno em que dá aulas (o sábado aparece no bloco da manhã, e uma aula
 * no período oposto no bloco da hora a que é).
 * @returns {{ turno: number, lugares: ({ indice, lugar, turma, disciplina } | null)[] }[]}  lugar: o da aula na turma
 */
export function semanaDoProfessor({ turmas }, grelha, p) {
  const blocos = TURNOS.map(() => Array(LUGARES).fill(null));
  turmas.forEach((t, i) => grelha[i].forEach((k, l) => {
    if (k < 0 || t.disciplinas[k].professor !== p) return;
    const hora = horaDe(t, l);
    blocos[Math.floor(hora / LUGARES)][hora % LUGARES] = { indice: i, lugar: l, turma: t.designacao, disciplina: t.disciplinas[k] };
  }));
  return blocos.map((lugares, turno) => ({ turno, lugares })).filter((b) => b.lugares.some(Boolean));
}
