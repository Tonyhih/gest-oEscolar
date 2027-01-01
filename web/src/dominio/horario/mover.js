// Mudar uma aula de lugar à mão (RF124): a arrastar ou a tocar na página «Horário». Troca sempre dois lugares da mesma
// turma, e nunca deixa um professor em duas turmas à mesma hora nem na escola num dia em que não pode. Também põe e tira
// aulas do período oposto (RF127). A API volta a confirmar tudo ao gravar (RegrasHorario).
import { DIAS, LUGARES, MAX_POR_DIA, TEMPOS, diaDe, horaDe, lugaresEmEspacos, noOposto } from './problema.js';
import { semLugar } from './espacos.js';

const SABADO = 5;
const MINUSCULOS = DIAS.map((d) => d.toLowerCase());
const noDia = (d) => (d === SABADO ? 'no sábado' : `na ${MINUSCULOS[d]}`);

/** «terça, 2.º tempo» */
export const nomeDoLugar = (lugar) => `${MINUSCULOS[diaDe(lugar)]}, ${(lugar % TEMPOS) + 1}.º tempo${noOposto(lugar) ? ' do período oposto' : ''}`;

/** Porque é que não se mexe nesta turma, ou vazio: o horário dela está trancado (RF130). */
const trancada = ({ turmas, trancadas }, turma) => (trancadas?.[turma] ? `${turmas[turma].designacao} está trancada. Destranque-a para mudar aulas.` : '');

const em = (g, lugar) => g[lugar] ?? -1;
const professorEm = (turma, g, lugar) => (em(g, lugar) < 0 ? -1 : turma.disciplinas[g[lugar]].professor);

/** O lugar da última aula do dia deste lugar, no turno da turma. */
function ultimaDoDia(g, lugar) {
  const fim = (diaDe(lugar) + 1) * TEMPOS;
  let ultimo = lugar;
  for (let l = lugar + 1; l < fim; l += 1) if (em(g, l) >= 0) ultimo = l;
  return ultimo;
}

/** O lugar em que a turma tem uma aula deste professor a esta hora, no seu turno ou no período oposto; ou -1. */
function lugarDoProfessor(turma, g, hora, p) {
  const posicao = hora % LUGARES;
  return [posicao, LUGARES + posicao].find((l) => professorEm(turma, g, l) === p && horaDe(turma, l) === hora) ?? -1;
}

/** Os tempos da turma neste dia: os do seu turno e os do período oposto. */
function temposDoDia(g, dia) {
  const de = (inicio) => g.slice(inicio, inicio + TEMPOS);
  return [...de(dia * TEMPOS), ...(dia < SABADO ? de(LUGARES + dia * TEMPOS) : [])];
}

/**
 * Porque é que a aula que está neste lugar não pode lá estar, ou vazio.
 * @param {{ porTirar?: boolean }} [opcoes]  porTirar: ainda vai sair uma aula do turno da turma, e pode ser deste dia
 */
function motivoEm({ turmas, professores, livre }, grelha, turma, lugar, { porTirar = false } = {}) {
  const t = turmas[turma];
  const p = professorEm(t, grelha[turma], lugar);
  if (p < 0) return '';
  const disciplina = t.disciplinas[grelha[turma][lugar]];
  if (disciplina.oposto && !noOposto(lugar)) return `${disciplina.nome} da ${t.designacao} dá-se no período oposto.`;
  if (diaDe(lugar) === SABADO && !t.sabado) return `${t.designacao} não tem aulas ao sábado.`;
  if (!livre[p][diaDe(lugar)]) return `${professores[p].nome} não pode vir ${noDia(diaDe(lugar))}.`;
  const doDia = temposDoDia(grelha[turma], diaDe(lugar)).slice(porTirar ? TEMPOS : 0);
  if (doDia.filter((k) => k === grelha[turma][lugar]).length > MAX_POR_DIA) {
    return `${disciplina.nome} já tem ${MAX_POR_DIA} tempos ${noDia(diaDe(lugar))}. O máximo é de ${MAX_POR_DIA} por dia.`;
  }
  const hora = horaDe(t, lugar);
  const outra = turmas.findIndex((x, i) => i !== turma && lugarDoProfessor(x, grelha[i], hora, p) >= 0);
  return outra >= 0 ? `${professores[p].nome} já tem aula com ${turmas[outra].designacao} (${nomeDoLugar(lugar)}).` : '';
}

