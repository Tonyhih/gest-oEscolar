import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';

// Catálogo nacional dos planos curriculares (migração 040): igual para todas as escolas, só de leitura para a API
let ctx, escolaA, escolaB;
const TABELAS = ['catalogo_fontes', 'catalogo_disciplinas', 'catalogo_cursos', 'catalogo_planos', 'catalogo_plano_disciplinas'];
const naApi = (contexto, sql, p) => comContexto(ctx.bdApp, contexto, async (l) => (await l.query(sql, p)).rows);

beforeAll(async () => {
  ctx = await criarContexto();
  escolaA = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).id;
  escolaB = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).id;
  // Uma grelha pequena, inserida pelo dono das tabelas (como fará a migração dos dados)
  await ctx.um(`INSERT INTO catalogo_fontes (codigo, titulo, oficial) VALUES ('teste', 'Fonte de teste', false)`);
  await ctx.um(`INSERT INTO catalogo_disciplinas (codigo, nome, sigla) VALUES ('teste-lp', 'Língua Portuguesa (teste)', 'LP')`);
  await ctx.um(`INSERT INTO catalogo_cursos (codigo, nome, sigla, ciclo, ramo) VALUES ('teste-curso', 'Curso de teste', 'TST', 'ii_ciclo', 'tecnico_profissional')`);
  await ctx.um(`INSERT INTO catalogo_planos (curso, classe_codigo, fonte) VALUES ('teste-curso', '10', 'teste')`);
  await ctx.um(`INSERT INTO catalogo_plano_disciplinas (curso, classe_codigo, disciplina, carga_horaria_semanal, componente)
                VALUES ('teste-curso', '10', 'teste-lp', 4, 'sociocultural')`);
}, 60000);

describe('Catálogo dos planos curriculares', () => {
  it('todas as escolas, e também um pedido sem escola, lêem o mesmo catálogo', async () => {
    const sql = `SELECT pd.disciplina, pd.carga_horaria_semanal FROM catalogo_plano_disciplinas pd WHERE pd.curso = 'teste-curso'`;
    const esperado = [{ disciplina: 'teste-lp', carga_horaria_semanal: 4 }];
    expect(await naApi(ContextoEscola.daEscola(escolaA), sql)).toEqual(esperado);
    expect(await naApi(ContextoEscola.daEscola(escolaB), sql)).toEqual(esperado);
    expect(await naApi(ContextoEscola.nenhum(), sql)).toEqual(esperado);
  });

  it('a API não escreve no catálogo, nem com o papel da plataforma', async () => {
    for (const contexto of [ContextoEscola.daEscola(escolaA), ContextoEscola.plataforma()]) {
      await expect(naApi(contexto, `INSERT INTO catalogo_fontes (codigo, titulo, oficial) VALUES ('outra', 'X', true)`))
        .rejects.toThrow(/permission denied|permissão/i);
      for (const t of TABELAS) {
        await expect(naApi(contexto, `DELETE FROM ${t}`), t).rejects.toThrow(/permission denied|permissão/i);
      }
    }
  });

  it('os cursos e as disciplinas que as escolas já têm ficam sem ligação ao catálogo', async () => {
    expect(await ctx.um('SELECT count(*)::int AS n FROM cursos WHERE catalogo_curso IS NOT NULL')).toEqual({ n: 0 });
    expect(await ctx.um('SELECT count(*)::int AS n FROM disciplinas WHERE catalogo_disciplina IS NOT NULL')).toEqual({ n: 0 });
  });

  it('cada escola tem no máximo um curso e uma disciplina por entrada do catálogo', async () => {
    await ctx.um(`INSERT INTO cursos (escola_id, nome, sigla, ramo, catalogo_curso) VALUES ($1, 'Curso de teste', 'TST1', 'tecnico_profissional', 'teste-curso')`, [escolaA]);
    await expect(ctx.um(`INSERT INTO cursos (escola_id, nome, sigla, ramo, catalogo_curso) VALUES ($1, 'Outro', 'TST2', 'tecnico_profissional', 'teste-curso')`, [escolaA]))
      .rejects.toThrow(/cursos_catalogo_unico|duplicate|duplicad/i);
    // Outra escola pode ter o mesmo curso do catálogo
    await ctx.um(`INSERT INTO cursos (escola_id, nome, sigla, ramo, catalogo_curso) VALUES ($1, 'Curso de teste', 'TST1', 'tecnico_profissional', 'teste-curso')`, [escolaB]);
    await ctx.um(`INSERT INTO disciplinas (escola_id, nome, sigla, catalogo_disciplina) VALUES ($1, 'LP teste', 'LPT1', 'teste-lp')`, [escolaA]);
    await expect(ctx.um(`INSERT INTO disciplinas (escola_id, nome, sigla, catalogo_disciplina) VALUES ($1, 'LP teste 2', 'LPT2', 'teste-lp')`, [escolaA]))
      .rejects.toThrow(/disciplinas_catalogo_unico|duplicate|duplicad/i);
  });

  it('o Primário e o I Ciclo geral podem ficar sem curso; o técnico-profissional não', async () => {
    await ctx.um(`INSERT INTO catalogo_cursos (codigo, nome, sigla, ciclo, ramo, com_curso) VALUES ('teste-primario', 'Primário (teste)', 'PRI', 'primario', 'geral', false)`);
    await expect(ctx.um(`INSERT INTO catalogo_cursos (codigo, nome, sigla, ciclo, ramo, com_curso) VALUES ('teste-tec', 'Técnico (teste)', 'TEC', 'i_ciclo', 'tecnico_profissional', false)`))
      .rejects.toThrow(/catalogo_curso_sem_curso/);
  });
});
