// Os espaços da escola (RF132): o campo, os laboratórios, a sala de informática. A escola diz quantas turmas lá cabem ao mesmo
// tempo e que disciplinas os usam. Quem faz cumprir é o gerador, o arrastar e a API; aqui estão as frases e as listas da página.
import { DIAS, LUGARES, NOMES_TURNOS, TEMPOS, TURNOS, emLista, espacosCheios, pessoa } from './problema.js';

/** «segunda, 2.º tempo da tarde»: a hora verdadeira (horaDe), que pode ser de turmas de turnos diferentes. */
const nomeDaHora = (hora) => `${DIAS[Math.floor((hora % LUGARES) / TEMPOS)].toLowerCase()}, ${(hora % TEMPOS) + 1}.º tempo da ${NOMES_TURNOS[TURNOS[Math.floor(hora / LUGARES)]].toLowerCase()}`;
const nTurmas = (n) => `${n} ${n === 1 ? 'turma' : 'turmas'}`;

/** «Campo já não tem lugar (segunda, 2.º tempo da tarde): 8.ª A.» A hora só se diz quando não é a do lugar para onde vai a aula. */
export const semLugar = ({ espacos, turmas }, { espaco, hora = null, turmas: quem }) => `${espacos[espaco].nome} já não tem lugar${hora === null ? '' : ` (${nomeDaHora(hora)})`}: ${emLista(quem.map((i) => turmas[i].designacao))}.`;

/** Os espaços com turmas a mais neste horário, uma frase por hora. */
export function frasesDosCheios(problema, grelha) {
  return espacosCheios(problema, grelha).map(({ espaco, hora, turmas }) => {
    const { nome, capacidade } = problema.espacos[espaco];
    return `${nome} (${nomeDaHora(hora)}): ${emLista(turmas.map((i) => problema.turmas[i].designacao))}. Só ${capacidade === 1 ? 'cabe' : 'cabem'} ${nTurmas(capacidade)}.`;
  });
}

/**
 * As disciplinas que se podem ligar a um espaço, uma linha por nome: as das turmas do ano e as que já estão num espaço. Duas
 * disciplinas com o mesmo nome mudam juntas, como nas regras das disciplinas.
 * @returns {{ chave: string, nome: string, ids: string[], carga: number }[]}  carga: a maior, para dizer quantos tempos são no espaço
 */
export function disciplinasParaEspacos(turmas, espacos) {
  const porNome = new Map();
  for (const d of [...turmas.flatMap((t) => t.disciplinas), ...espacos.flatMap((e) => e.disciplinas)]) {
    const chave = pessoa(d.nome);
    if (!porNome.has(chave)) porNome.set(chave, { chave, nome: d.nome, ids: new Set(), carga: 0 });
    const x = porNome.get(chave);
    x.ids.add(d.id);
    x.carga = Math.max(x.carga, d.carga ?? 0, d.tempos ?? 0);
  }
  return [...porNome.values()].map((x) => ({ ...x, ids: [...x.ids] })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}

/** Os espaços como a página os muda: cada disciplina pelo nome, uma só vez. tempos: '' quer dizer todos. */
export const paraEditar = (espacos) => espacos.map(({ nome, capacidade, disciplinas }) => ({ nome, capacidade,
  disciplinas: [...new Map(disciplinas.map((d) => [pessoa(d.nome), { chave: pessoa(d.nome), tempos: d.tempos ?? '' }])).values()] }));

/** O corpo de PUT /horario/espacos. */
export function paraGravar(lista, disciplinas) {
  const ids = new Map(disciplinas.map((d) => [d.chave, d.ids]));
  return { espacos: lista.map(({ nome, capacidade, disciplinas: quais }) => ({ nome: nome.trim(), capacidade: Number(capacidade),
    disciplinas: quais.flatMap((d) => ids.get(d.chave).map((id) => ({ id, tempos: d.tempos === '' ? null : Number(d.tempos) }))) })) };
}

/** «Campo (1 turma) e Laboratório (2 turmas).» */
export const resumoDosEspacos = (espacos) => (espacos.length
  ? `${espacos.length > 4 ? `${espacos.length} registados` : emLista(espacos.map((e) => `${e.nome} (${nTurmas(e.capacidade)})`))}.`
  : 'Nenhum registado: o horário não conta com o campo nem com os laboratórios.');
