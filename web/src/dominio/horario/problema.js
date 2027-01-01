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
 * As três propostas: o que cada uma prefere. A primeira é a recomendada. Em todas, dois tempos seguidos da mesma
 * disciplina valem mais do que tudo o resto (par); depois, cada professor vem em poucos dias (dia), sem dias vazios pelo
 * meio (quebra) e sem esperas entre aulas (furo).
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

/** «Física, História e Inglês» */
export const emLista = (nomes) => (nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0] ?? '');

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * Prepara o problema. Uma disciplina sem professor ou sem carga horária fica de fora (deFora). As fichas de professor com
 * o mesmo nome juntam-se numa pessoa, com o id da primeira; homonimos diz quais, quando mais de uma tem aulas.
 * Cada disciplina leva o índice do espaço da escola que usa (RF132), ou -1, e quantos tempos por semana são lá.
 * @param {{ turmas: object[], professores: object[], espacos?: object[] }} dados  de GET /horario (uma API de antes não diz os espaços)
 * @param {{ aulasAoSabado: boolean, indisponivel: Record<string, number[]> }} opcoes  dias de 1 (segunda) a 6 (sábado)
 */
export function montarProblema({ turmas, professores, espacos = [] }, { aulasAoSabado, indisponivel }) {
  const pessoas = [];                    // [{ id, nome, fichas: [ids] }]
  const indice = new Map();              // da ficha para a pessoa
  const porNome = new Map();
  for (const { id, nome } of professores) {
    const chave = pessoa(nome);
    if (!porNome.has(chave)) { porNome.set(chave, pessoas.length); pessoas.push({ id, nome, fichas: [] }); }
    indice.set(id, porNome.get(chave));
    pessoas[porNome.get(chave)].fichas.push(id);
  }
  const noEspaco = new Map(espacos.flatMap((e, i) => e.disciplinas.map((d) => [d.id, { espaco: i, tempos: d.tempos }])));
  const deFora = [];
  const comAulas = new Set();            // as fichas que entram no horário
  const doProblema = turmas.map((t) => {
    const disciplinas = t.disciplinas.filter((d) => {
        const entra = Boolean(d.professor && d.carga);
        if (!entra) deFora.push({ turma: t.designacao, disciplina: d.nome, motivo: d.professor ? 'sem carga horária' : 'sem professor' });
        return entra;
      }).map((d) => {
        comAulas.add(d.professor);
        const { espaco = -1, tempos = null } = noEspaco.get(d.id) ?? {};
        return { id: d.id, nome: d.nome, sigla: d.sigla, carga: d.carga, cor: d.cor, fimDoDia: d.fimDoDia, extremos: d.extremos, oposto: Boolean(d.oposto), professor: indice.get(d.professor),
          espaco, noEspaco: espaco < 0 ? 0 : Math.min(tempos ?? d.carga, d.carga) };
      });
    const sabado = aulasAoSabado || t.turno === 'noite';
    return { id: t.id, designacao: t.designacao, sala: t.sala, turno: TURNOS.indexOf(t.turno), sabado,
      porDia: temposPorDia(disciplinas.reduce((n, d) => n + (d.oposto ? 0 : d.carga), 0), sabado), disciplinas };
  }).filter((t) => t.disciplinas.length);
  return {
    turmas: doProblema,
    professores: pessoas.map(({ id, nome }) => ({ id, nome })),
    espacos: espacos.map(({ id, nome, capacidade }) => ({ id, nome, capacidade })),
    livre: pessoas.map(({ fichas }) => DIAS.map((_, d) => (fichas.some((id) => indisponivel[id]?.includes(d + 1)) ? 0 : 1))),
    deFora,
    homonimos: pessoas.map(({ nome, fichas }) => ({ nome, fichas: fichas.filter((id) => comAulas.has(id)).length })).filter((p) => p.fichas > 1),
  };
}

/**
 * As causas que tornam o horário impossível, em português, para dizer antes de tentar. Vazio: vale a pena tentar.
 * @param {number[][]} [grelha]  a actual: as aulas postas à mão no período oposto não saem de lá
 */