/** As turmas que estão neste espaço da escola a esta hora. */
const turmasNoEspaco = ({ turmas }, grelha, espaco, hora) => turmas.flatMap((t, i) => (
  [hora % LUGARES, LUGARES + (hora % LUGARES)].some((l) => em(grelha[i], l) >= 0 && t.disciplinas[grelha[i][l]].espaco === espaco && horaDe(t, l) === hora
    && lugaresEmEspacos(t, grelha[i]).some((x) => x.espaco === espaco && x.lugar === l)) ? [i] : []));

/**
 * A mudança deixa turmas a mais num espaço da escola (RF132)? Diz qual, ou vazio. Vê a semana toda da turma: quando só parte
 * dos tempos é no espaço, mudar uma aula pode mudar quais são. O que já estava a mais antes da mudança não a impede.
 * @param {number} destino  o lugar da turma para onde vai a aula, ou -1
 */
function espacoCheio(problema, antes, nova, turma, destino) {
  const { espacos = [], turmas } = problema;
  if (!espacos.length) return '';
  for (const { espaco, lugar } of lugaresEmEspacos(turmas[turma], nova[turma])) {
    const hora = horaDe(turmas[turma], lugar);
    const quem = turmasNoEspaco(problema, nova, espaco, hora);
    if (quem.length > espacos[espaco].capacidade && quem.length > turmasNoEspaco(problema, antes, espaco, hora).length) {
      return semLugar(problema, { espaco, hora: lugar === destino ? null : hora, turmas: quem.filter((i) => i !== turma) });
    }
  }
  return '';
}

/**
 * As trocas que levam a aula de um lugar para o outro. Na semana de um professor, se ele já tem no destino uma aula de
 * outra turma, as duas turmas trocam ao mesmo tempo.
 * @param {{ turmas: object[] }} problema
 * @param {number[][]} grelha
 * @param {{ turma: number, de: number, para: number, professor?: number }} mudanca  professor: só na vista do professor
 * @returns {{ turma: number, a: number, b: number }[]}
 */
export function trocasDe({ turmas }, grelha, { turma, de, para, professor = -1 }) {
  const trocas = [{ turma, a: de, b: para }];
  // Uma aula que sai para um lugar vazio do período oposto deixava um furo: a última desse dia ocupa-lhe o lugar
  if (noOposto(para) && !noOposto(de) && em(grelha[turma], para) < 0) {
    const ultimo = ultimaDoDia(grelha[turma], de);
    if (ultimo > de) trocas.push({ turma, a: ultimo, b: de });
  }
  if (professor >= 0) {
    const hora = horaDe(turmas[turma], para);
    const outra = turmas.findIndex((t, i) => i !== turma && lugarDoProfessor(t, grelha[i], hora, professor) >= 0);
    if (outra >= 0) {
      const a = lugarDoProfessor(turmas[outra], grelha[outra], hora, professor);
      trocas.push({ turma: outra, a, b: (noOposto(a) ? LUGARES : 0) + (de % LUGARES) });
    }
  }
  return trocas;
}

/**
 * Experimenta uma mudança.
 * @returns {{ grelha: number[][], trocas: object[], motivo: string }}  motivo: porque não se pode, ou vazio
 */
