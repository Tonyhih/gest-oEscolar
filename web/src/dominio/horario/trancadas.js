// Turmas trancadas (RF130): a direcção diz que o horário de uma turma está bom, e «Gerar de novo» só mexe nas outras.
import { avaliar } from './problema.js';
import { choques } from './mover.js';

const lista = (nomes) => (nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0]);

/**
 * Porque é que não se pode gerar com estas turmas trancadas, em português. Vazio: as trancadas servem como estão.
 * @param {{ turmas: object[], professores: object[], livre: number[][] }} problema
 * @param {number[][] | null} grelha
 * @param {boolean[]} trancadas  por turma
 */
export function causasDasTrancadas(problema, grelha, trancadas) {
  const quais = problema.turmas.map((_, i) => i).filter((i) => trancadas[i]);
  if (!grelha || !quais.length) return [];
  if (quais.length === problema.turmas.length) return ['As turmas estão todas trancadas. Destranque as que quer mudar.'];
  const so = (indices) => [{ ...problema, turmas: indices.map((i) => problema.turmas[i]) }, indices.map((i) => grelha[i])];
  const causas = quais.flatMap((i) => {
    const r = avaliar(...so([i]));
    if (r.valido) return [];
    const { designacao, disciplinas } = problema.turmas[i];
    const porque = r.porCumprir ? 'a distribuição ou a carga horária mudou depois'
      : r.indisponiveis ? `tem aulas num dia em que ${lista([...new Set(disciplinas.map((d) => d.professor))].filter((p) => avaliar({ ...problema, turmas: [problema.turmas[i]], livre: problema.livre.map((dias, q) => (q === p ? dias : dias.map(() => 1))) }, [grelha[i]]).indisponiveis)
        .map((p) => problema.professores[p].nome))} não pode vir` : 'já não cumpre as regras do horário';
    return [`${designacao} está trancada, mas ${porque}. Destranque-a.`];
  });
  return causas.length ? causas : choques(...so(quais)).map((c) => `${c} As duas turmas estão trancadas: destranque uma.`);
}
