// Gerador do horário (RF119). Sem importações nem DOM: corre num Web Worker (trabalhador.js), para não prender a página.
//
// Cada turma tem 36 lugares: seis dias (segunda a sábado) de seis tempos; -1 é um lugar vazio. Começa-se com as aulas ao
// acaso e trocam-se dois lugares de uma turma de cada vez. Uma troca que piora o horário ainda se aceita no princípio e
// cada vez menos até ao fim (recozimento simulado), para não ficar preso na primeira solução razoável.
// As regras obrigatórias custam DURO; as preferências custam pouco. Quem confirma o resultado é avaliar() (problema.js).

const LUGARES = 36;
const DIAS = 6;
const TEMPOS = 6;
const TURNOS = 3;

/** Gerador de números ao acaso com semente (mulberry32), para os testes darem sempre o mesmo. */
function aleatorio(semente) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {{ nProfessores: number,
 *   turmas: { turno: number, sabado: boolean, disciplinas: { carga: number, professor: number, fimDoDia: string, extremos: boolean }[] }[],
 *   livre: number[][],        // livre[professor][dia] (0 a 5)
 *   fixas: number[][],        // fixas[turma][lugar]: a aula não sai dali
 *   base: number[][] | null,  // horário de partida (obrigatório com aulas fixas ou ao ajustar)
 *   ajustar: boolean,         // mexer no menor número de aulas possível, a partir da base
 *   pesos: { furo: number, dia: number, aluno: number }, passos: number, semente: number }} p
 * @returns {number[][]}  grelha[turma][lugar] = índice da disciplina na turma, ou -1
 */
