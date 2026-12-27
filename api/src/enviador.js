// O enviador das facturas electrónicas: um processo à parte da API, com a mesma imagem e outro comando (docs/04-backend.md).
// Assina as facturas, envia-as, pergunta os resultados e verifica-as todos os dias. Não atende pedidos de ninguém.
//
//   npm run enviador        (com as variáveis de src/config/ambienteEnviador.js)
//
// Só fala com a AGT simulada, e só pelas escolas em ensaio. Não está ligado no servidor: a publicação não o arranca, e pô-lo
// a correr precisa de uma ordem do responsável (docs/10-vps-hostinger.md).
import { lerAmbienteEnviador } from './config/ambienteEnviador.js';
import { criarBdPostgres } from './config/bd.js';
import { criarEnviador, ligacoesAgt } from './aplicacao/facturacao/envio/index.js';

let config;
try {
  config = lerAmbienteEnviador();
} catch (erro) {
  console.error(erro.message);
  process.exit(1);
}

const bd = criarBdPostgres({ databaseUrl: config.databaseUrl, producao: config.producao, poolMax: 6 });
const ligacoes = ligacoesAgt({ ...config, bd });
const enviador = criarEnviador({ bd, cofre: config.cofre, ligacoes });

// Encerramento limpo: acaba o que tem em mãos. O que ficar a meio, outro arranque retoma
const parar = new AbortController();
for (const sinal of ['SIGTERM', 'SIGINT']) process.once(sinal, () => parar.abort());

console.log(`Enviador a trabalhar. Envia facturas nos ambientes: ${[...ligacoes.keys()].join(', ')}.`);
await enviador.correr(parar.signal, { pausa: config.pausa });
await bd.fechar();
console.log('Enviador parado.');
