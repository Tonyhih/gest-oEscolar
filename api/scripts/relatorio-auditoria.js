// Relatório da auditoria nas escritas (docs/REFACTOR_PLAN.md, F0.3). Lê o ficheiro escrito pelos testes de
// integração com MEDIR_AUDITORIA (tests/integracao/medir-auditoria.js) e diz, por rota de escrita, se as
// chamadas que correram bem acrescentaram linhas à tabela auditoria: sempre, às vezes ou nunca.
//
// Falha (código 1) se aparecer uma rota que nem sempre audita e não está em tests/auditoria-lacunas.json. A
// lista é das lacunas que já existiam quando o teste entrou: cada uma espera uma decisão (corrigir, ou aceitar
// com o motivo). Uma rota da lista que passe a auditar sempre só dá um aviso: com pedidos em paralelo, a
// contagem pode atribuir-lhe uma linha de outro pedido (ver medir-auditoria.js).
//
// Uso: node scripts/relatorio-auditoria.js <ficheiro.jsonl> [tests/auditoria-lacunas.json]
import { readFileSync, existsSync } from 'node:fs';

const [ficheiro, ficheiroLacunas = new URL('../tests/auditoria-lacunas.json', import.meta.url).pathname] = process.argv.slice(2);
if (!ficheiro || !existsSync(ficheiro)) {
  console.error(`Sem medições em ${ficheiro ?? '(nenhum ficheiro indicado)'}: corra os testes com MEDIR_AUDITORIA.`);
  process.exit(1);
}

const porRota = new Map();
for (const linha of readFileSync(ficheiro, 'utf8').split('\n').filter(Boolean)) {
  const { metodo, rota, auditada } = JSON.parse(linha);
  const chave = `${metodo} ${rota}`;
  const r = porRota.get(chave) ?? { chamadas: 0, auditadas: 0 };
  r.chamadas += 1;
  if (auditada) r.auditadas += 1;
  porRota.set(chave, r);
}

const classe = ({ chamadas, auditadas }) => (auditadas === chamadas ? 'sempre' : auditadas === 0 ? 'nunca' : 'às vezes');
const rotas = [...porRota.keys()].sort();
const lacunas = existsSync(ficheiroLacunas) ? JSON.parse(readFileSync(ficheiroLacunas, 'utf8')) : {};

console.log(`Escritas medidas: ${rotas.length} rotas, ${[...porRota.values()].reduce((s, r) => s + r.chamadas, 0)} chamadas com sucesso.`);
for (const c of ['nunca', 'às vezes', 'sempre']) {
  const lista = rotas.filter((k) => classe(porRota.get(k)) === c);
  console.log(`\n${c.toUpperCase()} audita (${lista.length}):`);
  for (const k of lista) console.log(`  ${k}  (${porRota.get(k).auditadas}/${porRota.get(k).chamadas})`);
}

// Rotas de escrita que nenhum teste chamou com sucesso: não se sabe se auditam (só informação)
const rotasDaApi = [...readFileSync(new URL('../src/routes/index.js', import.meta.url), 'utf8')
  .matchAll(/r\.(post|put|patch|delete)\('([^']+)'/g)]
  .map(([, m, caminho]) => `${m.toUpperCase()} ${caminho.replace(/:[A-Za-z]+/g, ':id')}`);
const semMedicao = [...new Set(rotasDaApi)].filter((k) => !porRota.has(k)).sort();
console.log(`\nSEM MEDIÇÃO: nenhum teste as chama com sucesso (${semMedicao.length}):`);
for (const k of semMedicao) console.log(`  ${k}`);

const novas = rotas.filter((k) => classe(porRota.get(k)) !== 'sempre' && !(k in lacunas));
const resolvidas = Object.keys(lacunas).filter((k) => porRota.has(k) && classe(porRota.get(k)) === 'sempre');
if (novas.length) {
  console.error(`\nRotas de escrita sem auditoria que não estão em ${ficheiroLacunas} (corrija ou acrescente com o motivo):`);
  console.error(JSON.stringify(Object.fromEntries(novas.map((k) => [k, `${classe(porRota.get(k))}: por decidir`])), null, 2));
}
if (resolvidas.length) {
  console.warn(`\nAviso: estas rotas parecem auditar sempre; se foram corrigidas, tire-as de ${ficheiroLacunas}:\n  ${resolvidas.join('\n  ')}`);
}
process.exit(novas.length ? 1 : 0);
