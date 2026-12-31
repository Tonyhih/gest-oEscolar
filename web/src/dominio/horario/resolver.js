// Gerador do horário (RF119). Sem importações nem DOM: corre num Web Worker (trabalhador.js), para não prender a página.
//
// Cada turma tem 36 lugares no seu turno: seis dias (segunda a sábado) de seis tempos; -1 é um lugar vazio. Mais 30, de
// segunda a sexta, no período oposto: para as disciplinas com «oposto» e para as aulas fixas que lá estiverem. Começa-se com as aulas ao
// acaso e troca-se de cada vez, numa turma, um tempo por outro, dois ou três tempos seguidos por outros
// tantos ou um dia por outro, ou vira-se ao contrário um pedaço de um dia.
// Uma troca que piora o horário ainda se aceita no princípio e cada vez menos até ao fim (recozimento simulado), para não
// ficar preso na primeira solução razoável.
// As regras obrigatórias custam DURO; as preferências custam menos, pela ordem dos pesos: os tempos seguidos da mesma
// disciplina (dois; com carga ímpar, uma vez três), poucos dias de cada professor, esses dias seguidos, e sem esperas. Quem confirma é avaliar() (problema.js).

const LUGARES = 36;
const TODOS = 66;
const DIAS = 6;
const TEMPOS = 6;
const TURNOS = 3;
const MAX_POR_DIA = 3; // de uma disciplina, em cada turma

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
 *   turmas: { turno: number, sabado: boolean, intervalo: number, porDia: number[], disciplinas: { carga: number, professor: number, fimDoDia: string, extremos: boolean, oposto?: boolean }[] }[],
 *                              // porDia: quantos tempos convém ter em cada dia (temposPorDia, em problema.js)
 *                              // intervalo: depois de que tempo é o intervalo grande
 *   livre: number[][],        // livre[professor][dia] (0 a 5)
 *   fixas: number[][],        // fixas[turma][lugar]: a aula não sai dali
 *   base: number[][] | null,  // horário de partida (obrigatório com aulas fixas ou ao ajustar)
 *   ajustar: boolean,         // mexer no menor número de aulas possível, a partir da base
 *   pesos: { par: number, dia: number, quebra: number, furo: number, aluno: number }, passos: number, semente: number }} p
 * @returns {number[][]}  grelha[turma][lugar] = índice da disciplina na turma, ou -1 (66 lugares)
 */
