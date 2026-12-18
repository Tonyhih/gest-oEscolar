// Revisão de segurança, etapa 03: a API liga-se à base de dados com um utilizador só para os dados.
// O dono das tabelas (o utilizador do Neon) corre as migrações; o papel PAPEL_APP só lê e escreve
// linhas: não cria, altera nem apaga tabelas, não desliga gatilhos e não altera nem apaga a auditoria.
// Corre depois de cada migração (as tabelas novas recebem as permissões) e não faz nada enquanto o
// papel não existir: até lá, a API continua com a ligação de sempre.

export const PAPEL_APP = 'pjschool_app';

/** Dá ao papel da API as permissões mínimas. Devolve false se o papel ainda não existir. */
export async function concederPermissoes(cliente, papel = PAPEL_APP) {
  if (!/^[a-z_][a-z0-9_]*$/.test(papel)) throw new Error('Nome de papel inválido.');
  const { rows } = await cliente.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [papel]);
  if (!rows.length) return false;
  for (const sql of [
    `GRANT USAGE ON SCHEMA public TO ${papel}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${papel}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${papel}`,
    // A auditoria é só de inserção (também há um gatilho que o impede)
    `REVOKE UPDATE, DELETE, TRUNCATE ON auditoria FROM ${papel}`,
    // O registo das migrações e o catálogo das classes são só de leitura para a API
    `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON migracoes, classes_catalogo FROM ${papel}`,
  ]) await cliente.query(sql);
  return true;
}

/** Diz com que utilizador a API está ligada e se é o dono das tabelas (para o registo do arranque). */
export async function quemSouEu(cliente) {
  const { rows } = await cliente.query(`
    SELECT current_user AS utilizador, tableowner = current_user AS dono
    FROM pg_tables WHERE schemaname = 'public' AND tablename = 'utilizadores'`);
  return rows[0] ?? { utilizador: null, dono: null };
}
