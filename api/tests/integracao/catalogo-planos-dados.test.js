import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { aplicarMigracoes } from '../../src/bd/migracoes.js';

// Dados do catálogo nacional dos planos curriculares (migrações 041, 050, 051 e 052)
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
    expect(await um('SELECT count(*)::int AS n FROM catalogo_cursos')).toEqual({ n: 47 });
    expect(await um('SELECT count(*)::int AS n FROM catalogo_planos')).toEqual({ n: 166 });
    expect(await um('SELECT count(*)::int AS n FROM catalogo_disciplinas')).toEqual({ n: 255 });
    expect(await um(`SELECT count(*)::int AS n FROM catalogo_cursos WHERE ramo = 'tecnico_profissional'`)).toEqual({ n: 39 });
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
    // Saúde: as disciplinas dos folhetos contam como válidas; só ficam incompletas as grelhas sem tempos
    expect((await todos(`SELECT curso || '|' || classe_codigo AS g FROM catalogo_planos
                          WHERE curso IN ('c044', 'c045', 'c046', 'c047') AND NOT completo ORDER BY 1`)).map((r) => r.g))
      .toEqual(['c045|12', 'c045|13']);
    // Enfermagem: os tempos da 12.ª e da Gestão na 13.ª vêm da proposta dos ITS
    const enf12 = await todos(`SELECT d.nome, pd.carga_horaria_semanal AS t FROM catalogo_plano_disciplinas pd
      JOIN catalogo_disciplinas d ON d.codigo = pd.disciplina WHERE pd.curso = 'c045' AND pd.classe_codigo = '12' AND pd.carga_horaria_semanal IS NOT NULL`);
    expect(enf12.length).toBe(8);
    expect(enf12.find((r) => r.nome === 'Farmacologia').t).toBe(3);
    expect(await total('c045', '12')).toBe(22);
    expect(await total('c045', '13')).toBe(28);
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
      .toEqual(['c040', 'c041', 'c042', 'c043']);
    expect((await todos('SELECT codigo FROM catalogo_cursos WHERE pos_laboral ORDER BY 1')).map((r) => r.codigo))
      .toEqual(['c002', 'c004', 'c006']);
  });

  it('os nomes unificados guardam os nomes como estão nas fontes', async () => {
    const lp = await um(`SELECT nome, nomes_originais FROM catalogo_disciplinas WHERE codigo = 'd001'`);
    expect(lp).toEqual({ nome: 'Língua Portuguesa', nomes_originais: ['Português'] });
  });
});