export function experimentar(problema, grelha, mudanca) {
  const { turmas } = problema;
  const trocas = trocasDe(problema, grelha, mudanca);
  const nova = grelha.slice();
  for (const { turma, a, b } of trocas) {
    const g = nova[turma].slice();
    [g[a], g[b]] = [em(g, b), em(g, a)];
    nova[turma] = g;
  }
  const recusar = (motivo) => ({ grelha: nova, trocas, motivo });
  const presa = trocas.map(({ turma }) => trancada(problema, turma)).find(Boolean);
  if (presa) return recusar(presa);
  const { turma: t0, de, para } = mudanca;
  if (trocas.length === 1 && grelha[t0][de] === grelha[t0][para]) return recusar(`Já há ${turmas[t0].disciplinas[grelha[t0][de]].nome} nesse tempo: ficava tudo igual.`);
  for (const { turma, a, b } of trocas) {
    for (const lugar of [b, a]) {
      const motivo = motivoEm(problema, nova, turma, lugar);
      if (motivo) return recusar(motivo);
    }
  }
  for (const { turma } of trocas) {
    const motivo = espacoCheio(problema, grelha, nova, turma, turma === t0 ? para : -1);
    if (motivo) return recusar(motivo);
  }
  return recusar('');
}

/** Os choques de um horário, em português: o mesmo professor em duas turmas à mesma hora. */
export function choques({ turmas, professores }, grelha) {
  const ocupadas = new Map(); // «professor:hora» → a turma
  return turmas.flatMap((t, i) => grelha[i].flatMap((k, lugar) => {
    if (k < 0) return [];
    const p = t.disciplinas[k].professor;
    const chave = `${p}:${horaDe(t, lugar)}`;
    const outra = ocupadas.get(chave);
    ocupadas.set(chave, t);
    return outra ? [`${professores[p].nome} está em ${outra.designacao} e em ${t.designacao} à mesma hora (${nomeDoLugar(lugar)}).`] : [];
  }));
}

/** O que falta acertar numa turma para o horário se poder gravar, em português. As regras são as da API. */
export function porAcertar({ turmas }, grelha, turma) {
  const { designacao, disciplinas } = turmas[turma];
  return DIAS.flatMap((_, d) => {
    const doDia = grelha[turma].slice(d * TEMPOS, (d + 1) * TEMPOS);
    const n = doDia.filter((k) => k >= 0).length;
    const onde = `${designacao}, ${MINUSCULOS[d]}`;
    const ultima = disciplinas[doDia.filter((k) => k >= 0).at(-1)];
    const furo = doDia.slice(0, n).indexOf(-1);
    return [
      ...(furo >= 0 ? [`${onde}: o ${furo + 1}.º tempo ficou vazio no meio das aulas.`] : []),
      ...(ultima?.fimDoDia === 'nunca' ? [`${onde}: ${ultima.nome} não pode ser a última aula do dia.`] : []),
      ...disciplinas.flatMap((x, k) => (temposDoDia(grelha[turma], d).filter((y) => y === k).length > MAX_POR_DIA ? [`${onde}: ${x.nome} tem mais de ${MAX_POR_DIA} tempos no mesmo dia.`] : [])),
    ];
  });
}

/**
 * Para onde pode ir uma aula: «pode», «aviso» (pode, mas fica alguma coisa por acertar antes de gravar) ou «nao».
 * @returns {{ estado: 'pode'|'aviso'|'nao', motivo: string }}
 */
export function destino(problema, grelha, mudanca) {
  const { grelha: nova, trocas, motivo } = experimentar(problema, grelha, mudanca);
  if (motivo) return { estado: 'nao', motivo };
  const mais = trocas.flatMap(({ turma }) => {
    const antes = new Set(porAcertar(problema, grelha, turma));
    return porAcertar(problema, nova, turma).filter((x) => !antes.has(x));
  });
  return mais.length ? { estado: 'aviso', motivo: mais[0] } : { estado: 'pode', motivo: '' };
}

/** Tempos sozinhos de uma disciplina, para escolher a mudança que menos separa os tempos seguidos. */
function sozinhos(g, k) {
  return g.filter((x, l) => x === k && !(l % TEMPOS > 0 && g[l - 1] === k) && !(l % TEMPOS < TEMPOS - 1 && g[l + 1] === k)).length;
}

/**
 * Das maneiras possíveis de mexer numa turma, a melhor: sem choques, com menos por acertar e com os tempos juntos.
 * @param {{ passos: [number, number][], custo?: number }[]} maneiras  passos: pares [lugar, disciplina ou -1]
 */
