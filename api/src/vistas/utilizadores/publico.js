/** Utilizador como a API o devolve: sem o hash da palavra-passe nem outros campos internos. */
export const publico = ({ id, nome, email, telefone, perfil, estado, nome_utilizador }) => ({
  id, nome, email, telefone: telefone ?? null, perfil, estado, nomeUtilizador: nome_utilizador ?? null,
});
