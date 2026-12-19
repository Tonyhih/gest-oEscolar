import { lerAmbiente } from './config/ambiente.js';
import { criarBdPostgres } from './config/bd.js';
import { criarApp } from './app.js';
import { quemSouEu } from './bd/permissoes.js';
import { administradoresPorTrocar } from './bd/admin.js';
import { comContexto } from './infra/ligacao.js';
import { ContextoEscola } from './infra/contexto-escola.js';
import { fecharPoolPdf } from './pdf/PoolPdf.js';

const config = lerAmbiente();
const bd = criarBdPostgres(config);
const app = criarApp({ bd, config });

const servidor = app.listen(config.porta, () => {
  console.log(`API à escuta em http://localhost:${config.porta}/api/v1`);
});

// Com que utilizador a API está ligada à base de dados (sem mostrar a ligação nem a palavra-passe)
quemSouEu(bd).then(({ utilizador, dono }) => {
  if (dono) console.warn(`Base de dados: a API está ligada como ${utilizador}, o dono das tabelas. Use o papel pjschool_app (docs/06-publicacao.md).`);
  else if (utilizador) console.log(`Base de dados: a API está ligada como ${utilizador}, só com permissões sobre os dados.`);
}).catch(() => {});

// A palavra-passe provisória do administrador ficou nos Logs: avisa enquanto não for trocada (sem a mostrar)
comContexto(bd, ContextoEscola.sistema(), administradoresPorTrocar).then((n) => {
  if (n) console.warn('Segurança: o administrador da plataforma ainda usa a palavra-passe provisória escrita nos Logs. Entre e troque-a já.');
}).catch(() => {});

// Encerramento limpo (o Docker envia SIGTERM ao reiniciar): acaba os pedidos, os PDFs e a base de dados
for (const sinal of ['SIGTERM', 'SIGINT']) {
  process.on(sinal, () => servidor.close(() => fecharPoolPdf().then(() => bd.fechar()).then(() => process.exit(0))));
}