function melhorDe(problema, grelha, turma, maneiras) {
  let melhor = null, motivo = '';
  for (const { passos, custo = 0 } of maneiras) {
    const nova = grelha.slice();
    nova[turma] = grelha[turma].slice();
    for (const [lugar, k] of passos) nova[turma][lugar] = k;
    const porque = passos.map(([lugar]) => motivoEm(problema, nova, turma, lugar)).find(Boolean) || espacoCheio(problema, grelha, nova, turma, passos[0][0]);
    if (porque) { motivo = motivo || porque; continue; }
    const pontos = 100 * porAcertar(problema, nova, turma).length
      + 10 * problema.turmas[turma].disciplinas.reduce((n, _, k) => n + sozinhos(nova[turma], k), 0) + custo;
    if (!melhor || pontos < melhor.pontos) melhor = { pontos, grelha: nova, mexidos: passos.map(([lugar]) => lugar) };
  }
  return melhor ? { grelha: melhor.grelha, mexidos: melhor.mexidos, motivo: '' } : { grelha, mexidos: [], motivo: motivo || 'Não há nenhum tempo que sirva.' };
}

/**
 * Põe uma aula da disciplina num lugar vazio do período oposto (RF127). A carga horária não muda: sai um tempo do turno da
 * turma, e a última aula desse dia ocupa-lhe o lugar, para não ficar um furo.
 * @param {{ turma: number, disciplina: number, lugar: number }} pedido
 * @param {number[]} [fixas]  as aulas fixas da turma: só se mexe nelas se não houver outra maneira
 * @returns {{ grelha: number[][], mexidos: number[], motivo: string }}
 */
export function porNoOposto(problema, grelha, { turma, disciplina, lugar }, fixas = []) {
  if (trancada(problema, turma)) return { grelha, mexidos: [], motivo: trancada(problema, turma) };
  const g = grelha[turma];
  // O próprio lugar primeiro: se aí não pode ser, diz-se logo porquê
  const so = grelha.slice();
  so[turma] = g.slice();
  so[turma][lugar] = disciplina;
  const motivo = motivoEm(problema, so, turma, lugar, { porTirar: true });
  if (motivo) return { grelha, mexidos: [], motivo };
  const maneiras = g.slice(0, LUGARES).flatMap((k, l) => {
    if (k !== disciplina) return [];
    const ultimo = ultimaDoDia(g, l);
    // De preferência, o tempo que sobra é numa sexta-feira
    const custo = Math.abs(4 - diaDe(l)) + (fixas[l] || fixas[ultimo] ? 1000 : 0);
    return [{ custo, passos: ultimo === l ? [[lugar, disciplina], [l, -1]] : [[lugar, disciplina], [l, g[ultimo]], [ultimo, -1]] }];
  });
  return maneiras.length ? melhorDe(problema, grelha, turma, maneiras)
    : { grelha, mexidos: [], motivo: `${problema.turmas[turma].disciplinas[disciplina].nome} já não tem tempos no turno da turma.` };
}

/** Tira uma aula do período oposto: volta para o fim de um dia do turno da turma, ou para o meio, se for preciso. */
export function tirarDoOposto(problema, grelha, { turma, lugar }, fixas = []) {
  if (trancada(problema, turma)) return { grelha, mexidos: [], motivo: trancada(problema, turma) };
  const g = grelha[turma];
  const k = g[lugar];
  const maneiras = [];
  for (let d = 0; d < (problema.turmas[turma].sabado ? 6 : 5); d += 1) {
    const doDia = g.slice(d * TEMPOS, (d + 1) * TEMPOS);
    const fim = doDia.findIndex((x) => x < 0);
    if (fim < 0) continue;
    for (let h = 0; h <= fim; h += 1) {
      const passos = [[lugar, -1], [d * TEMPOS + h, k]];
      if (h < fim) passos.push([d * TEMPOS + fim, doDia[h]]);
      maneiras.push({ passos, custo: (d === 4 ? 3 : 0) + (h < fim && fixas[d * TEMPOS + h] ? 1000 : 0) });
    }
  }
  return melhorDe(problema, grelha, turma, maneiras);
}
