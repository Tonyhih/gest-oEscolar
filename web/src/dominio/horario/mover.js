// Mudar uma aula de lugar à mão (RF124): a arrastar ou a tocar na página «Horário». Troca sempre dois lugares da mesma
// turma, e nunca deixa um professor em duas turmas à mesma hora nem na escola num dia em que não pode. A API volta a
// confirmar tudo ao gravar (RegrasHorario).
import { DIAS, TEMPOS, horaDe } from './problema.js';

const SABADO = 5;
const diaDe = (lugar) => Math.floor(lugar / TEMPOS);
const MINUSCULOS = DIAS.map((d) => d.toLowerCase());
const noDia = (d) => (d === SABADO ? 'no sábado' : `na ${MINUSCULOS[d]}`);

/** «terça, 2.º tempo» */
export const nomeDoLugar = (lugar) => `${MINUSCULOS[diaDe(lugar)]}, ${(lugar % TEMPOS) + 1}.º tempo`;

const professorEm = (turma, g, lugar) => (g[lugar] < 0 ? -1 : turma.disciplinas[g[lugar]].professor);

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
  if (professor >= 0) {
    const hora = horaDe(turmas[turma], para);
    const outra = turmas.findIndex((t, i) => i !== turma && horaDe(t, para) === hora && professorEm(t, grelha[i], para) === professor);
    if (outra >= 0) trocas.push({ turma: outra, a: para, b: de });
  }
  return trocas;
}

/**
 * Experimenta uma mudança.
 * @returns {{ grelha: number[][], trocas: object[], motivo: string }}  motivo: porque não se pode, ou vazio
 */
export function experimentar(problema, grelha, mudanca) {
  const { turmas, professores, livre } = problema;
  const trocas = trocasDe(problema, grelha, mudanca);
  const nova = grelha.slice();
  for (const { turma, a, b } of trocas) {
    const g = nova[turma].slice();
    [g[a], g[b]] = [g[b], g[a]];
    nova[turma] = g;
  }
  const recusar = (motivo) => ({ grelha: nova, trocas, motivo });
  const { turma: t0, de, para } = mudanca;
  if (trocas.length === 1 && grelha[t0][de] === grelha[t0][para]) return recusar(`Já há ${turmas[t0].disciplinas[grelha[t0][de]].nome} nesse tempo: ficava tudo igual.`);
  for (const { turma, a, b } of trocas) {
    const t = turmas[turma];
    for (const lugar of [b, a]) {
      const p = professorEm(t, nova[turma], lugar);
      if (p < 0) continue;
      if (diaDe(lugar) === SABADO && !t.sabado) return recusar(`${t.designacao} não tem aulas ao sábado.`);
      if (!livre[p][diaDe(lugar)]) return recusar(`${professores[p].nome} não pode vir ${noDia(diaDe(lugar))}.`);
      const hora = horaDe(t, lugar);
      const outra = turmas.findIndex((x, i) => i !== turma && horaDe(x, lugar) === hora && professorEm(x, nova[i], lugar) === p);
      if (outra >= 0) return recusar(`${professores[p].nome} já tem aula com ${turmas[outra].designacao} (${nomeDoLugar(lugar)}).`);
    }
  }
  return recusar('');
}

/** O que falta acertar numa turma para o horário se poder gravar, em português. As regras são as da API. */
export function porAcertar({ turmas }, grelha, turma) {
  const { designacao, disciplinas } = turmas[turma];
  return DIAS.flatMap((_, d) => {
    const doDia = grelha[turma].slice(d * TEMPOS, (d + 1) * TEMPOS);
    const n = doDia.filter((k) => k >= 0).length;
    if (!n) return [];
    const onde = `${designacao}, ${MINUSCULOS[d]}`;
    const ultima = disciplinas[doDia.filter((k) => k >= 0).at(-1)];
    const furo = doDia.slice(0, n).indexOf(-1);
    return [
      ...(furo >= 0 ? [`${onde}: o ${furo + 1}.º tempo ficou vazio no meio das aulas.`] : []),
      ...(ultima.fimDoDia === 'nunca' ? [`${onde}: ${ultima.nome} não pode ser a última aula do dia.`] : []),
      ...disciplinas.flatMap((x, k) => (doDia.filter((y) => y === k).length > 2 ? [`${onde}: ${x.nome} tem mais de 2 tempos no mesmo dia.`] : [])),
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
