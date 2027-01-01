// As regras das disciplinas (RF131): o que cada escola quer no último tempo do dia. Vêm preenchidas com as de origem (a
// Matemática nunca; a Física e a Química a evitar). Quem as faz cumprir é o gerador, o arrastar e a API.
import { emLista, pessoa } from './problema.js';

export const OPCOES_FIM = Object.freeze([
  { valor: 'nunca', nome: 'Nunca no fim' },
  { valor: 'evitar', nome: 'Evitar no fim' },
  { valor: 'livre', nome: 'Tanto faz' },
]);

/**
 * As disciplinas das turmas do ano, uma linha por nome e por ordem alfabética. Duas disciplinas com o mesmo nome mudam
 * juntas. Fica de fora a que só se dá no período oposto: lá, o último tempo do dia não conta.
 * @param {{ disciplinas: { id, nome, oposto, fimDoDia, fimDeOrigem }[] }[]} turmas  de GET /horario
 * @returns {{ chave: string, nome: string, ids: string[], fimDoDia: string, fimDeOrigem: string }[]}
 */
export function regrasDasTurmas(turmas) {
  const porNome = new Map();
  for (const d of turmas.flatMap((t) => t.disciplinas)) {
    if (d.oposto || !d.fimDeOrigem) continue;
    const chave = pessoa(d.nome);
    if (!porNome.has(chave)) porNome.set(chave, { chave, nome: d.nome, ids: new Set(), fimDoDia: d.fimDoDia, fimDeOrigem: d.fimDeOrigem });
    porNome.get(chave).ids.add(d.id);
  }
  return [...porNome.values()].map((r) => ({ ...r, ids: [...r.ids] })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}

/** «Nunca no fim: Matemática. Evitar no fim: Física e Química.» */
export function resumoDasRegras(regras) {
  const frases = OPCOES_FIM.filter((o) => o.valor !== 'livre').flatMap(({ valor, nome }) => {
    const nomes = regras.filter((r) => r.fimDoDia === valor).map((r) => r.nome);
    return nomes.length ? [`${nome}: ${nomes.length > 4 ? `${nomes.length} disciplinas` : emLista(nomes)}.`] : [];
  });
  return frases.join(' ') || 'Qualquer disciplina pode ficar no fim do dia.';
}