export function diagnosticar({ turmas, professores, livre, espacos = [] }, grelha = null) {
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
    // Cada dia com aulas acaba numa disciplina que possa ficar no último tempo
    const noFim = t.disciplinas.reduce((n, d, k) => n + (d.oposto || d.fimDoDia === 'nunca' ? 0 : d.carga - fora(i, k)), 0);
    const minimo = Math.ceil(total / TEMPOS);
    if (noFim < minimo) {
      causas.push(`${t.designacao} tem aulas em ${plural(minimo, 'dia', 'dias')}, pelo menos, e ${noFim ? `só ${plural(noFim, 'tempo', 'tempos')}` : 'nenhum tempo'} de disciplinas que podem ficar no último tempo do dia. Mude as regras das disciplinas ou atribua professor às que faltam.`);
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
    const nunca = [0, 0, 0]; // dos tempos de cada turno, os que não podem ser o último do dia
    const quais = new Set();
    for (const [i, t] of turmas.entries()) {
      for (const [k, d] of t.disciplinas.entries()) {
        if (d.professor !== p) continue;
        const doOposto = d.oposto ? d.carga : fora(i, k);
        turnos[t.turno] += d.carga - doOposto;
        turnos[turnoOposto(t.turno)] += doOposto;
        if (t.sabado && !d.oposto) comSabado[t.turno] = true;
        if (d.fimDoDia === 'nunca' && !d.oposto) { nunca[t.turno] += d.carga - doOposto; quais.add(d.nome); }
      }
    }
    const uteis = livre[p].slice(0, SABADO).filter(Boolean).length;
    /** Porque é que estes tempos não cabem, com porDia tempos em cada dia; ou nada. */
    const naoCabe = (contas, porDia, de, nota) => {
      const cabem = (k) => (uteis + (comSabado[k] && livre[p][SABADO] ? 1 : 0)) * porDia;
      const cheio = contas.findIndex((c, k) => c > cabem(k));
      const total = contas.reduce((a, b) => a + b, 0);
      if (cheio >= 0) return `${prof.nome} tem ${contas[cheio]} tempos${de} no turno da ${NOMES_TURNOS[TURNOS[cheio]].toLowerCase()}, mas nos dias em que pode vir só cabem ${cabem(cheio)}${nota}.`;
      return total > (uteis * contas.filter(Boolean).length + (comSabado.some(Boolean) && livre[p][SABADO] ? 1 : 0)) * porDia
        ? `${prof.nome} tem ${total} tempos${de} por semana e não cabem nos dias em que pode vir${nota}.` : '';
    };
    // O 6.º tempo é sempre o último da turma: as disciplinas que lá não podem ficar só têm cinco por dia
    const causa = naoCabe(nunca, TEMPOS - 1, ` de ${emLista([...quais])}`, ', porque não podem ficar no último tempo do dia') || naoCabe(turnos, TEMPOS, '', '');
    if (causa) causas.push(causa);
  });
  espacos.forEach(({ nome, capacidade }, e) => {
    const turnos = [0, 0, 0], comSabado = [false, false, false];
    for (const [i, t] of turmas.entries()) {
      for (const [k, d] of t.disciplinas.entries()) {
        if (d.espaco !== e) continue;
        const doOposto = d.oposto ? d.noEspaco : Math.min(d.noEspaco, fora(i, k));
        turnos[t.turno] += d.noEspaco - doOposto;
        turnos[turnoOposto(t.turno)] += doOposto;
        if (t.sabado && !d.oposto) comSabado[t.turno] = true;
      }
    }
    const semana = SABADO * TEMPOS * capacidade, sabado = TEMPOS * capacidade;
    const leva = `${nome} leva ${plural(capacidade, 'turma', 'turmas')} de cada vez`;
    const conselho = 'Nos «Espaços da escola», ponha mais turmas ao mesmo tempo ou menos tempos por semana.';
    const cheio = turnos.findIndex((n, k) => n > semana + (comSabado[k] ? sabado : 0));
    const total = turnos.reduce((a, b) => a + b, 0);
    if (cheio >= 0) {
      causas.push(`${leva}: no período da ${NOMES_TURNOS[TURNOS[cheio]].toLowerCase()} cabem lá ${semana + (comSabado[cheio] ? sabado : 0)} tempos por semana e são precisos ${turnos[cheio]}. ${conselho}`);
    } else if (total > semana * turnos.filter(Boolean).length + (comSabado.some(Boolean) ? sabado : 0)) {
      causas.push(`${leva} e são precisos lá ${total} tempos por semana, mais do que cabem. ${conselho}`);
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

/** A aula deste lugar tem outra da mesma disciplina no tempo antes ou no tempo depois? */
function aoLado(g, l) {
  const h = l % TEMPOS;
  return (h > 0 && g[l - 1] === g[l]) || (h < TEMPOS - 1 && g[l + 1] === g[l]);
}

/**
 * Dos lugares de uma disciplina na semana de uma turma, os que são no espaço dela (RF132). Com menos tempos no espaço do que
 * a carga horária, são primeiro os pares de tempos seguidos, pela ordem da semana, e depois os sozinhos. É a regra da API
 * (EspacosHorario.lugaresNoEspaco); o gerador tem a mesma, mais rápida (resolver.js).
 */
export function lugaresNoEspaco(lugares, tempos) {
  if (tempos >= lugares.length) return lugares;
  const ordem = [...lugares].sort((a, b) => diaDe(a) - diaDe(b) || a - b);
  const pares = [], sozinhos = [];
  for (let i = 0; i < ordem.length; i += 1) {
    if (ordem[i + 1] === ordem[i] + 1 && diaDe(ordem[i]) === diaDe(ordem[i + 1])) { pares.push([ordem[i], ordem[i + 1]]); i += 1; } else sozinhos.push(ordem[i]);
  }
  const quantos = Math.min(pares.length, Math.floor(tempos / 2));
  return [...pares.slice(0, quantos).flat(), ...sozinhos, ...pares.slice(quantos).flat()].slice(0, tempos);
}

/** Os lugares da semana de uma turma em que ela está num espaço da escola: [{ espaco, lugar }]. */
export function lugaresEmEspacos(turma, g) {
  return turma.disciplinas.flatMap(({ espaco, noEspaco }, k) => (espaco >= 0
    ? lugaresNoEspaco(g.flatMap((x, l) => (x === k ? [l] : [])), noEspaco).map((lugar) => ({ espaco, lugar })) : []));
}

/**
 * Os espaços com mais turmas do que as que lá cabem, pela ordem dos espaços e da semana.
 * @returns {{ espaco: number, hora: number, turmas: number[] }[]}
 */
export function espacosCheios({ turmas, espacos = [] }, grelha) {
  if (!espacos.length) return [];
  const ocupacao = new Map();
  turmas.forEach((t, i) => {
    for (const { espaco, lugar } of lugaresEmEspacos(t, grelha[i])) {
      const chave = espaco * LUGARES * TURNOS.length + horaDe(t, lugar);
      ocupacao.set(chave, [...(ocupacao.get(chave) ?? []), i]);
    }
  });
  const horas = LUGARES * TURNOS.length;
  return [...ocupacao].map(([chave, quem]) => ({ espaco: Math.floor(chave / horas), hora: chave % horas, turmas: quem }))
    .filter((x) => x.turmas.length > espacos[x.espaco].capacidade).sort((a, b) => a.espaco - b.espaco || a.hora - b.hora);
}

/**
 * Conta o que a grelha cumpre, sem usar o gerador, para o confirmar.
 * isolados: tempos sozinhos que se podiam juntar a outro (com carga ímpar, um fica sempre sozinho e não conta).
 * diasVazios: dias sem aulas entre o primeiro e o último dia de um professor.
 * vaziosCedo: tempos vazios no fim de um dia de segunda a quinta (os que não ficaram para sexta-feira).
 * foraDoPeriodo: aulas de Educação Física no turno da turma, quando são no período oposto.
 * espacosCheios: horas em que um espaço da escola tem mais turmas do que as que lá cabem.
 * @returns {{ valido: boolean, choques, espacosCheios, foraDoPeriodo, indisponiveis, nuncaNoFim, evitarNoFim, maisDeDois, furosTurma, porCumprir, isolados, furos, dias, diasVazios, vaziosCedo, comAulas }}
 */
export function avaliar({ turmas, professores, livre, espacos }, grelha) {
  const r = { choques: 0, espacosCheios: espacosCheios({ turmas, espacos }, grelha).length, foraDoPeriodo: 0, indisponiveis: 0, nuncaNoFim: 0, evitarNoFim: 0, maisDeDois: 0, furosTurma: 0, porCumprir: 0, isolados: 0, furos: 0, dias: 0, diasVazios: 0, vaziosCedo: 0, comAulas: 0 };
  const ocupadas = professores.map(() => new Map());
  turmas.forEach((t, i) => {
    const g = grelha[i];
    t.disciplinas.forEach((d, k) => {
      r.porCumprir += Math.abs(d.carga - g.filter((x) => x === k).length);
      r.isolados += Math.max(0, g.filter((x, l) => x === k && !aoLado(g, l)).length - (d.carga % 2));
    });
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
      if (ultima === 'nunca') r.nuncaNoFim += 1;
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
  r.valido = !(r.choques || r.espacosCheios || r.foraDoPeriodo || r.indisponiveis || r.nuncaNoFim || r.maisDeDois || r.furosTurma || r.porCumprir);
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
