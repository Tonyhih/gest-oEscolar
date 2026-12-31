import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A } from './contexto.js';
// O gerador da página, tal e qual: o que ele faz tem de servir à API
import { resolver } from '../../../web/src/dominio/horario/resolver.js';
import { PROPOSTAS, avaliar, horariosDaGrelha, montarProblema, noOposto } from '../../../web/src/dominio/horario/problema.js';

let ctx, dados, efId;
beforeAll(async () => {
  ctx = await criarContexto();
  const antes = (await ctx.como(A.director).get('/horario')).body;
  // O seed não tem Educação Física: uma disciplina com professor passa a chamar-se assim
  efId = antes.turmas.filter((t) => t.ciclo !== 'primario').flatMap((t) => t.disciplinas).find((d) => d.professor && d.carga && d.nome !== 'Matemática').id;
  await ctx.todos(`UPDATE disciplinas SET nome = 'Educação Física' WHERE id = $1 RETURNING id`, [efId]);
  dados = (await ctx.como(A.director).get('/horario')).body;
}, 60000);

function gerar() {
  const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
  const g = resolver({ nProfessores: p.professores.length, turmas: p.turmas, livre: p.livre, fixas: p.turmas.map(() => Array(66).fill(0)), base: null,
    ajustar: false, pesos: PROPOSTAS[0].pesos, passos: 1e6, semente: 3 });
  expect(avaliar(p, g).valido).toBe(true);
  return horariosDaGrelha(p, g);
}
const corpo = (horarios) => ({ anoLectivo: dados.anoLectivo.id, aulasAoSabado: false, indisponibilidades: [], horarios });

describe('Educação Física no período oposto (RF126)', { timeout: 60000 }, () => {
  it('a página recebe quais as turmas em que é no período oposto: I e II Ciclo', () => {
    const casos = dados.turmas.flatMap((t) => t.disciplinas.filter((d) => d.id === efId).map((d) => [t.ciclo !== 'primario', d.oposto]));
    expect(casos.some(([secundario]) => secundario)).toBe(true);
    for (const [secundario, oposto] of casos) expect(oposto).toBe(secundario);
  });

  it('grava, lê igual, publica e aparece à parte no horário da turma e no PDF; no turno da turma é recusada', async () => {
    const horarios = gerar();
    const doOposto = horarios.flatMap((h) => h.disciplinas.flatMap((d) => d.lugares.filter(noOposto)));
    expect(doOposto.length).toBeGreaterThan(0);
    const r = await ctx.como(A.director).put('/horario').send(corpo(horarios));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const lido = (await ctx.como(A.director).get('/horario')).body;
    const plano = (hs) => hs.flatMap((h) => h.disciplinas.flatMap((d) => d.lugares.map((l) => `${h.turma} ${d.disciplina} ${l}`))).sort();
    expect(plano(lido.horarios)).toEqual(plano(horarios));
    // A base de dados sabe a hora verdadeira
    const periodos = await ctx.todos(`SELECT DISTINCT turno, periodo FROM aulas WHERE oposto`);
    for (const { turno, periodo } of periodos) expect(periodo).toBe(turno === 'manha' ? 'tarde' : 'manha');

    const p = await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id });
    expect([p.status, p.body.actual]).toEqual([200, true]);
    const pdf = await ctx.como(A.director).get('/horario/pdf').query({ vista: 'turmas' });
    expect(pdf.status).toBe(200);

    const mau = JSON.parse(JSON.stringify(horarios));
    const ef = mau.flatMap((h) => h.disciplinas).find((d) => d.lugares.some(noOposto));
    ef.lugares = ef.lugares.map((l) => l - 36);
    const recusado = await ctx.como(A.director).put('/horario').send(corpo(mau));
    expect([recusado.status, recusado.body.codigo]).toEqual([422, 'REGRA']);
  });

  it('um horário publicado antes desta mudança, sem «oposto», continua a ver-se', async () => {
    await ctx.todos(`UPDATE horarios_publicados SET aulas = (SELECT jsonb_agg(a - 'oposto') FROM jsonb_array_elements(aulas) a) RETURNING ano_lectivo_id`);
    const eu = await ctx.como(A.adao).get('/professores/eu/horario');
    expect(eu.status).toBe(200);
    expect(eu.body.horario.blocos.length).toBeGreaterThan(0);
  });

  it('duas fichas com o mesmo nome: a API recusa pô-las à mesma hora e o PDF junta-as numa folha', async () => {
    const [x, y] = await ctx.todos(`SELECT a.professor_id AS a, o.professor_id AS b FROM aulas a JOIN aulas o ON o.ano_lectivo_id = a.ano_lectivo_id AND o.turma_id <> a.turma_id
      AND o.professor_id <> a.professor_id AND o.periodo = a.periodo AND o.dia = a.dia AND o.tempo = a.tempo LIMIT 1`).then(([r]) => [r?.a, r?.b]);
    expect(x, 'o seed precisa de duas turmas com aulas à mesma hora').toBeDefined();
    const envio = corpo((await ctx.como(A.director).get('/horario')).body.horarios);
    await ctx.todos(`UPDATE utilizadores SET nome = 'Ana Repetida' WHERE id IN (SELECT utilizador_id FROM professores WHERE id = ANY($1::uuid[])) RETURNING id`, [[x, y]]);
    const r = await ctx.como(A.director).put('/horario').send(envio);
    expect([r.status, r.body.codigo]).toEqual([422, 'REGRA']);
    expect(JSON.stringify(r.body)).toContain('duas fichas com o nome Ana Repetida');
    const pdf = await ctx.como(A.director).get('/horario/pdf').query({ vista: 'professores', id: y }).buffer(true)
      .parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect([pdf.status, pdf.body.toString('latin1').match(/\/Type \/Page\b/g).length]).toEqual([200, 1]);
  });
});
