// As horas dos seis tempos de cada turno (RF121), para mostrar na página enquanto se mudam. A conta é a da API
// (dominio/horario/HorasTempos.js), que volta a fazê-la e confirma as horas ao gravar.
import { TEMPOS } from './problema.js';

const texto = (min) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;

/** @returns {string[]}  «7h30–8h15», do 1.º ao 6.º tempo (vazio enquanto falta preencher um campo) */
export function horasDoTurno({ inicio, duracao, pausa, intervalo, intervaloDepois }) {
  if (!/^\d\d:\d\d/.test(inicio) || ![duracao, pausa, intervalo].every(Number.isFinite)) return [];
  const [h, m] = inicio.split(':').map(Number);
  let agora = h * 60 + m;
  return Array.from({ length: TEMPOS }, (_, i) => {
    const comeca = agora;
    const acaba = comeca + duracao;
    agora = acaba + (i + 1 === intervaloDepois ? intervalo : pausa);
    return `${texto(comeca)}–${texto(acaba)}`;
  });
}

/** Do princípio do 1.º tempo ao fim do 6.º: «7h30–12h40». */
export function horasDoDia(turno) {
  const h = horasDoTurno(turno);
  return h.length ? `${h[0].split('–')[0]}–${h.at(-1).split('–')[1]}` : '';
}
