import { nextTick } from 'vue';

// Chave do ecrã no <RouterView>: muda quando muda o caminho (outra turma, outra disciplina, outro aluno),
// mas não quando muda só a query (filtros, separadores), que as páginas tratam sozinhas.
// Sem isto, ir de /turmas/1/notas/MAT para /turmas/1/notas/FIS (pelo endereço ou pelo Voltar do navegador)
// reaproveitava o ecrã e mostrava as notas da disciplina anterior.

/** @param {{ path: string }} rota */
export const chaveEcra = (rota) => rota.path;

/**
 * Leva a página até um elemento que acabou de aparecer (o formulário que «Editar» abre por baixo da lista, por
 * exemplo). No telemóvel, com a lista em cartões, abria fora do ecrã e parecia que o botão não fazia nada.
 * @param {string} id
 */
export async function mostrarNoEcra(id) {
  await nextTick();
  document.getElementById(id)?.scrollIntoView?.({ block: 'start' });
}
