import { regra } from '../partilhado/erros.js';
import { TEMPOS_POR_DIA } from './RegrasHorario.js';

const TURNOS = ['manha', 'tarde', 'noite'];
const NOMES = { manha: 'manhã', tarde: 'tarde', noite: 'noite' };
const FIM_DO_DIA = 24 * 60;

/** Horas de partida, até a escola definir as suas. */
const SUGERIDAS = Object.freeze({
  manha: { inicio: '07:30', duracao: 45, pausa: 5, intervalo: 20, intervaloDepois: 3 },
  tarde: { inicio: '13:00', duracao: 45, pausa: 5, intervalo: 20, intervaloDepois: 3 },
  noite: { inicio: '18:30', duracao: 40, pausa: 5, intervalo: 10, intervaloDepois: 3 },
});

const minutos = (hora) => { const [h, m] = hora.split(':').map(Number); return h * 60 + m; };
const texto = (min) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;

/**
 * As horas dos seis tempos de cada turno (RF121), a partir de poucos números: a hora de início, a duração de um tempo, a
 * pausa entre tempos e o intervalo grande (que toma o lugar da pausa depois do tempo intervaloDepois). Em minutos.
 */
export class HorasTempos {
  #turnos;

  /** @param {Record<string, { inicio: string, duracao: number, pausa: number, intervalo: number, intervaloDepois: number }> | null} [turnos]  null: as sugeridas */
  constructor(turnos = null) { this.#turnos = turnos ?? SUGERIDAS; }

  json() { return this.#turnos; }

  /** Os seis tempos do turno, em minutos desde a meia-noite. */
  #tempos(turno) {
    const { inicio, duracao, pausa, intervalo, intervaloDepois } = this.#turnos[turno];
    let agora = minutos(inicio);
    return Array.from({ length: TEMPOS_POR_DIA }, (_, i) => {
      const t = { inicio: agora, fim: agora + duracao };
      agora = t.fim + (i + 1 === intervaloDepois ? intervalo : pausa);
      return t;
    });
  }

  /** @returns {string[]}  «7h30–8h15», do 1.º ao 6.º tempo */
  textos(turno) { return this.#tempos(turno).map((t) => `${texto(t.inicio)}–${texto(t.fim)}`); }

  /** Um professor pode dar aulas em dois turnos seguidos: um turno não começa antes de o anterior acabar. */
  exigirValidas() {
    TURNOS.forEach((turno, i) => {
      const fim = this.#tempos(turno).at(-1).fim;
      if (fim >= FIM_DO_DIA) throw regra(`Com estas horas, o turno da ${NOMES[turno]} acaba depois da meia-noite.`);
      const seguinte = TURNOS[i + 1];
      if (seguinte && this.#tempos(seguinte)[0].inicio < fim) {
        throw regra(`O turno da ${NOMES[seguinte]} começa antes de o da ${NOMES[turno]} acabar (${texto(fim)}).`);
      }
    });
    return this;
  }
}
