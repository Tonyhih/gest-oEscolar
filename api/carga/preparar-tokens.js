// Prepara os dados do teste de carga: um token por professor (com as suas turmas e disciplinas por lançar)
// e por director. Os tokens saem do mesmo código da API (iniciarSessao), assinados com o JWT_SECRET local.
// Recusa-se a correr numa base cujo nome não contenha «carga».
//
//   DATABASE_URL=postgres://...@127.0.0.1:5433/carga JWT_SECRET=... node carga/preparar-tokens.js saida.json
import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { usarPapelPlataforma } from '../src/bd/permissoes.js';
import { iniciarSessao } from '../src/services/autenticacao.js';

const [saida] = process.argv.slice(2);
const { DATABASE_URL, JWT_SECRET } = process.env;
if (!saida || !DATABASE_URL || !JWT_SECRET) {
  console.error('Uso: DATABASE_URL=... JWT_SECRET=... node carga/preparar-tokens.js saida.json');
  process.exit(1);
}
const cliente = new pg.Client({ connectionString: DATABASE_URL });
await cliente.connect();
// Com a RLS (migração 025), ligado como a API só vê todas as escolas no papel da plataforma
await usarPapelPlataforma(cliente);
try {
  const { rows: [{ bd }] } = await cliente.query('SELECT current_database() AS bd');
  if (!bd.includes('carga')) throw new Error(`Recusado: a base ${bd} não é de carga.`);
  const config = { jwt: { segredo: JWT_SECRET, expira: '12h' } };
  const token = (id) => iniciarSessao(config, { id, sessaoVersao: 0 }).token;

  // Professores e as suas grelhas (turma × disciplina). Nas disciplinas 1 a 6 já há notas: gravar é corrigir.
  const { rows: atrib } = await cliente.query(`
    SELECT p.utilizador_id, a.turma_id, a.disciplina_id
    FROM atribuicoes a JOIN professores p ON p.id = a.professor_id
    ORDER BY p.utilizador_id`);
  const porProfessor = new Map();
  for (const r of atrib) {
    if (!porProfessor.has(r.utilizador_id)) porProfessor.set(r.utilizador_id, []);
    porProfessor.get(r.utilizador_id).push({ turma: r.turma_id, disciplina: r.disciplina_id });
  }
  const professores = [...porProfessor].map(([id, aulas]) => ({ token: token(id), aulas }));

  // Directores: uma turma da escola para pedir a pauta em PDF
  const { rows: dirs } = await cliente.query(`
    SELECT u.id, (SELECT t.id FROM turmas t WHERE t.escola_id = u.escola_id ORDER BY t.nome LIMIT 1) AS turma
    FROM utilizadores u WHERE u.perfil = 'director'`);
  const directores = dirs.map((d) => ({ token: token(d.id), turma: d.turma }));

  writeFileSync(saida, JSON.stringify({ professores, directores }));
  console.log(`${professores.length} professores (com ${atrib.length} grelhas) e ${directores.length} directores em ${saida}`);
} finally {
  await cliente.end();
}
