// Partições de notas e faltas por ano lectivo (migração 026). Corre com o dono das tabelas em cada
// publicação (scripts/migrar.js): cria as do ano anterior, do actual e dos dois seguintes que faltem.
// Assim o ano lectivo novo já tem partição quando as escolas o criam. O que ficar fora destes anos
// vai para a partição *_outros e continua certo.

/**
 * @param {{ query: Function }} cliente  ligado como dono das tabelas
 * @param {number} [ano]  ano de referência (o actual por omissão)
 * @returns {Promise<number[]>} os anos verificados
 */
export async function garantirParticoes(cliente, ano = new Date().getFullYear()) {
  const anos = [ano - 1, ano, ano + 1, ano + 2];
  for (const a of anos) await cliente.query('SELECT criar_particoes_ano($1)', [a]);
  return anos;
}
