// Gerador do horário (RF119). Sem importações nem DOM: corre num Web Worker (trabalhador.js), para não prender a página.
//
// Cada turma tem 36 lugares no seu turno: seis dias (segunda a sábado) de seis tempos; -1 é um lugar vazio. Mais 30, de
// segunda a sexta, no período oposto: para as disciplinas com «oposto» e para as aulas fixas que lá estiverem. Começa-se com as aulas ao
// acaso e troca-se de cada vez, numa turma, um tempo por outro, dois tempos seguidos por outros dois ou um dia por outro.
// Uma troca que piora o horário ainda se aceita no princípio e cada vez menos até ao fim (recozimento simulado), para não
// ficar preso na primeira solução razoável.
// As regras obrigatórias, com as turmas que cabem em cada espaço da escola (RF132), custam DURO; as preferências custam menos, pela ordem dos pesos: dois tempos seguidos da mesma
// disciplina, poucos dias de cada professor, esses dias seguidos, e sem esperas. Quem confirma é avaliar() (problema.js).
//
// Uma escola de 100 turmas precisa de dezenas de milhões de trocas (RF129). Por isso cada troca só refaz a conta do que
// mudou: os dois dias da turma e os professores dessas aulas. As tabelas estão em vectores seguidos, sem listas de listas.

const LUGARES = 36;
const TODOS = 66;
const DIAS = 6;
const TEMPOS = 6;
const TURNOS = 3;
const HORAS = LUGARES * TURNOS;
const BLOCOS = DIAS * TURNOS; // os blocos da semana de um professor: um dia num turno
const MAX_POR_DIA = 2; // de uma disciplina, em cada turma, com os dois períodos juntos
const AVISOS = 100; // quantas vezes se diz o avanço, do princípio ao fim

/** Por conjunto de tempos ocupados de um bloco (6 bits): quantos são, e quantos vazios têm pelo meio. */
const OCUPADOS = new Uint8Array(64), FUROS = new Uint8Array(64);
for (let m = 1; m < 64; m += 1) {
  OCUPADOS[m] = OCUPADOS[m >> 1] + (m & 1);
  FUROS[m] = 32 - Math.clz32(m) - Math.log2(m & -m) - OCUPADOS[m];
}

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
 *   turmas: { turno: number, sabado: boolean, porDia: number[], disciplinas: { carga: number, professor: number, fimDoDia: string, extremos: boolean, oposto?: boolean,
 *     espaco?: number, noEspaco?: number }[] }[],   // espaco: índice em espacos, ou -1; noEspaco: quantos dos tempos são lá
 *                              // porDia: quantos tempos convém ter em cada dia (temposPorDia, em problema.js)
 *   espacos?: number[],       // por espaço da escola, quantas turmas lá cabem ao mesmo tempo (RF132)
 *   livre: number[][],        // livre[professor][dia] (0 a 5)
 *   fixas: number[][],        // fixas[turma][lugar]: a aula não sai dali
 *   base: number[][] | null,  // horário de partida (obrigatório com aulas fixas ou ao ajustar)
 *   ajustar: boolean,         // mexer no menor número de aulas possível, a partir da base
 *   partida?: number[][] | null,  // continuar a partir deste horário, em vez de começar com as aulas ao acaso
 *   calor?: number,           // quanto se aceita piorar no princípio: 80 de raiz. Com menos, os tempos sozinhos ficam presos numa escola grande
 *   pesos: { par: number, dia: number, quebra: number, furo: number, aluno: number }, passos: number, semente: number }} p
 * @param {(avanco: { feito: number, calor: number, grelha: number[][] }) => void} [aoAvancar]  feito: de 0 a 1
 * @returns {number[][]}  grelha[turma][lugar] = índice da disciplina na turma, ou -1 (66 lugares)
 */
