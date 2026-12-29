// Facturação electrónica: a verificação diária das facturas de todas as escolas (docs/04-backend.md). Refaz os resumos,
// confirma as cadeias e grava o resultado; uma escola com alguma factura alterada deixa de emitir até passar outra vez.
//
//   npm run verificar-facturas        (com DATABASE_URL no ambiente, como a API)
//
// Todos os dias, depois das 2 da manhã, é o enviador que a corre (src/enviador.js). Este comando é para a correr já, ou
// enquanto o enviador não estiver ligado no servidor.
//
// Sai com 0 se estiver tudo certo, 1 se não conseguiu verificar alguma escola e 2 se alguma tiver alterações. Os registos
// só levam o código da escola e os números das facturas: nem nomes, nem NIF, nem valores.
import { criarBdPostgres } from '../src/config/bd.js';
import { verificacaoDiaria } from '../src/aplicacao/facturacao/index.js';
import { relatarVerificacao } from '../src/aplicacao/facturacao/relatarVerificacao.js';

const { DATABASE_URL, NODE_ENV } = process.env;
if (!DATABASE_URL) {
  console.error('Defina DATABASE_URL.');
  process.exit(1);
}

const bd = criarBdPostgres({ databaseUrl: DATABASE_URL, producao: NODE_ENV === 'production', poolMax: 2 });
try {
  const resultados = await verificacaoDiaria(bd).executar();
  for (const { problema, texto } of relatarVerificacao(resultados)) console[problema ? 'error' : 'log'](texto);
  if (!resultados.length) console.log('Nenhuma escola com facturas para verificar.');
  process.exitCode = resultados.some((r) => r.integra === false) ? 2 : resultados.some((r) => r.erro) ? 1 : 0;
} catch (erro) {
  console.error(`A verificação das facturas falhou: ${erro.message}`);
  process.exitCode = 1;
} finally {
  await bd.fechar();
}
