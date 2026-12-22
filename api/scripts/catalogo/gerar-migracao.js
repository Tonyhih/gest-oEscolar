// Gera o SQL que carrega o catálogo nacional dos planos curriculares (migração 040) a partir dos ficheiros
// em api/dados/planos-curriculares/: cursos.csv, disciplinas.csv e planos.csv.
//
//   node scripts/catalogo/gerar-migracao.js > migrations/0NN_catalogo_planos_dados.sql
//
// O SQL usa INSERT … ON CONFLICT DO UPDATE: para corrigir uma grelha, corrige-se o CSV e gera-se uma
// migração nova (as migrações já aplicadas não se alteram). Os planos que as escolas já gravaram não mudam.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lerCsv } from './csv.js';
import { FONTES, CURSOS_DE_FORA, NOTAS_DOS_PLANOS } from './fontes.js';

const PASTA = fileURLToPath(new URL('../../dados/planos-curriculares/', import.meta.url));
const ler = (nome) => lerCsv(readFileSync(`${PASTA}${nome}`, 'utf8'));

/** Literal SQL de texto (ou NULL). Só para dados do catálogo, gerados aqui e revistos no PR. */
const txt = (v) => (v === null || v === undefined || v === '' ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (v === '' || v === null || v === undefined ? 'NULL' : String(Number.parseInt(v, 10)));
const bool = (v) => (v ? 'true' : 'false');
const arr = (lista) => (lista.length ? `ARRAY[${lista.map(txt).join(', ')}]::text[]` : `'{}'::text[]`);
const codigo = (id) => id.toLowerCase();

const COMPONENTES = new Set(['geral', 'especifica', 'opcao', 'sociocultural', 'cientifica', 'tecnica']);
const CLASSES = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']);

export function gerarSql({ cursos, disciplinas, planos }) {
  const fontePorUrl = new Map(FONTES.map((f) => [f.url, f]));
  const cursosDentro = cursos.filter((c) => !CURSOS_DE_FORA.has(c.curso_id));
  for (const c of cursosDentro) {
    if (!fontePorUrl.has(c.fonte)) throw new Error(`Fonte sem título em fontes.js: ${c.fonte}`);
    if (!['primario', 'i_ciclo', 'ii_ciclo'].includes(c.ciclo)) throw new Error(`Ciclo desconhecido em ${c.curso_id}: ${c.ciclo}`);
  }
  const idsCursos = new Set(cursosDentro.map((c) => c.curso_id));
  const linhas = planos.filter((p) => idsCursos.has(p.curso_id));
  for (const p of linhas) {
    if (!CLASSES.has(p.classe)) throw new Error(`Classe desconhecida em ${p.curso_id}: ${p.classe}`);
    if (p.componente && !COMPONENTES.has(p.componente)) throw new Error(`Componente desconhecida: ${p.componente}`);
  }
  // Só as disciplinas usadas por algum plano do catálogo
  const usadas = new Set(linhas.map((p) => p.disciplina_id));
  const discDentro = disciplinas.filter((d) => usadas.has(d.disciplina_id));
  const fontesUsadas = FONTES.filter((f) => cursosDentro.some((c) => c.fonte === f.url));

  const out = [
    '-- Dados do catálogo nacional dos planos curriculares (tabelas na migração 040).',
    '-- Gerado por api/scripts/catalogo/gerar-migracao.js a partir de api/dados/planos-curriculares/. Não editar à mão.',
    `-- ${cursosDentro.length} cursos, ${discDentro.length} disciplinas, ${new Set(linhas.map((p) => `${p.curso_id}|${p.classe}`)).size} grelhas.`,
    '',
  ];

  out.push('INSERT INTO catalogo_fontes (codigo, titulo, url, oficial, nota) VALUES');
  out.push(fontesUsadas.map((f) => `  (${txt(f.codigo)}, ${txt(f.titulo)}, ${txt(f.url)}, ${bool(f.oficial)}, ${txt(f.nota)})`).join(',\n'));
  out.push('ON CONFLICT (codigo) DO UPDATE SET titulo = EXCLUDED.titulo, url = EXCLUDED.url, oficial = EXCLUDED.oficial, nota = EXCLUDED.nota;', '');

  out.push('INSERT INTO catalogo_disciplinas (codigo, nome, sigla, nomes_originais) VALUES');
  out.push(discDentro.map((d) => {
    const originais = d.nomes_na_fonte.split('|').map((s) => s.trim()).filter((s) => s && s !== d.disciplina);
    return `  (${txt(codigo(d.disciplina_id))}, ${txt(d.disciplina)}, ${txt(d.sigla_sugerida)}, ${arr(originais)})`;
  }).join(',\n'));
  out.push('ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, sigla = EXCLUDED.sigla, nomes_originais = EXCLUDED.nomes_originais;', '');

  out.push('INSERT INTO catalogo_cursos (codigo, nome, sigla, ciclo, ramo, area, com_curso, pos_laboral, ordem) VALUES');
  out.push(cursosDentro.map((c, i) => {
    // O Primário e o I Ciclo geral têm um plano por classe, sem curso na escola
    const comCurso = !(c.ramo === 'geral' && (c.ciclo === 'primario' || c.ciclo === 'i_ciclo'));
    const posLaboral = /pós-laboral/i.test(c.curso);
    return `  (${txt(codigo(c.curso_id))}, ${txt(c.curso)}, ${txt(c.sigla_sugerida)}, ${txt(c.ciclo)}, ${txt(c.ramo)}, ${txt(c.area)}, `
      + `${bool(comCurso)}, ${bool(posLaboral)}, ${i + 1})`;
  }).join(',\n'));
  out.push('ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, sigla = EXCLUDED.sigla, ciclo = EXCLUDED.ciclo, ramo = EXCLUDED.ramo,');
  out.push('  area = EXCLUDED.area, com_curso = EXCLUDED.com_curso, pos_laboral = EXCLUDED.pos_laboral, ordem = EXCLUDED.ordem;', '');

  const grelhas = [];
  for (const c of cursosDentro) {
    const classes = [...new Set(linhas.filter((p) => p.curso_id === c.curso_id).map((p) => p.classe))];
    for (const classe of classes) {
      const nota = NOTAS_DOS_PLANOS[`${c.curso_id}|${classe}`];
      const semHoras = linhas.some((p) => p.curso_id === c.curso_id && p.classe === classe && !p.tempos_semanais);
      grelhas.push(`  (${txt(codigo(c.curso_id))}, ${txt(classe)}, ${txt(fontePorUrl.get(c.fonte).codigo)}, `
        + `${bool(c.completo === 'True' && !semHoras)}, ${num(nota?.totalFonte)}, ${txt(nota?.texto)})`);
    }
  }
  out.push('INSERT INTO catalogo_planos (curso, classe_codigo, fonte, completo, total_fonte, nota) VALUES');
  out.push(grelhas.join(',\n'));
  out.push('ON CONFLICT (curso, classe_codigo) DO UPDATE SET fonte = EXCLUDED.fonte, completo = EXCLUDED.completo,');
  out.push('  total_fonte = EXCLUDED.total_fonte, nota = EXCLUDED.nota;', '');

  const ordem = new Map();
  out.push('INSERT INTO catalogo_plano_disciplinas (curso, classe_codigo, disciplina, carga_horaria_semanal, componente, nome_original, ordem) VALUES');
  out.push(linhas.map((p) => {
    const chave = `${p.curso_id}|${p.classe}`;
    ordem.set(chave, (ordem.get(chave) ?? 0) + 1);
    return `  (${txt(codigo(p.curso_id))}, ${txt(p.classe)}, ${txt(codigo(p.disciplina_id))}, ${num(p.tempos_semanais)}, `
      + `${txt(p.componente)}, ${txt(p.nome_na_fonte)}, ${ordem.get(chave)})`;
  }).join(',\n'));
  out.push('ON CONFLICT (curso, classe_codigo, disciplina) DO UPDATE SET carga_horaria_semanal = EXCLUDED.carga_horaria_semanal,');
  out.push('  componente = EXCLUDED.componente, nome_original = EXCLUDED.nome_original, ordem = EXCLUDED.ordem;', '');
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(gerarSql({ cursos: ler('cursos.csv'), disciplinas: ler('disciplinas.csv'), planos: ler('planos.csv') }));
}