export function resolver({ nProfessores, turmas, espacos = [], livre, fixas, base, ajustar, partida = null, calor = ajustar ? 30 : 80, pesos: pedidos, passos, semente }, aoAvancar = null) {
  const acaso = aleatorio(semente);
  const inteiro = (n) => Math.floor(acaso() * n);
  const DURO = 1200; // tem de valer mais do que várias preferências ou mudanças juntas: nunca um choque para encher uma segunda-feira
  // Ao ajustar, mudar uma aula de lugar custa mais do que as preferências: só se mexe no que a regra nova obriga
  const MUDANCA = 60, FORCA = ajustar ? 0.25 : 1;
  const [PAR, DIA, QUEBRA, FURO, ALUNO] = ['par', 'dia', 'quebra', 'furo', 'aluno'].map((k) => pedidos[k] * FORCA);
  // Um tempo a mais ou a menos do que convém ao dia: os tempos vazios ficam no fim de sexta-feira, depois no de quinta. Vale
  // mais do que os dias dos professores; de segunda a quarta e ao sábado, mais do que tudo o que não é obrigatório
  const BORLA = 60 * FORCA, CEDO = 4 * BORLA;
  const nT = turmas.length;
  const nDias = turmas.map((t) => (t.sabado ? DIAS : DIAS - 1));
  const porDia = Int8Array.from({ length: nT * DIAS }, (_, i) => turmas[Math.floor(i / DIAS)].porDia[i % DIAS]);

  // ------------------------------------------------------------------ os dados, em vectores
  const nMax = Math.max(1, ...turmas.map((t) => t.disciplinas.length));
  const professor = new Int32Array(nT * nMax), fim = new Uint8Array(nT * nMax), extremos = new Uint8Array(nT * nMax), impar = new Uint8Array(nT * nMax);
  const espacoDe = new Int8Array(nT * nMax).fill(-1), noEspaco = new Uint8Array(nT * nMax), emParte = new Uint8Array(nT * nMax);
  const hora = new Uint8Array(nT * TODOS);
  const fixa = new Uint8Array(nT * TODOS);
  turmas.forEach((turma, t) => {
    turma.disciplinas.forEach((d, k) => {
      const i = t * nMax + k;
      professor[i] = d.professor;
      fim[i] = ['livre', 'evitar', 'nunca'].indexOf(d.fimDoDia);
      extremos[i] = d.extremos ? 1 : 0;
      impar[i] = d.carga % 2;
      if (d.espaco >= 0) { espacoDe[i] = d.espaco; noEspaco[i] = d.noEspaco; emParte[i] = d.noEspaco < d.carga ? 1 : 0; }
    });
    const oposto = turma.turno === 0 ? 1 : 0;
    for (let l = 0; l < TODOS; l += 1) {
      // Ao sábado todos os turnos têm aulas de manhã: a mesma hora para todos
      hora[t * TODOS + l] = l < 30 ? l + LUGARES * turma.turno : l < LUGARES ? l : l - LUGARES + LUGARES * oposto;
      fixa[t * TODOS + l] = fixas[t][l] ? 1 : 0;
    }
  });
  const pode = Uint8Array.from({ length: nProfessores * DIAS }, (_, i) => livre[Math.floor(i / DIAS)][i % DIAS]);
  // O que custa um dia de um professor: com poucas aulas custa um pouco mais, para ajudar a esvaziá-lo de vez
  const custoDoDia = Float64Array.from({ length: TEMPOS * TURNOS + 1 }, (_, n) => (n ? DIA * (1 + 1 / (n + 1)) : 0));

  // ------------------------------------------------------------------ o horário de partida
  const grelha = new Int8Array(nT * TODOS).fill(-1); // turma × 66 lugares
  turmas.forEach((turma, t) => {
    const g = grelha.subarray(t * TODOS, (t + 1) * TODOS);
    const feita = ajustar ? base : partida;
    if (feita) { for (let l = 0; l < TODOS; l += 1) g[l] = feita[t][l] ?? -1; return; }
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
      aulas.slice(0, vagos.length).forEach((d, i) => { g[vagos[i]] = d; });
    };
    colocar(porColocar, 0, nDias[t] * TEMPOS);
    if (porColocarFora.length) colocar(porColocarFora, LUGARES, TODOS);
  });
  const emListas = (x) => turmas.map((_, t) => Array.from(x.subarray(t * TODOS, (t + 1) * TODOS)));
  // As turmas em que se pode mexer: uma turma trancada tem os lugares todos fixos
  const comTrocas = turmas.map((_, t) => t).filter((t) => fixas[t].some((f, l) => !f && (l < nDias[t] * TEMPOS || l >= LUGARES)));
  const temFora = turmas.map((_, t) => grelha.subarray(t * TODOS + LUGARES, (t + 1) * TODOS).some((k) => k >= 0));
  const temOposto = turmas.map((t) => t.disciplinas.some((d) => d.oposto));

  // ------------------------------------------------------------------ os professores
  const vezes = new Int8Array(nProfessores * HORAS);       // quantas aulas tem a cada hora
  const ocupado = new Uint8Array(nProfessores * BLOCOS);   // os tempos ocupados de cada bloco, em bits
  const aMais = new Int16Array(nProfessores * DIAS);       // aulas à mesma hora que outra, em cada dia
  function por(p, h) {
    const i = p * HORAS + h;
    const bloco = Math.floor(h / TEMPOS);
    if (vezes[i]) aMais[p * DIAS + (bloco % DIAS)] += 1; else ocupado[p * BLOCOS + bloco] |= 1 << (h % TEMPOS);
    vezes[i] += 1;
  }
  function tirar(p, h) {
    const i = p * HORAS + h;
    const bloco = Math.floor(h / TEMPOS);
    vezes[i] -= 1;
    if (vezes[i]) aMais[p * DIAS + (bloco % DIAS)] -= 1; else ocupado[p * BLOCOS + bloco] &= ~(1 << (h % TEMPOS));
  }
  function custoProfessor(p) {
    const o = p * BLOCOS;
    let z = 0, primeiro = -1, ultimo = -1, dias = 0;
    for (let d = 0; d < DIAS; d += 1) {
      const a = ocupado[o + d], b = ocupado[o + DIAS + d], c = ocupado[o + 2 * DIAS + d];
      if (!(a | b | c)) continue;
      const n = OCUPADOS[a] + OCUPADOS[b] + OCUPADOS[c];
      const mais = aMais[p * DIAS + d];
      z += custoDoDia[n] + FURO * (FUROS[a] + FUROS[b] + FUROS[c]) + DURO * mais;
      if (!pode[p * DIAS + d]) z += DURO * (n + mais);
      if (primeiro < 0) primeiro = d;
      ultimo = d;
      dias += 1;
    }
    return dias ? z + QUEBRA * (ultimo - primeiro + 1 - dias) : z;
  }

  // ------------------------------------------------------------------ os espaços da escola (RF132)
  const uso = new Int16Array(espacos.length * HORAS); // quantas turmas estão em cada espaço, a cada hora
  let demais = 0;                                     // as turmas a mais do que as que lá cabem, em todas as horas
  function entrar(e, h) { const i = e * HORAS + h; if (uso[i] >= espacos[e]) demais += 1; uso[i] += 1; }
  function sair(e, h) { const i = e * HORAS + h; uso[i] -= 1; if (uso[i] >= espacos[e]) demais -= 1; }
  /**
   * Põe ou tira do espaço as aulas de uma disciplina que só lá tem parte dos tempos: primeiro os pares de tempos seguidos,
   * pela ordem da semana, e depois os sozinhos (como lugaresNoEspaco, em problema.js). Mudar uma aula pode mudar quais são.
   */
  const noDia = new Uint8Array(nT * nMax * DIAS); // quantas aulas destas há em cada dia: os outros saltam-se
  const diaDaHora = (h) => Math.floor((h % LUGARES) / TEMPOS);
  const inicios = new Int32Array(TEMPOS * 2), sos = new Int32Array(TEMPOS * 2);
  function contarEmParte(t, m, fazer) {
    const o = t * TODOS, i = t * nMax + m, e = espacoDe[i];
    let nPares = 0, nSos = 0;
    for (let d = 0; d < DIAS; d += 1) {
      if (!noDia[i * DIAS + d]) continue;
      for (let f = o + d * TEMPOS, vez = 0; vez < (d < DIAS - 1 ? 2 : 1); vez += 1, f += LUGARES) {
        for (let h = 0; h < TEMPOS; h += 1) {
          if (grelha[f + h] !== m) continue;
          if (h < TEMPOS - 1 && grelha[f + h + 1] === m) { inicios[nPares] = f + h; nPares += 1; h += 1; } else { sos[nSos] = f + h; nSos += 1; }
        }
      }
    }
    let falta = noEspaco[i];
    const inteiros = Math.min(nPares, falta >> 1);
    for (let j = 0; j < inteiros; j += 1) { fazer(e, hora[inicios[j]]); fazer(e, hora[inicios[j] + 1]); falta -= 2; }
    for (let j = 0; j < nSos && falta; j += 1) { fazer(e, hora[sos[j]]); falta -= 1; }
    for (let j = inteiros; j < nPares && falta; j += 1) {
      fazer(e, hora[inicios[j]]); falta -= 1;
      if (falta) { fazer(e, hora[inicios[j] + 1]); falta -= 1; }
    }
  }

  // ------------------------------------------------------------------ as turmas
  const sozinhos = new Int16Array(nT * nMax);  // tempos sozinhos de cada disciplina na semana
  const nosDias = new Uint8Array(nT * nMax);   // os dias em que a disciplina tem aulas no turno, em bits
  /** Tira um dia da turma da conta dos tempos sozinhos e dos dias das disciplinas. */
  function descontarDia(t, d) {
    const o = t * TODOS + d * TEMPOS, k = t * nMax;
    const sai = ~(1 << d);
    for (let h = 0; h < TEMPOS; h += 1) {
      const m = grelha[o + h];
      if (m < 0) continue;
      nosDias[k + m] &= sai;
      if ((h === 0 || grelha[o + h - 1] !== m) && (h === TEMPOS - 1 || grelha[o + h + 1] !== m)) sozinhos[k + m] -= 1;
    }
    if (!temFora[t] || d === DIAS - 1) return;
    for (let h = 0, f = o + LUGARES; h < TEMPOS; h += 1) {
      const m = grelha[f + h];
      if (m >= 0 && (h === 0 || grelha[f + h - 1] !== m) && (h === TEMPOS - 1 || grelha[f + h + 1] !== m)) sozinhos[k + m] -= 1;
    }
  }
  /** Junta um dia da turma a essa conta, e devolve o que o dia custa por si: o turno e o período oposto juntos. */
  function contarDia(t, d) {
    const o = t * TODOS + d * TEMPOS, k = t * nMax;
    let z = 0, ultima = -1, n = 0, pesadas = 0;
    for (let h = 0; h < TEMPOS; h += 1) if (grelha[o + h] >= 0) { ultima = h; n += 1; }
    z += (d === 3 || d === 4 ? BORLA : CEDO) * Math.abs(n - porDia[t * DIAS + d]);
    // Quando não dá para ser como convém, antes na quinta do que na segunda
    if (d < 4) z += 0.1 * BORLA * (4 - d) * (TEMPOS - n);
    z += DURO * (ultima + 1 - n);             // furos dos alunos
    for (let h = 0; h <= ultima; h += 1) {
      const m = grelha[o + h];
      if (m < 0) { pesadas = 0; continue; }
      if (fim[k + m]) {
        if (h === ultima) z += fim[k + m] === 2 ? DURO : 60;
        pesadas += 1;
        if (pesadas > 4) z += 3 * ALUNO;
      } else pesadas = 0;
      if ((h === 0 || grelha[o + h - 1] !== m) && (h === TEMPOS - 1 || grelha[o + h + 1] !== m)) {
        sozinhos[k + m] += 1;
        if (extremos[k + m] && h > 0 && h < ultima) z += ALUNO;
      }
      if (nosDias[k + m] & (1 << d)) {          // já lá estava: serão mais de dois?
        let antes = 0;
        for (let j = 0; j < h; j += 1) if (grelha[o + j] === m) antes += 1;
        if (antes >= MAX_POR_DIA) z += DURO;
      } else nosDias[k + m] |= 1 << d;
    }
    // No período oposto: qualquer tempo serve, de preferência perto do turno da turma, para não vir à escola duas vezes
    if (temFora[t] && d < DIAS - 1) {
      const f = o + LUGARES;
      for (let h = 0; h < TEMPOS; h += 1) {
        const m = grelha[f + h];
        if (m < 0) continue;
        if ((h === 0 || grelha[f + h - 1] !== m) && (h === TEMPOS - 1 || grelha[f + h + 1] !== m)) sozinhos[k + m] += 1;
        z += 2 * (turmas[t].turno === 1 ? TEMPOS - 1 - h : h);
        let noDia = 0;
        for (let j = 0; j < TEMPOS; j += 1) noDia += (grelha[o + j] === m ? 1 : 0) + (grelha[f + j] === m ? 1 : 0);
        if (noDia > MAX_POR_DIA) z += DURO;
      }
    }
    if (ajustar) {
      for (let h = 0; h < TEMPOS; h += 1) {
        if (grelha[o + h] !== (base[t][d * TEMPOS + h] ?? -1)) z += MUDANCA;
        if (d < DIAS - 1 && grelha[o + LUGARES + h] !== (base[t][LUGARES + d * TEMPOS + h] ?? -1)) z += MUDANCA;
      }
    }
    return z;
  }
  /** O que custa uma disciplina na semana da turma: tempos sozinhos que se podiam juntar, e a mesma disciplina em dias seguidos. */
  function custoDisciplina(i) {
    const s = sozinhos[i] - impar[i];
    return (s > 0 ? PAR * s : 0) + 2 * ALUNO * OCUPADOS[nosDias[i] & (nosDias[i] >> 1)];
  }

  // ------------------------------------------------------------------ o custo de partida
  for (let t = 0; t < nT; t += 1) for (let l = 0; l < TODOS; l += 1) { const m = grelha[t * TODOS + l]; if (m >= 0) por(professor[t * nMax + m], hora[t * TODOS + l]); }
  if (espacos.length) {
    for (let t = 0; t < nT; t += 1) {
      for (let l = 0; l < TODOS; l += 1) {
        const m = grelha[t * TODOS + l], i = t * nMax + m, h = hora[t * TODOS + l];
        if (m < 0 || espacoDe[i] < 0) continue;
        if (emParte[i]) noDia[i * DIAS + diaDaHora(h)] += 1; else entrar(espacoDe[i], h);
      }
      for (let m = 0; m < turmas[t].disciplinas.length; m += 1) if (emParte[t * nMax + m]) contarEmParte(t, m, entrar);
    }
  }
  const cP = Float64Array.from({ length: nProfessores }, (_, p) => custoProfessor(p));
  const cDia = new Float64Array(nT * DIAS);
  for (let t = 0; t < nT; t += 1) for (let d = 0; d < DIAS; d += 1) cDia[t * DIAS + d] = contarDia(t, d);
  let custo = 0; // sem o dos espaços, que muda de peso pelo caminho
  let menor = DURO * demais;
  const melhor = grelha.slice();
  if (!comTrocas.length) return emListas(melhor);

  // ------------------------------------------------------------------ a troca em curso: os lugares de um lado e do outro, e os professores em que mexe
  const la = new Int32Array(TEMPOS), lb = new Int32Array(TEMPOS);
  const mexidos = new Int32Array(2 * TEMPOS), novos = new Float64Array(2 * TEMPOS);
  const visto = new Int32Array(nProfessores);
  const disciplinas = new Int32Array(4 * TEMPOS), vista = new Int32Array(nT * nMax);
  const sozinhosAntes = new Int16Array(4 * TEMPOS), diasAntes = new Uint8Array(4 * TEMPOS);
  let nTroca = 0, nMexidos = 0, nDisciplinas = 0, volta = 0;
  function juntar(a, b) {
    if (grelha[a] === grelha[b]) return true;
    if (fixa[a] || fixa[b]) return false;
    la[nTroca] = a; lb[nTroca] = b; nTroca += 1;
    return true;
  }
  function mexe(p) { if (visto[p] !== volta) { visto[p] = volta; mexidos[nMexidos] = p; nMexidos += 1; } }
  function trocar(k) {
    for (let i = 0; i < nTroca; i += 1) {
      const a = la[i], b = lb[i], A = grelha[a], B = grelha[b];
      grelha[a] = B; grelha[b] = A;
      if (A >= 0) { const p = professor[k + A]; tirar(p, hora[a]); por(p, hora[b]); mexe(p); mudarDeHora(k + A, hora[a], hora[b]); }
      if (B >= 0) { const p = professor[k + B]; tirar(p, hora[b]); por(p, hora[a]); mexe(p); mudarDeHora(k + B, hora[b], hora[a]); }
    }
  }
  function mudarDeHora(i, de, para) {
    if (espacoDe[i] < 0) return;
    if (emParte[i]) { noDia[i * DIAS + diaDaHora(de)] -= 1; noDia[i * DIAS + diaDaHora(para)] += 1; } else { sair(espacoDe[i], de); entrar(espacoDe[i], para); }
  }
  /** As disciplinas da troca que só têm parte dos tempos num espaço: essas contam-se de novo antes e depois dela. */
  const partidas = new Int32Array(2 * TEMPOS);
  let nPartidas = 0;
  function verPartidas(k) {
    nPartidas = 0;
    for (let i = 0; i < 2 * nTroca; i += 1) {
      const m = grelha[i < nTroca ? la[i] : lb[i - nTroca]];
      if (m < 0 || !emParte[k + m]) continue;
      let ja = false;
      for (let j = 0; j < nPartidas; j += 1) if (partidas[j] === m) ja = true;
      if (!ja) { partidas[nPartidas] = m; nPartidas += 1; }
    }
  }
  /** Faz a troca com a conta dos espaços certa: a mesma função serve para a desfazer. */
  function trocarNaTurma(t, k) {
    for (let j = 0; j < nPartidas; j += 1) contarEmParte(t, partidas[j], sair);
    trocar(k);
    for (let j = 0; j < nPartidas; j += 1) contarEmParte(t, partidas[j], entrar);
  }
  /** As disciplinas dos dias em que se mexe: só essas podem ganhar ou perder um par. Guarda como estavam, para desfazer. */
  function verDisciplinas(o, k) {
    for (let h = 0; h < TEMPOS; h += 1) {
      const m = grelha[o + h];
      if (m >= 0 && vista[k + m] !== volta) {
        vista[k + m] = volta;
        disciplinas[nDisciplinas] = k + m;
        sozinhosAntes[nDisciplinas] = sozinhos[k + m];
        diasAntes[nDisciplinas] = nosDias[k + m];
        nDisciplinas += 1;
      }
    }
  }

  // Um espaço quase cheio prendia a procura: cada troca passa por uma hora a mais. Por isso, custa pouco no princípio e, no fim,
  // tanto como as outras regras obrigatórias
  const pesoDoEspaco = (t) => Math.min(DURO, 6000 / t);
  const T1 = Math.min(calor, ajustar ? 1 : 4);
  const ronda = Math.max(1, Math.floor(passos / AVISOS));
  const LIMITE = 24; // acima disto, a probabilidade de aceitar a troca é zero na prática
  let T = calor, cheio = pesoDoEspaco(calor);
  for (let i = 0; i < passos; i += 1) {
    if (i % 256 === 0) { T = calor * Math.pow(T1 / calor, i / passos); cheio = pesoDoEspaco(T); }
    if (aoAvancar && i % ronda === 0 && i) aoAvancar({ feito: i / passos, calor: T, grelha: emListas(grelha) });
    const t = comTrocas[inteiro(comTrocas.length)];
    nTroca = 0;
    // Uma em cada oito trocas é no período oposto, se a turma lá tiver aulas; nunca se troca de um período para o outro
    const fora = temOposto[t] && acaso() < 0.125 ? LUGARES : 0;
    const quantos = fora ? 5 : nDias[t];
    const d1 = inteiro(quantos), d2 = inteiro(quantos);
    const o = t * TODOS + fora;
    const da = o + d1 * TEMPOS, db = o + d2 * TEMPOS;
    const sorte = acaso();
    let serve = true;
    if (sorte < 0.45) {
      serve = juntar(da + inteiro(TEMPOS), db + inteiro(TEMPOS));
    } else if (sorte < 0.92) {
      const a = da + inteiro(TEMPOS - 1), b = db + inteiro(TEMPOS - 1);
      serve = Math.abs(a - b) > 1 && juntar(a, b) && juntar(a + 1, b + 1);
    } else if (d1 !== d2) {
      for (let h = 0; serve && h < TEMPOS; h += 1) serve = juntar(da + h, db + h);
    }
    if (!serve || !nTroca) continue;

    const k = t * nMax;
    nMexidos = 0; nDisciplinas = 0; volta += 1;
    // O período oposto conta com o turno do mesmo dia: vêem-se os dois
    const umDia = d1 === d2;
    verDisciplinas(t * TODOS + d1 * TEMPOS, k);
    if (!umDia) verDisciplinas(t * TODOS + d2 * TEMPOS, k);
    if (temFora[t]) {
      if (d1 < DIAS - 1) verDisciplinas(t * TODOS + LUGARES + d1 * TEMPOS, k);
      if (!umDia && d2 < DIAS - 1) verDisciplinas(t * TODOS + LUGARES + d2 * TEMPOS, k);
    }
    let dif = 0;
    for (let j = 0; j < nDisciplinas; j += 1) dif -= custoDisciplina(disciplinas[j]);
    descontarDia(t, d1);
    if (!umDia) descontarDia(t, d2);
    const demaisAntes = demais;
    if (espacos.length) verPartidas(k);
    trocarNaTurma(t, k);
    const z1 = contarDia(t, d1);
    const z2 = umDia ? z1 : contarDia(t, d2);
    dif += z1 - cDia[t * DIAS + d1];
    if (!umDia) dif += z2 - cDia[t * DIAS + d2];
    for (let j = 0; j < nDisciplinas; j += 1) dif += custoDisciplina(disciplinas[j]);
    for (let j = 0; j < nMexidos; j += 1) { const p = mexidos[j]; novos[j] = custoProfessor(p); dif += novos[j] - cP[p]; }
    dif += cheio * (demais - demaisAntes);
    if (dif <= 0 || (dif < LIMITE * T && acaso() < Math.exp(-dif / T))) {
      for (let j = 0; j < nMexidos; j += 1) cP[mexidos[j]] = novos[j];
      cDia[t * DIAS + d1] = z1;
      cDia[t * DIAS + d2] = z2;
      custo += dif - cheio * (demais - demaisAntes);
      if (custo + DURO * demais < menor - 1e-6) { menor = custo + DURO * demais; melhor.set(grelha); }
    } else {
      trocarNaTurma(t, k); // desfazer é trocar outra vez
      for (let j = 0; j < nDisciplinas; j += 1) { sozinhos[disciplinas[j]] = sozinhosAntes[j]; nosDias[disciplinas[j]] = diasAntes[j]; }
    }
  }
  return emListas(melhor);
}
