// Facturação electrónica: diz que se repôs uma cópia da base de dados, para nenhuma escola repetir números de facturas que já
// saíram (docs/10-vps-hostinger.md). Corre-se logo a seguir a repor, antes de a API e o enviador voltarem a trabalhar.
//
//   npm run registar-reposicao -- 2026-12-28T02:15:00+01:00 /caminho/reposicoes.log        (com DATABASE_URL no ambiente)
//
// O primeiro argumento é o momento da cópia. O segundo é um ficheiro fora da base, uma linha por reposição: a cópia não sabe das
// que se fizeram depois dela, e é preciso contá-las todas.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { criarBdPostgres } from '../src/config/bd.js';
import { registarReposicao } from '../src/aplicacao/facturacao/index.js';

const { DATABASE_URL, NODE_ENV } = process.env;
const [copiaDe, registo] = process.argv.slice(2);
if (!DATABASE_URL || !copiaDe || !registo) {
  console.error('Defina DATABASE_URL e indique o momento da cópia e o ficheiro das reposições:\n  npm run registar-reposicao -- 2026-12-28T02:15:00+01:00 /caminho/reposicoes.log');
  process.exit(1);
}

const bd = criarBdPostgres({ databaseUrl: DATABASE_URL, producao: NODE_ENV === 'production', poolMax: 2 });
try {
  const jaHouve = existsSync(registo) ? readFileSync(registo, 'utf8').split('\n').filter((l) => l.trim()).length : 0;
  const escolas = await registarReposicao(bd).executar({ copiaDe, jaHouve });
  appendFileSync(registo, `${new Date().toISOString()} cópia de ${copiaDe}\n`);
  if (!escolas.length) console.log('Nenhuma escola tem séries de facturação: não havia números para proteger.');
  for (const { codigo, ordem } of escolas) console.log(`${codigo}: a emissão está fechada até a AGT confirmar os últimos números (reposição n.º ${ordem}).`);
} catch (erro) {
  console.error(`NÃO FICOU REGISTADO: ${erro.message}. Não ligue a API enquanto isto não passar.`);
  process.exitCode = 1;
} finally {
  await bd.fechar();
}
