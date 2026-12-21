import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, turmaDe, disciplinaDe } from './contexto.js';
import { macPonderada, mtDe, arredondar } from '../../../web/src/util/avaliacao.js';

// Paridade das fórmulas de avaliação (docs/ARCHITECTURE.md §5.3 a; docs/REFACTOR_PLAN.md F0.5; CURRENT_STATE P1).
// A fonte oficial é a base de dados: mac_ponderada (migração 010), a coluna gerada notas.mt (015) e a vista
// v_resultados_disciplina (024). O ecrã do professor pré-visualiza com web/src/util/avaliacao.js. Este teste
// grava notas na base de dados e compara, caso a caso, o que ela calcula com o que o ecrã mostraria.
// Se uma das fórmulas mudar sem a outra, o teste falha.
//
// MFD/CAP e CF no ecrã: média das três MT e CAP × 0,4 + PF × 0,6, arredondadas com arredondar()
// (web/src/views/LancarNotasView.vue e NotasView.vue fazem estas contas com estas funções).

const PESOS_IGUAIS = [20, 20, 20, 20, 20];
const PESOS_DIFERENTES = [10, 20, 30, 20, 20];
const n = (v) => (v === null || v === undefined ? null : Number(v));

// Cada caso: classe, pesos, as três linhas de notas (AC1–AC5, NPP, NPT) e, nas classes de exame, a PF.
// Na 9.ª (classe de exame do ensino geral) o 3.º trimestre só tem MAC (MT = MAC).
const CASOS = [
  { nome: 'normal, AC em falta e MAC com casas decimais', classe: '7', pesos: PESOS_IGUAIS, trimestres: [
    { acs: [12, 14, null, null, null], npp: 11, npt: 10 },
    { acs: [9, 9, 9, 9, 9], npp: 10, npt: 10 },
    { acs: [15, null, null, null, 16], npp: 14, npt: 13 }] },
  { nome: 'normal, média final exactamente 9,5 (arredonda para 10)', classe: '7', pesos: PESOS_IGUAIS, trimestres: [
    { acs: [9, 10, null, null, null], npp: 9, npt: 10 },
    { acs: [9, 10, null, null, null], npp: 9, npt: 10 },
    { acs: [9, 10, null, null, null], npp: 9, npt: 10 }] },
  { nome: 'normal, pesos diferentes e MAC periódico (37/3)', classe: '7', pesos: PESOS_DIFERENTES, trimestres: [
    { acs: [10, 12, 14, null, 8], npp: 12, npt: 11 },
    { acs: [12, 12, 13, null, null], npp: 13, npt: 12 },
    { acs: [7, 8, 6, 9, 10], npp: 8, npt: 9 }] },
  { nome: 'classe de exame: 3.º trimestre só MAC, CF exactamente 11,5 (arredonda para 12)', classe: '9', pesos: PESOS_IGUAIS, pf: 12, trimestres: [
    { acs: [10.5, 11, null, null, null], npp: 10.75, npt: 10.75 },
    { acs: [10.5, 11, null, null, null], npp: 10.75, npt: 10.75 },
    { acs: [10.5, 11, null, null, null], npp: null, npt: null }] },
  { nome: 'classe de exame com negativa na PF', classe: '9', pesos: PESOS_DIFERENTES, pf: 6.5, trimestres: [
    { acs: [14, 13, 12, 15, 16], npp: 12, npt: 14 },
    { acs: [11, null, 13, null, 12], npp: 10, npt: 9 },
    { acs: [13, 14, null, null, null], npp: null, npt: null }] },
];

/** O que o ecrã mostraria para um caso, com as funções de web/src/util/avaliacao.js. */
function previsaoDoEcra(caso) {
  const exame = Boolean(caso.pf !== undefined);
  const linhas = caso.trimestres.map((t, i) => {
    const mac = macPonderada(t.acs, caso.pesos);
    const soMac = exame && i === 2;
    return { mac, mt: soMac ? mac : mtDe(mac, t.npp, t.npt) };
  });
  const media = (linhas[0].mt + linhas[1].mt + linhas[2].mt) / 3;
  const final = exame ? arredondar(media * 0.4 + caso.pf * 0.6) : arredondar(media);
  return { linhas, media, final };
}

