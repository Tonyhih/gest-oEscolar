/** O dia de hoje em Angola (UTC+1, sem hora de Verão), AAAA-MM-DD. */
export const hojeEmAngola = (agora = Date.now()) => new Date(agora + 3600000).toISOString().slice(0, 10);

/** O instante em que o relógio de Angola marcou pela última vez esta hora em ponto. */
export function ultimaVezQueForam(hora, agora = Date.now()) {
  const hoje = Date.parse(`${hojeEmAngola(agora)}T00:00:00Z`) + (hora - 1) * 3600000;
  return new Date(hoje > agora ? hoje - 86400000 : hoje);
}
