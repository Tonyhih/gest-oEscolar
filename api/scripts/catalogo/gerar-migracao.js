// Gera o SQL que carrega o catálogo nacional dos planos curriculares (tabelas na migração 040) a partir de
// api/dados/planos-curriculares/planos-curriculares.csv (uma linha por curso, classe e disciplina).
//
//   node scripts/catalogo/gerar-migracao.js > migrations/0NN_catalogo_planos_dados.sql
//
// O SQL usa INSERT … ON CONFLICT DO UPDATE: para corrigir uma grelha, corrige-se o CSV e gera-se uma
// migração nova (as migrações já aplicadas não se alteram). Os planos que as escolas já gravaram não mudam.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lerCsv } from './csv.js';
import { FONTES, CICLOS_DE_FORA, NOTAS_DOS_PLANOS } from './fontes.js';

export const FICHEIRO = fileURLToPath(new URL('../../dados/planos-curriculares/planos-curriculares.csv', import.meta.url));
export const lerDados = (caminho = FICHEIRO) => lerCsv(readFileSync(caminho, 'utf8'));

/** Literal SQL de texto (ou NULL). Só para dados do catálogo, gerados aqui e revistos no PR. */
const txt = (v) => (v === null || v === undefined || v === '' ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (v === '' || v === null || v === undefined ? 'NULL' : String(Number.parseInt(v, 10)));
const bool = (v) => (v ? 'true' : 'false');
const arr = (lista) => (lista.length ? `ARRAY[${lista.map(txt).join(', ')}]::text[]` : `'{}'::text[]`);
const codigo = (id) => id.toLowerCase();

const COMPONENTES = new Set(['geral', 'especifica', 'opcao', 'sociocultural', 'cientifica', 'tecnica']);
const CLASSES = new Set(['INI', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']);
const CICLOS = new Set(['primario', 'i_ciclo', 'ii_ciclo']);
const RAMOS = new Set(['geral', 'tecnico_profissional']);
const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'na', 'no', 'tecnico', 'tecnica']); // sem acentos

/**
 * Sigla sugerida para um curso: as iniciais das palavras com sentido («Gestão de Recursos Humanos» → GRH),
 * ou as três primeiras letras se houver só uma («Técnico de Contabilidade» → CON); «PL» nos pós-laborais.
 * Repetida, leva um número (a escola pode mudá-la na sua cópia).
 */
export function siglaDoCurso(nome) {
  // «Auxiliar de Construção Civil / Pedreiro» → PED: a especialidade distingue os cursos da mesma família
  if (nome.includes(' / ')) return siglaDoCurso(nome.split(' / ').at(-1));
  const posLaboral = /pós-laboral/i.test(nome);
  const palavras = nome.replace(/\(.*?\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Za-z0-9]+/).filter((p) => p && !PALAVRAS_VAZIAS.has(p.toLowerCase()));
  const base = palavras.length === 1 ? palavras[0].slice(0, 3) : palavras.map((p) => p[0]).join('');
  return `${base.toUpperCase()}${posLaboral ? 'PL' : ''}`;
}

/** Agrupa as linhas do CSV em cursos, disciplinas e grelhas, e valida-as. */
export function lerCatalogo(linhasCsv) {
  const linhas = linhasCsv.filter((l) => !CICLOS_DE_FORA.has(l.ciclo));
  const fontePorUrl = new Map(FONTES.map((f) => [f.url, f]));
  const cursos = new Map();
  const disciplinas = new Map();
  const grelhas = new Map();
  for (const l of linhas) {
    if (!CICLOS.has(l.ciclo)) throw new Error(`Ciclo desconhecido em ${l.curso_id}: ${l.ciclo}`);
    if (!RAMOS.has(l.ramo)) throw new Error(`Ramo desconhecido em ${l.curso_id}: ${l.ramo}`);
    if (!CLASSES.has(l.classe)) throw new Error(`Classe desconhecida em ${l.curso_id}: ${l.classe}`);
    if (l.componente && !COMPONENTES.has(l.componente)) throw new Error(`Componente desconhecida em ${l.curso_id}: ${l.componente}`);
    if (!fontePorUrl.has(l.fonte)) throw new Error(`Fonte sem título em fontes.js: ${l.fonte}`);
    if (l.tempos_semanais && !/^[1-9][0-9]?$/.test(l.tempos_semanais)) throw new Error(`Tempos inválidos em ${l.curso_id}: ${l.tempos_semanais}`);
    const c = cursos.get(l.curso_id) ?? { id: l.curso_id, nome: l.curso, ciclo: l.ciclo, ramo: l.ramo, area: l.area };
    if (c.nome !== l.curso || c.ciclo !== l.ciclo || c.ramo !== l.ramo) throw new Error(`Curso ${l.curso_id} com dados diferentes em linhas diferentes.`);
    cursos.set(l.curso_id, c);
    const d = disciplinas.get(l.disciplina_id) ?? { id: l.disciplina_id, nome: l.disciplina, sigla: l.sigla, originais: new Set() };
    if (d.nome !== l.disciplina || d.sigla !== l.sigla) throw new Error(`Disciplina ${l.disciplina_id} com nomes diferentes.`);
    if (l.nome_na_fonte && l.nome_na_fonte !== l.disciplina) d.originais.add(l.nome_na_fonte);
    disciplinas.set(l.disciplina_id, d);
    const chave = `${l.curso_id}|${l.classe}`;
    const g = grelhas.get(chave) ?? { curso: l.curso_id, classe: l.classe, fonte: fontePorUrl.get(l.fonte), completo: true, linhas: [] };
    // Uma grelha pode juntar componentes de fontes diferentes (na saúde, a técnica vem dos folhetos e as outras da
    // proposta dos ITS); a grelha fica com a fonte da componente técnica.
    if (g.fonte.url !== l.fonte && l.componente === 'tecnica' && !g.linhas.some((x) => x.componente === 'tecnica')) {
      g.fonte = fontePorUrl.get(l.fonte);
    }
    if (l.completo !== 'True' || !l.tempos_semanais) g.completo = false;
    if (g.linhas.some((x) => x.disciplina_id === l.disciplina_id)) throw new Error(`Disciplina repetida na grelha ${chave}: ${l.disciplina_id}`);
    g.linhas.push(l);
    grelhas.set(chave, g);
  }
  // Siglas dos cursos sem repetir
  const usadas = new Set();
  for (const c of cursos.values()) {
    let sigla = siglaDoCurso(c.nome);
    for (let n = 2; usadas.has(sigla); n += 1) sigla = `${siglaDoCurso(c.nome)}${n}`;
    usadas.add(sigla);
    c.sigla = sigla;
  }
  return { cursos: [...cursos.values()], disciplinas: [...disciplinas.values()], grelhas: [...grelhas.values()] };
}

export function gerarSql(linhasCsv) {
  const { cursos, disciplinas, grelhas } = lerCatalogo(linhasCsv);
  const urls = new Set(grelhas.flatMap((g) => g.linhas.map((l) => l.fonte)));
  const fontes = FONTES.filter((f) => urls.has(f.url));
  const out = [
    '-- Dados do catálogo nacional dos planos curriculares (tabelas na migração 040).',
    '-- Gerado por api/scripts/catalogo/gerar-migracao.js a partir de api/dados/planos-curriculares/. Não editar à mão.',
    `-- ${cursos.length} cursos, ${disciplinas.length} disciplinas, ${grelhas.length} grelhas.`,
    '',
  ];

  out.push('INSERT INTO catalogo_fontes (codigo, titulo, url, oficial, nota) VALUES');
  out.push(fontes.map((f) => `  (${txt(f.codigo)}, ${txt(f.titulo)}, ${txt(f.url)}, ${bool(f.oficial)}, ${txt(f.nota)})`).join(',\n'));
  out.push('ON CONFLICT (codigo) DO UPDATE SET titulo = EXCLUDED.titulo, url = EXCLUDED.url, oficial = EXCLUDED.oficial, nota = EXCLUDED.nota;', '');

  out.push('INSERT INTO catalogo_disciplinas (codigo, nome, sigla, nomes_originais) VALUES');
  out.push(disciplinas.map((d) => `  (${txt(codigo(d.id))}, ${txt(d.nome)}, ${txt(d.sigla)}, ${arr([...d.originais].sort())})`).join(',\n'));
  out.push('ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, sigla = EXCLUDED.sigla, nomes_originais = EXCLUDED.nomes_originais;', '');

  out.push('INSERT INTO catalogo_cursos (codigo, nome, sigla, ciclo, ramo, area, com_curso, pos_laboral, ordem) VALUES');
  out.push(cursos.map((c, i) => {
    // O Primário e o I Ciclo geral têm um plano por classe, sem curso na escola
    const comCurso = !(c.ramo === 'geral' && (c.ciclo === 'primario' || c.ciclo === 'i_ciclo'));
    return `  (${txt(codigo(c.id))}, ${txt(c.nome)}, ${txt(c.sigla)}, ${txt(c.ciclo)}, ${txt(c.ramo)}, ${txt(c.area)}, `
      + `${bool(comCurso)}, ${bool(/pós-laboral/i.test(c.nome))}, ${i + 1})`;
  }).join(',\n'));
  out.push('ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, sigla = EXCLUDED.sigla, ciclo = EXCLUDED.ciclo, ramo = EXCLUDED.ramo,');
  out.push('  area = EXCLUDED.area, com_curso = EXCLUDED.com_curso, pos_laboral = EXCLUDED.pos_laboral, ordem = EXCLUDED.ordem;', '');

  out.push('INSERT INTO catalogo_planos (curso, classe_codigo, fonte, completo, total_fonte, nota) VALUES');
  out.push(grelhas.map((g) => {
    const nota = NOTAS_DOS_PLANOS[`${g.curso}|${g.classe}`];
    return `  (${txt(codigo(g.curso))}, ${txt(g.classe)}, ${txt(g.fonte.codigo)}, ${bool(g.completo)}, ${num(nota?.totalFonte)}, ${txt(nota?.texto)})`;
  }).join(',\n'));
  out.push('ON CONFLICT (curso, classe_codigo) DO UPDATE SET fonte = EXCLUDED.fonte, completo = EXCLUDED.completo,');
  out.push('  total_fonte = EXCLUDED.total_fonte, nota = EXCLUDED.nota;', '');

  out.push('INSERT INTO catalogo_plano_disciplinas (curso, classe_codigo, disciplina, carga_horaria_semanal, componente, nome_original, ordem) VALUES');
  out.push(grelhas.flatMap((g) => g.linhas.map((l, i) => `  (${txt(codigo(g.curso))}, ${txt(g.classe)}, ${txt(codigo(l.disciplina_id))}, `
    + `${num(l.tempos_semanais)}, ${txt(l.componente)}, ${txt(l.nome_na_fonte)}, ${i + 1})`)).join(',\n'));
  out.push('ON CONFLICT (curso, classe_codigo, disciplina) DO UPDATE SET carga_horaria_semanal = EXCLUDED.carga_horaria_semanal,');
  out.push('  componente = EXCLUDED.componente, nome_original = EXCLUDED.nome_original, ordem = EXCLUDED.ordem;', '');

  // Tira de cada grelha as disciplinas que saíram do CSV (os INSERT acima só acrescentam ou actualizam)
  out.push('DELETE FROM catalogo_plano_disciplinas pd USING (VALUES');
  out.push(grelhas.map((g) => `  (${txt(codigo(g.curso))}, ${txt(g.classe)}, ${arr(g.linhas.map((l) => codigo(l.disciplina_id)))})`).join(',\n'));
  out.push(') AS g (curso, classe_codigo, disciplinas)');
  out.push('WHERE pd.curso = g.curso AND pd.classe_codigo = g.classe_codigo AND pd.disciplina <> ALL (g.disciplinas);', '');
  // e do catálogo as disciplinas que já nenhuma grelha usa, se nenhuma escola as ligou a uma disciplina sua
  out.push('DELETE FROM catalogo_disciplinas c WHERE NOT EXISTS (SELECT 1 FROM catalogo_plano_disciplinas pd WHERE pd.disciplina = c.codigo)');
  out.push('  AND NOT EXISTS (SELECT 1 FROM disciplinas d WHERE d.catalogo_disciplina = c.codigo);', '');
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(gerarSql(lerDados()));