let ctx, resultados;
beforeAll(async () => {
  ctx = await criarContexto();
  const professor = (await ctx.um('SELECT id FROM utilizadores WHERE email = $1', [A.adao])).id;
  const disciplina = await disciplinaDe(ctx, 'LDA-101', 'MAT');
  const usadas = { 7: 0, 9: 0 };
  resultados = [];
  for (const caso of CASOS) {
    // Uma matrícula diferente da turma para cada caso
    const turma = await turmaDe(ctx, 'LDA-101', caso.classe);
    const { id: matricula } = await ctx.um(`SELECT id FROM matriculas WHERE turma_id = $1 AND estado = 'activa'
      ORDER BY id OFFSET $2 LIMIT 1`, [turma, usadas[caso.classe]++]);
    for (const [i, t] of caso.trimestres.entries()) {
      // Como o RepositorioNotas.gravarNotas: o MAC é calculado pela base de dados com os pesos da classe
      await ctx.bd.query(`
        INSERT INTO notas (escola_id, matricula_id, disciplina_id, trimestre, ac1, ac2, ac3, ac4, ac5, mac, npp, npt, lancada_por, ano)
        SELECT m.escola_id, m.id, $2, $3, $4::numeric, $5::numeric, $6::numeric, $7::numeric, $8::numeric,
               mac_ponderada(ARRAY[$4::numeric, $5::numeric, $6::numeric, $7::numeric, $8::numeric], $9::smallint[]),
               $10, $11, $12, m.ano
        FROM matriculas m WHERE m.id = $1
        ON CONFLICT (matricula_id, disciplina_id, trimestre, ano) DO UPDATE SET
          ac1 = EXCLUDED.ac1, ac2 = EXCLUDED.ac2, ac3 = EXCLUDED.ac3, ac4 = EXCLUDED.ac4, ac5 = EXCLUDED.ac5,
          mac = EXCLUDED.mac, npp = EXCLUDED.npp, npt = EXCLUDED.npt`,
      [matricula, disciplina, i + 1, ...t.acs, caso.pesos, t.npp, t.npt, professor]);
    }
    if (caso.pf !== undefined) {
      await ctx.bd.query(`INSERT INTO exames (escola_id, matricula_id, disciplina_id, nota, lancada_por)
        SELECT escola_id, id, $2, $3, $4 FROM matriculas WHERE id = $1
        ON CONFLICT (matricula_id, disciplina_id) DO UPDATE SET nota = EXCLUDED.nota`, [matricula, disciplina, caso.pf, professor]);
    }
    const linhas = await ctx.todos(`SELECT trimestre, mac, mt, so_mac FROM notas
      WHERE matricula_id = $1 AND disciplina_id = $2 ORDER BY trimestre`, [matricula, disciplina]);
    const vista = await ctx.um(`SELECT mfd, cf, nota_calculada, trimestres_completos FROM v_resultados_disciplina
      WHERE matricula_id = $1 AND disciplina_id = $2`, [matricula, disciplina]);
    resultados.push({ caso, linhas, vista });
  }
});

describe('Paridade das fórmulas: base de dados (oficial) e pré-visualização do ecrã', { timeout: 60000 }, () => {
  it.each(CASOS.map((c, i) => [c.nome, i]))('%s', (_, i) => {
    const { caso, linhas, vista } = resultados[i];
    const ecra = previsaoDoEcra(caso);
    const exame = caso.pf !== undefined;

    expect(linhas).toHaveLength(3);
    expect(n(vista.trimestres_completos)).toBe(3);
    linhas.forEach((l, k) => {
      expect(l.so_mac, `trimestre ${k + 1}: só MAC`).toBe(exame && k === 2);
      expect(n(l.mac), `trimestre ${k + 1}: MAC`).toBeCloseTo(ecra.linhas[k].mac, 9);
      expect(n(l.mt), `trimestre ${k + 1}: MT`).toBeCloseTo(ecra.linhas[k].mt, 9);
    });
    // MFD (classes normais) ou CAP (classes de exame): a vista guarda a média em mfd
    expect(n(vista.mfd), 'MFD/CAP').toBeCloseTo(ecra.media, 9);
    if (exame) expect(n(vista.cf), 'CF sem arredondar').toBeCloseTo(ecra.media * 0.4 + caso.pf * 0.6, 9);
    // A nota final, arredondada à unidade (9,5 → 10)
    expect(n(vista.nota_calculada), 'nota final').toBe(ecra.final);
  });

  it('os casos de fronteira dão o arredondamento esperado (9,5 → 10 e 11,5 → 12)', () => {
    expect(n(resultados[1].vista.nota_calculada)).toBe(10);
    expect(n(resultados[3].vista.nota_calculada)).toBe(12);
  });
});
