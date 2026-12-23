import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { aplicarMigracoes } from '../../src/bd/migracoes.js';

// Dados do catálogo nacional dos planos curriculares (migrações 041 e 050 a 056)
let bd;
const um = async (sql, p) => (await bd.query(sql, p)).rows[0];
const todos = async (sql, p) => (await bd.query(sql, p)).rows;
const total = (curso, classe) => um(`SELECT sum(carga_horaria_semanal)::int AS t FROM catalogo_plano_disciplinas
                                     WHERE curso = $1 AND classe_codigo = $2`, [curso, classe]).then((r) => r.t);

beforeAll(async () => {
  bd = new PGlite();
  await aplicarMigracoes(bd);
}, 60000);

describe('Catálogo dos planos curriculares, com os dados', () => {
  it('tem os cursos, as disciplinas e as grelhas esperados', async () => {
    expect(await um('SELECT count(*)::int AS n FROM catalogo_cursos')).toEqual({ n: 58 });
    expect(await um('SELECT count(*)::int AS n FROM catalogo_planos')).toEqual({ n: 207 });
    expect(await um('SELECT count(*)::int AS n FROM catalogo_disciplinas')).toEqual({ n: 310 });
    expect(await um(`SELECT count(*)::int AS n FROM catalogo_cursos WHERE ramo = 'tecnico_profissional'`)).toEqual({ n: 49 });
  });

  it('o técnico médio segue os tempos do DP 167/23 (32, 32, 32 e 28)', async () => {
    for (const curso of ['c001', 'c018']) {
      expect([await total(curso, '10'), await total(curso, '11'), await total(curso, '12'), await total(curso, '13')]).toEqual([32, 32, 32, 28]);
    }
    // A 13.ª tem Projecto Tecnológico além do estágio
    const d13 = await todos(`SELECT d.nome FROM catalogo_plano_disciplinas pd JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina
                             WHERE pd.curso = 'c001' AND pd.classe_codigo = '13'`);
    expect(d13.map((x) => x.nome).join(' | ')).toMatch(/Projecto Tecnológico/);
  });

  it('cada grelha só tem disciplinas do seu curso, com componente no técnico-profissional', async () => {
    const semComponente = await um(`SELECT count(*)::int AS n FROM catalogo_plano_disciplinas pd JOIN catalogo_cursos c ON c.codigo = pd.curso
                                    WHERE c.ramo = 'tecnico_profissional' AND pd.componente IS NULL`);
    expect(semComponente).toEqual({ n: 0 });
    const contabilidade = await todos(`SELECT DISTINCT disciplina FROM catalogo_plano_disciplinas WHERE curso = 'c001'`);
    const enfermagem = await todos(`SELECT DISTINCT disciplina FROM catalogo_plano_disciplinas WHERE curso = 'c045'`);
    expect(contabilidade.length).toBeGreaterThan(10);
    expect(enfermagem.map((x) => x.disciplina)).not.toEqual(contabilidade.map((x) => x.disciplina));
  });

  it('marca as fontes não oficiais e as grelhas incompletas', async () => {
    expect(await um(`SELECT f.oficial FROM catalogo_planos p JOIN catalogo_fontes f ON f.codigo = p.fonte
                     WHERE p.curso = 'c001' AND p.classe_codigo = '10'`)).toEqual({ oficial: false });
    expect(await um(`SELECT f.oficial FROM catalogo_planos p JOIN catalogo_fontes f ON f.codigo = p.fonte
                     WHERE p.curso = 'c032' AND p.classe_codigo = '7'`)).toEqual({ oficial: true });
    // Saúde: as disciplinas dos folhetos contam como válidas e já todas têm tempos
    expect((await todos(`SELECT curso || '|' || classe_codigo AS g FROM catalogo_planos
                          WHERE curso IN ('c044', 'c045', 'c046', 'c047') AND NOT completo ORDER BY 1`)).map((r) => r.g))
      .toEqual([]);
    // Enfermagem: a componente técnica segue o folheto (12.ª com 12 disciplinas e Estágio Parcelar; 13.ª só PT e estágio)
    const enf12 = await todos(`SELECT d.nome, pd.carga_horaria_semanal AS t FROM catalogo_plano_disciplinas pd
      JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina WHERE pd.curso = 'c045' AND pd.classe_codigo = '12'`);
    expect(enf12.length).toBe(12);
    expect(enf12.find((r) => r.nome === 'Farmacologia').t).toBe(2);
    expect(enf12.find((r) => r.nome === 'Técnicas de Enfermagem').t).toBe(4);
    const enf10 = (await todos(`SELECT d.nome FROM catalogo_plano_disciplinas pd JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina
      WHERE pd.curso = 'c045' AND pd.classe_codigo = '10' AND pd.componente = 'tecnica'`)).map((r) => r.nome).sort();
    expect(enf10).toEqual(['Anatomia e Fisiologia Humana', 'Enfermagem em Saúde Colectiva', 'Informação, Educação e Comunicação',
      'Ética e Deontologia']);
    expect([await total('c045', '10'), await total('c045', '11'), await total('c045', '12'), await total('c045', '13')])
      .toEqual([36, 48, 45, 24]);
    expect(await um(`SELECT count(*)::int AS n FROM catalogo_plano_disciplinas WHERE curso = 'c045' AND classe_codigo = '13'`))
      .toEqual({ n: 2 });
    // Totais fora dos limites explicados na nota da grelha
    expect(await um(`SELECT total_fonte, nota FROM catalogo_planos WHERE curso = 'c022' AND classe_codigo = '11'`))
      .toEqual({ total_fonte: 42, nota: 'A fonte dá 42 tempos nesta classe, acima do limite habitual.' });
    expect(await um(`SELECT nota FROM catalogo_planos WHERE curso = 'c007' AND classe_codigo = '9'`))
      .toEqual({ nota: 'A soma inclui o Estágio Curricular Supervisionado (10 tempos), como na fonte.' });
    expect(await um(`SELECT count(*)::int AS n FROM catalogo_planos WHERE curso IN ('c002', 'c004', 'c006') AND nota IS NOT NULL`))
      .toEqual({ n: 12 });
    expect(await um(`SELECT total_fonte, nota IS NOT NULL AS tem_nota FROM catalogo_planos WHERE curso = 'c010' AND classe_codigo = '12'`))
      .toEqual({ total_fonte: 32, tem_nota: true });
  });

  it('os cursos de saúde têm as componentes sociocultural e científica, além da técnica', async () => {
    const nomes = async (curso, classe) => (await todos(`SELECT d.nome FROM catalogo_plano_disciplinas pd
      JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina WHERE pd.curso = $1 AND pd.classe_codigo = $2 ORDER BY pd.ordem`, [curso, classe]))
      .map((r) => r.nome);
    // Fisioterapia, 10.ª classe: as disciplinas que a escola indicou estão todas
    const fisio10 = await nomes('c047', '10');
    for (const d of ['Formação de Atitudes Integradoras', 'Física', 'Química', 'Matemática', 'Língua Estrangeira (Inglês ou Francês)',
      'Informação, Educação e Comunicação', 'Anatomia e Fisiologia Humana', 'Educação Física']) expect(fisio10).toContain(d);
    expect(fisio10.length).toBe(12);
    expect(fisio10[0]).toBe('Língua Portuguesa');
    for (const curso of ['c044', 'c045', 'c046', 'c047']) {
      const comps = await todos(`SELECT DISTINCT componente FROM catalogo_plano_disciplinas WHERE curso = $1 AND classe_codigo = '10'`, [curso]);
      expect(comps.map((c) => c.componente).sort()).toEqual(['cientifica', 'sociocultural', 'tecnica']);
    }
    expect(await nomes('c047', '11')).toContain('Estudo do Movimento Humano');
    expect(await um(`SELECT nomes_originais FROM catalogo_disciplinas WHERE codigo = 'd048'`))
      .toEqual({ nomes_originais: ['Química Geral', 'Química Orgânica'] });
  });

  it('o Primário e o I Ciclo geral ficam sem curso; os pós-laborais são cursos à parte', async () => {
    expect((await todos('SELECT codigo FROM catalogo_cursos WHERE NOT com_curso ORDER BY 1')).map((r) => r.codigo))
      .toEqual(['c040', 'c041', 'c042', 'c043', 'c049']);
    expect((await todos('SELECT codigo FROM catalogo_cursos WHERE pos_laboral ORDER BY 1')).map((r) => r.codigo))
      .toEqual(['c002', 'c004', 'c006']);
  });

  it('a Iniciação tem as seis áreas do programa do MED (17 tempos)', async () => {
    expect(await um(`SELECT ciclo, ramo, com_curso FROM catalogo_cursos WHERE codigo = 'c049'`))
      .toEqual({ ciclo: 'primario', ramo: 'geral', com_curso: false });
    expect(await total('c049', 'INI')).toBe(17);
  });

  it('a Formação de Professores do I Ciclo segue o plano de 2019, com oito especialidades da 10.ª à 13.ª', async () => {
    const fp = await todos(`SELECT codigo FROM catalogo_cursos WHERE area = 'Formação de Professores' ORDER BY 1`);
    expect(fp.map((r) => r.codigo)).toEqual(['c050', 'c051', 'c052', 'c053', 'c054', 'c055', 'c056', 'c057', 'c058', 'c059']);
    expect(await um(`SELECT nome FROM catalogo_cursos WHERE codigo = 'c050'`))
      .toEqual({ nome: 'Formação de Professores do I Ciclo / Português e Educação Moral e Cívica' });
    // Já não há notas de semestres e as disciplinas do plano antigo saíram das grelhas
    expect(await um(`SELECT count(*)::int AS n FROM catalogo_planos WHERE nota LIKE 'Plano por semestres%'`)).toEqual({ n: 0 });
    const pt10 = await todos(`SELECT d.nome, pd.carga_horaria_semanal AS t, pd.componente FROM catalogo_plano_disciplinas pd
      JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina WHERE pd.curso = 'c050' AND pd.classe_codigo = '10' ORDER BY pd.ordem`);
    expect(pt10.find((r) => r.nome === 'Língua Portuguesa')).toEqual({ nome: 'Língua Portuguesa', t: 6, componente: 'tecnica' });
    expect(pt10.map((r) => r.nome)).not.toContain('Geografia');
    expect(pt10.find((r) => r.nome === 'Psicologia do Desenvolvimento e da Aprendizagem')).toMatchObject({ t: 4, componente: 'cientifica' });
    const totais = async (curso) => Promise.all(['10', '11', '12', '13'].map((c) => total(curso, c)));
    expect(await totais('c054')).toEqual([30, 34, 28, 26]);
    expect(await totais('c057')).toEqual([31, 32, 28, 27]);
    expect(await um(`SELECT total_fonte FROM catalogo_planos WHERE curso = 'c054' AND classe_codigo = '11'`)).toEqual({ total_fonte: 31 });
    expect((await um(`SELECT nota FROM catalogo_planos WHERE curso = 'c051' AND classe_codigo = '11'`)).nota)
      .toMatch(/^Na 11\.ª, Metodologia de Ensino do Francês e Metodologia de Ensino da Educação Moral e Cívica alternam por semana/);
  });

  it('o Magistério Primário tem as opções Pré-Escolar e Ensino Primário, da 10.ª à 13.ª', async () => {
    const totais = async (curso) => Promise.all(['10', '11', '12', '13'].map((c) => total(curso, c)));
    expect(await totais('c058')).toEqual([30, 29, 30, 30]);
    expect(await totais('c059')).toEqual([30, 30, 30, 30]);
    const nomes = (await todos(`SELECT d.nome FROM catalogo_plano_disciplinas pd JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina
      WHERE pd.curso = 'c058' AND pd.classe_codigo = '11' AND pd.componente = 'tecnica' ORDER BY pd.ordem`)).map((r) => r.nome);
    expect(nomes).toEqual(['Metodologia de Ensino da Literatura Infantil', 'Metodologia de Ensino do Estudo do Meio',
      'Metodologia de Ensino das Línguas Nacionais', 'Prática Pedagógica e Seminários']);
    expect(await um(`SELECT nota FROM catalogo_planos WHERE curso = 'c059' AND classe_codigo = '13'`))
      .toEqual({ nota: 'A 13.ª tem 30 tempos: Estágios e Seminários contam 20 + 5.' });
    expect(await um(`SELECT url, oficial FROM catalogo_fontes WHERE codigo = 'inide-ensino-secundario-pedagogico-2019'`))
      .toEqual({ url: null, oficial: true });
  });

  it('os nomes unificados guardam os nomes como estão nas fontes', async () => {
    const lp = await um(`SELECT nome, nomes_originais FROM catalogo_disciplinas WHERE codigo = 'd001'`);
    expect(lp).toEqual({ nome: 'Língua Portuguesa', nomes_originais: ['Português'] });
  });
});