export function resolver({ nProfessores, turmas, livre, fixas, base, ajustar, pesos: pedidos, passos, semente }) {
  const acaso = aleatorio(semente);
  const inteiro = (n) => Math.floor(acaso() * n);
  const DURO = ajustar ? 1000 : 800; // ao ajustar, tem de valer mais do que muitas mudanças juntas
  // Ao ajustar, mudar uma aula de lugar custa mais do que as preferências: só se mexe no que a regra nova obriga
  const MUDANCA = 60, FORCA = ajustar ? 0.25 : 1;
  const { par, dia, quebra, furo, aluno } = pedidos;
  // Um tempo a mais ou a menos do que convém ao dia: os tempos vazios ficam no fim de sexta-feira, depois no de quinta. Vale
  // mais do que os dias dos professores, e o dobro de segunda a quarta e ao sábado
  const BORLA = 40 * FORCA;
  // Três tempos seguidos com o intervalo grande no meio: evita-se, mas não à custa dos dias dos professores
  const CORTE = 40 * FORCA;
  const pesos = { par: par * FORCA, dia: dia * FORCA, quebra: quebra * FORCA, furo: furo * FORCA, aluno: aluno * FORCA };
  const nT = turmas.length;
  const nDias = turmas.map((t) => (t.sabado ? DIAS : DIAS - 1));
  // Ao sábado todos os turnos têm aulas de manhã: a mesma hora para todos
  const opostos = turmas.map((t) => (t.turno === 0 ? 1 : 0));
  const hora = (t, l) => (l < 30 ? l + LUGARES * turmas[t].turno : l < LUGARES ? l : l - LUGARES + LUGARES * opostos[t]);
  const temOposto = turmas.map((t) => t.disciplinas.some((d) => d.oposto));
  const professor = (t, d) => (d < 0 ? -1 : turmas[t].disciplinas[d].professor);
  const ocupacao = Array.from({ length: nProfessores }, () => new Int8Array(LUGARES * TURNOS));

  const grelha = turmas.map((turma, t) => {
    if (ajustar) return Array.from({ length: TODOS }, (_, l) => base[t][l] ?? -1);
    const g = Array(TODOS).fill(-1);
    const porColocar = [], porColocarFora = [];
    turma.disciplinas.forEach(({ carga, oposto }, d) => {
      let falta = carga;
      for (let l = 0; l < TODOS; l += 1) if (fixas[t][l] && base[t][l] === d) { g[l] = d; falta -= 1; }
      while (falta-- > 0) (oposto ? porColocarFora : porColocar).push(d);
    });
    const colocar = (aulas, de, ate) => {
      const vagos = [];
      for (let l = de; l < ate; l += 1) if (g[l] < 0 && !fixas[t][l]) vagos.push(l);
      for (let i = vagos.length - 1; i > 0; i -= 1) {
        const j = inteiro(i + 1);
        const x = vagos[i]; vagos[i] = vagos[j]; vagos[j] = x;
      }
      aulas.forEach((d, i) => { g[vagos[i]] = d; });
    };
    colocar(porColocar, 0, nDias[t] * TEMPOS);
    if (porColocarFora.length) colocar(porColocarFora, LUGARES, TODOS);
    return g;
  });
  grelha.forEach((g, t) => g.forEach((d, l) => { if (d >= 0) ocupacao[professor(t, d)][hora(t, l)] += 1; }));

  function custoProfessor(p) {
    const o = ocupacao[p];
    let z = 0, primeiroDia = -1, ultimoDia = -1, dias = 0;
    for (let d = 0; d < DIAS; d += 1) {
      let doDia = 0;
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
        if (n) { doDia += n; z += pesos.furo * (ultima - primeira + 1 - n); }
      }
      if (!doDia) continue;
      if (primeiroDia < 0) primeiroDia = d;
      ultimoDia = d;
      dias += 1;
      // Um dia com poucas aulas custa um pouco mais: ajuda a esvaziá-lo de vez
      z += pesos.dia * (1 + 1 / (doDia + 1));
    }
    if (dias) z += pesos.quebra * (ultimoDia - primeiroDia + 1 - dias);
    return z;
  }

  const nMax = Math.max(1, ...turmas.map((t) => t.disciplinas.length));
  const sos = new Int8Array(nMax), tres = new Int8Array(nMax), dia1 = new Int8Array(nMax);
  function custoTurma(t) {
    const g = grelha[t];
    const { disciplinas, porDia, intervalo } = turmas[t];
    let z = 0;
    // No período oposto: qualquer tempo serve, de preferência perto do turno da turma, para não vir à escola duas vezes
    const fora = (d, m) => { let n = 0; if (d < 5) for (let h = 0; h < TEMPOS; h += 1) if (g[LUGARES + d * TEMPOS + h] === m) n += 1; return n; };
    sos.fill(0); tres.fill(0); dia1.fill(-9);
    for (let d = 0; d < DIAS; d += 1) {
      const o = d * TEMPOS;
      let ultima = -1, n = 0, pesadas = 0;
      for (let h = 0; h < TEMPOS; h += 1) if (g[o + h] >= 0) { ultima = h; n += 1; }
      z += (d === 3 || d === 4 ? BORLA : 2 * BORLA) * Math.abs(n - porDia[d]);
      // Quando não dá para ser como convém, antes na quinta do que na segunda
      if (d < 4) z += 0.1 * BORLA * (4 - d) * (TEMPOS - n);
      if (!n) continue;
      z += DURO * (ultima + 1 - n);             // furos dos alunos
      for (let h = 0; h <= ultima; h += 1) {
        const m = g[o + h];
        if (m < 0) { pesadas = 0; continue; }
        const { fimDoDia, extremos } = disciplinas[m];
        if (fimDoDia !== 'livre') {
          const nunca = fimDoDia === 'nunca';
          if (h === ultima) z += nunca ? DURO : 60;
          pesadas += 1;
          if (pesadas > 4) z += 3 * pesos.aluno;
        } else pesadas = 0;
        const seguida = h > 0 && g[o + h - 1] === m;
        if (extremos && h > 0 && h < ultima && !seguida && g[o + h + 1] !== m) z += pesos.aluno;
        if (!seguida) {
          let bloco = 1;
          while (h + bloco < TEMPOS && g[o + h + bloco] === m) bloco += 1;
          if (bloco === 1) sos[m] += 1;
          else if (bloco === 3) { tres[m] += 1; if (h < intervalo && intervalo < h + 3) z += CORTE; }
        }
        let antes = 0;
        for (let j = 0; j < h; j += 1) if (g[o + j] === m) antes += 1;
        if (antes >= MAX_POR_DIA) z += DURO;
        else if (!antes) { if (d - dia1[m] === 1) z += 2 * pesos.aluno; dia1[m] = d; } // a mesma disciplina em dias seguidos
      }
    }
    for (let l = LUGARES; l < TODOS; l += 1) {
      const m = g[l];
      if (m < 0) continue;
      const h = l % TEMPOS;
      if (!(h > 0 && g[l - 1] === m)) {
        let bloco = 1;
        while (h + bloco < TEMPOS && g[l + bloco] === m) bloco += 1;
        if (bloco === 1) sos[m] += 1; else if (bloco === 3) tres[m] += 1;
      }
      z += 2 * (turmas[t].turno === 1 ? TEMPOS - 1 - h : h);
      const d = Math.floor((l - LUGARES) / TEMPOS);
      let noTurno = 0;
      for (let j = 0; j < TEMPOS; j += 1) if (g[d * TEMPOS + j] === m) noTurno += 1;
      if (noTurno + fora(d, m) > MAX_POR_DIA) z += DURO;
    }
    for (let m = 0; m < disciplinas.length; m += 1) {
      const { carga } = disciplinas[m];
      z += pesos.par * Math.max(0, sos[m] - (carga === 1 ? 1 : 0)) + 0.5 * pesos.par * Math.max(0, tres[m] - (carga > 1 ? carga % 2 : 0));
    }
    if (ajustar) for (let l = 0; l < TODOS; l += 1) if (g[l] !== (base[t][l] ?? -1)) z += MUDANCA;
    return z;
  }

  const cP = Array.from({ length: nProfessores }, (_, p) => custoProfessor(p));
  const cT = turmas.map((_, t) => custoTurma(t));
  let custo = [...cP, ...cT].reduce((a, b) => a + b, 0);
  let menor = custo;
  let melhor = grelha.map((g) => g.slice());

  // A troca em curso: os lugares de um lado e do outro, e os professores em que mexe
  const la = new Int8Array(TEMPOS), lb = new Int8Array(TEMPOS);
  const mexidos = new Int32Array(2 * TEMPOS), novos = new Float64Array(2 * TEMPOS);
  const visto = new Int32Array(nProfessores);
  let nTroca = 0, nMexidos = 0, volta = 0;
  function juntar(t, a, b) {
    const A = grelha[t][a], B = grelha[t][b];
    if (A === B) return true;
    if (fixas[t][a] || fixas[t][b]) return false;
    la[nTroca] = a; lb[nTroca] = b; nTroca += 1;
    return true;
  }
  function trocar(t) {
    const g = grelha[t];
    for (let i = 0; i < nTroca; i += 1) {
      const a = la[i], b = lb[i], A = g[a], B = g[b], P = professor(t, A), Q = professor(t, B);
      g[a] = B; g[b] = A;
      if (P >= 0) { ocupacao[P][hora(t, a)] -= 1; ocupacao[P][hora(t, b)] += 1; if (visto[P] !== volta) { visto[P] = volta; mexidos[nMexidos] = P; nMexidos += 1; } }
      if (Q >= 0) { ocupacao[Q][hora(t, b)] -= 1; ocupacao[Q][hora(t, a)] += 1; if (visto[Q] !== volta) { visto[Q] = volta; mexidos[nMexidos] = Q; nMexidos += 1; } }
    }
  }

  const T0 = ajustar ? 30 : 60, T1 = ajustar ? 1 : 2;
  for (let i = 0; i < passos; i += 1) {
    const T = T0 * Math.pow(T1 / T0, i / passos);
    const t = inteiro(nT);
    nTroca = 0; nMexidos = 0; volta += 1;
    // Uma em cada oito trocas é no período oposto, se a turma lá tiver aulas; nunca se troca de um período para o outro
    const la0 = temOposto[t] && acaso() < 0.125 ? LUGARES : 0;
    const quantos = la0 ? 5 : nDias[t];
    const da = la0 + inteiro(quantos) * TEMPOS, db = la0 + inteiro(quantos) * TEMPOS;
    const sorte = acaso();
    let pode = true;
    if (sorte < 0.25) {
      pode = juntar(t, da + inteiro(TEMPOS), db + inteiro(TEMPOS));
    } else if (sorte < 0.4) {
      // Vira ao contrário um pedaço do dia: um bloco de três troca com um de dois sem se partir nenhum
      const i = inteiro(TEMPOS - 1), j = i + 1 + inteiro(TEMPOS - 1 - i);
      for (let a = i, b = j; pode && a < b; a += 1, b -= 1) pode = juntar(t, da + a, da + b);
    } else if (sorte < 0.92) {
      const n = sorte < 0.65 ? 2 : 3;
      const a = da + inteiro(TEMPOS - n + 1), b = db + inteiro(TEMPOS - n + 1);
      pode = Math.abs(a - b) >= n;
      for (let h = 0; pode && h < n; h += 1) pode = juntar(t, a + h, b + h);
    } else if (da !== db) {
      for (let h = 0; pode && h < TEMPOS; h += 1) pode = juntar(t, da + h, db + h);
    }
    if (!pode || !nTroca) continue;
    trocar(t);
    const nTurma = custoTurma(t);
    let dif = nTurma - cT[t];
    for (let j = 0; j < nMexidos; j += 1) { const p = mexidos[j]; novos[j] = custoProfessor(p); dif += novos[j] - cP[p]; }
    if (dif <= 0 || acaso() < Math.exp(-dif / T)) {
      for (let j = 0; j < nMexidos; j += 1) cP[mexidos[j]] = novos[j];
      cT[t] = nTurma;
      custo += dif;
      if (custo < menor - 1e-6) { menor = custo; melhor = grelha.map((x) => x.slice()); }
    } else trocar(t); // desfazer é trocar outra vez
  }
  return melhor;
}
