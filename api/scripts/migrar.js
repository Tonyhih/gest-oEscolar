import pg from 'pg';
import { aplicarMigracoes } from '../src/bd/migracoes.js';
import { concederPermissoes, PAPEL_APP } from '../src/bd/permissoes.js';
import { garantirParticoes } from '../src/bd/particoes.js';
import { uniformizarLocais } from '../src/bd/locais.js';

// As migrações correm com o dono das tabelas (DATABASE_URL_MIGRACOES); a API usa DATABASE_URL, que
// deve ser o papel pjschool_app, só com permissões sobre os dados. Sem DATABASE_URL_MIGRACOES,
// usa-se DATABASE_URL (como antes).
const cliente = new pg.Client({
  connectionString: process.env.DATABASE_URL_MIGRACOES || process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
});
await cliente.connect();
try {
  const aplicadas = await aplicarMigracoes(cliente);
  console.log(aplicadas.length ? `Migrações aplicadas: ${aplicadas.join(', ')}` : 'Base de dados actualizada.');
  // Províncias e municípios antigos em texto livre → nomes oficiais (só os que se reconhecem)
  const locais = await uniformizarLocais(cliente);
  if (locais.escolas || locais.alunos) console.log(`Locais uniformizados: ${locais.escolas} escola(s), ${locais.alunos} aluno(s).`);
  // Antes das permissões: as partições novas também as recebem
  const anos = await garantirParticoes(cliente);
  console.log(`Partições de notas e faltas: ${anos[0]} a ${anos.at(-1)}.`);
  console.log(await concederPermissoes(cliente)
    ? `Permissões do papel ${PAPEL_APP} actualizadas.`
    : `O papel ${PAPEL_APP} ainda não existe: a API usa o utilizador da ligação (ver docs/06-publicacao.md).`);
} finally {
  await cliente.end();
}
