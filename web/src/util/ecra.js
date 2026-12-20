// Chave do ecrã no <RouterView>: muda quando muda o caminho (outra turma, outra disciplina, outro aluno),
// mas não quando muda só a query (filtros, separadores), que as páginas tratam sozinhas.
// Sem isto, ir de /turmas/1/notas/MAT para /turmas/1/notas/FIS (pelo endereço ou pelo Voltar do navegador)
// reaproveitava o ecrã e mostrava as notas da disciplina anterior.

/** @param {{ path: string }} rota */
export const chaveEcra = (rota) => rota.path;
