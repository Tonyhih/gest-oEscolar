/** O dia de hoje em Angola (UTC+1, sem hora de Verão), AAAA-MM-DD. */
export const hojeEmAngola = (agora = Date.now()) => new Date(agora + 3600000).toISOString().slice(0, 10);