export function resolver({ nProfessores, turmas, livre, fixas, base, ajustar, pesos, passos, semente }) {
  const acaso = aleatorio(semente);
  const DURO = ajustar ? 120 : 250;
  const MUDANCA = 12;
  const nT = turmas.length;
  const lugares = turmas.map((t) => (t.sabado ? LUGARES : LUGARES - TEMPOS));
  // Ao sábado todos os turnos têm aulas de manhã: a mesma hora para todos
  const hora = (t, l) => (l < 30 ? l + LUGARES * turmas[t].turno : l);
  const professor = (t, d) => (d < 0 ? -1 : turmas[t].disciplinas[d].professor);
  const ocupacao = Array.from({ length: nProfessores }, () => new Int8Array(LUGARES * TURNOS));

  const grelha = turmas.map((turma, t) => {
    if (ajustar) return base[t].slice();
    const g = Array(LUGARES).fill(-1);
    const porColocar = [];
    turma.disciplinas.forEach(({ carga }, d) => {
      let falta = carga;
      for (let l = 0; l < LUGARES; l += 1) if (fixas[t][l] && base[t][l] === d) { g[l] = d; falta -= 1; }
      while (falta-- > 0) porColocar.push(d);
    });
    const vagos = [];
    for (let l = 0; l < lugares[t]; l += 1) if (g[l] < 0 && !fixas[t][l]) vagos.push(l);
    for (let i = vagos.length - 1; i > 0; i -= 1) {
      const j = Math.floor(acaso() * (i + 1));
      const x = vagos[i]; vagos[i] = vagos[j]; vagos[j] = x;
    }
    porColocar.forEach((d, i) => { g[vagos[i]] = d; });
    return g;
  });
  grelha.forEach((g, t) => g.forEach((d, l) => { if (d >= 0) ocupacao[professor(t, d)][hora(t, l)] += 1; }));

  function custoProfessor(p) {
    if (p < 0) return 0;
    const o = ocupacao[p];
    let z = 0;
    for (let d = 0; d < DIAS; d += 1) {
      let vem = 0;
      for (let k = 0; k < TURNOS; k += 1) {
        let primeira = -1, ultima = -1, n = 0;
        for (let h = 0; h < TEMPOS; h += 1) {
          const c = o[k * LUGARES + d * TEMPOS + h];
          if (!c) continue;
          if (primeira < 0) primeira = h;
          ultima = h;
          n += 1;
          if (c > 1) z += DURO * (c - 1);
          if (!livre[p][d]) z += DURO * c;
        }
        if (n) { vem = 1; z += pesos.furo * (ultima - primeira + 1 - n) + (n > 5 ? 2 : 0); }
      }
      z += pesos.dia * vem;
    }
    return z;
  }

  function custoTurma(t) {
    const g = grelha[t];
    const { disciplinas, sabado } = turmas[t];
    let z = 0;
    for (let d = 0; d < DIAS; d += 1) {
      const o = d * TEMPOS;
      let ultima = -1, n = 0, pesadas = 0;
      for (let h = 0; h < TEMPOS; h += 1) if (g[o + h] >= 0) { ultima = h; n += 1; }
      if (!n) { if (d < 5 || sabado) z += 60; continue; }
      z += DURO * (ultima + 1 - n);             // furos dos alunos
      if (n < 4) z += 12 * (4 - n);             // dias muito curtos
      if (n === TEMPOS && sabado) z += 6;       // com sábado, dias mais leves
      for (let h = 0; h <= ultima; h += 1) {
        const m = g[o + h];
        if (m < 0) { pesadas = 0; continue; }
        const { fimDoDia, extremos } = disciplinas[m];
        if (fimDoDia !== 'livre') {
          const nunca = fimDoDia === 'nunca';
          if (h === ultima) z += nunca ? DURO : 25; else if (h === ultima - 1) z += nunca ? 4 : 2;
          pesadas += 1;
          if (pesadas > 2) z += 3 * pesos.aluno;
        } else pesadas = 0;
        if (extremos && h > 0 && h < ultima) z += pesos.aluno;
        let antes = 0, seguida = false;
        for (let j = 0; j < h; j += 1) if (g[o + j] === m) { antes += 1; seguida = j === h - 1; }
        if (antes === 1) z += (seguida ? 5 : 14) * pesos.aluno; else if (antes > 1) z += DURO;
      }
    }
    if (ajustar) for (let l = 0; l < LUGARES; l += 1) if (g[l] !== base[t][l]) z += MUDANCA;
    return z;
  }

  const cP = Array.from({ length: nProfessores }, (_, p) => custoProfessor(p));
  const cT = turmas.map((_, t) => custoTurma(t));
  let custo = [...cP, ...cT].reduce((a, b) => a + b, 0);
  let menor = custo;
  let melhor = grelha.map((g) => g.slice());
  const T0 = ajustar ? 9 : 45, T1 = 0.4;
  for (let i = 0; i < passos; i += 1) {
    const T = T0 * Math.pow(T1 / T0, i / passos);
    const t = Math.floor(acaso() * nT);
    const g = grelha[t];
    const a = Math.floor(acaso() * lugares[t]), b = Math.floor(acaso() * lugares[t]);
    const A = g[a], B = g[b];
    if (A === B || fixas[t][a] || fixas[t][b]) continue;
    const P = professor(t, A), Q = professor(t, B), ha = hora(t, a), hb = hora(t, b);
    g[a] = B; g[b] = A;
    if (P >= 0) { ocupacao[P][ha] -= 1; ocupacao[P][hb] += 1; }
    if (Q >= 0) { ocupacao[Q][hb] -= 1; ocupacao[Q][ha] += 1; }
    const nP = custoProfessor(P), nQ = P === Q ? 0 : custoProfessor(Q), nTurma = custoTurma(t);
    const dif = nP - (P < 0 ? 0 : cP[P]) + (P === Q || Q < 0 ? 0 : nQ - cP[Q]) + nTurma - cT[t];
    if (dif <= 0 || acaso() < Math.exp(-dif / T)) {
      if (P >= 0) cP[P] = nP;
      if (Q >= 0 && P !== Q) cP[Q] = nQ;
      cT[t] = nTurma;
      custo += dif;
      if (custo < menor - 1e-6) { menor = custo; melhor = grelha.map((x) => x.slice()); }
    } else {
      g[a] = A; g[b] = B;
      if (P >= 0) { ocupacao[P][ha] += 1; ocupacao[P][hb] -= 1; }
      if (Q >= 0) { ocupacao[Q][hb] += 1; ocupacao[Q][ha] -= 1; }
    }
  }
  return melhor;
}
