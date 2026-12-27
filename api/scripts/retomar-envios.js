// Facturação electrónica: volta a pôr a andar os envios de uma escola que a AGT tinha feito parar, depois de resolvido o que
// ela apontou (docs/04-backend.md). As facturas paradas voltam à fila com o mesmo número.
//
//   npm run retomar-envios -- LDA-101        (com DATABASE_URL no ambiente, como a API)
//
// Se foi a chave, não é preciso: os envios recomeçam quando o director guardar a nova.
import { criarBdPostgres } from '../src/config/bd.js';
import { ContextoEscola } from '../src/infra/contexto-escola.js';
import { comContexto } from '../src/infra/ligacao.js';
import { RepositorioEnviosFiscais } from '../src/repositorios/RepositorioEnviosFiscais.js';
import { retomarEnvios } from '../src/aplicacao/facturacao/envio/index.js';

const { DATABASE_URL, NODE_ENV } = process.env;
const codigo = process.argv[2];
if (!DATABASE_URL || !codigo) {
  console.error('Defina DATABASE_URL e indique o código da escola: npm run retomar-envios -- LDA-101');
  process.exit(1);
}

const bd = criarBdPostgres({ databaseUrl: DATABASE_URL, producao: NODE_ENV === 'production', poolMax: 2 });
try {
  const escola = await comContexto(bd, ContextoEscola.plataforma(), (l) => new RepositorioEnviosFiscais(l, l.contexto).consultas.escolaDoCodigo(codigo));
  if (!escola) throw new Error(`não há nenhuma escola com o código ${codigo}`);
  const { paragens, documentos } = await comContexto(bd, ContextoEscola.daEscola(escola.id), (l) => retomarEnvios(l).executar(escola.id));
  console.log(`${codigo}: ${paragens.length ? `terminaram ${paragens.length} paragem(ns) (${paragens.map((p) => `${p.motivo} ${p.codigo}`).join(', ')})` : 'não havia paragens'}, e ${documentos} factura(s) voltaram à fila.`);
} catch (erro) {
  console.error(`Não foi possível retomar os envios: ${erro.message}.`);
  process.exitCode = 1;
} finally {
  await bd.fechar();
}
