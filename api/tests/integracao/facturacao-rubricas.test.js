import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, ADMIN } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';

// Facturação electrónica, entrega 2: cada rubrica com o tipo de operação e o IVA, «nenhuma sem estes dados pode ser
// facturada» e uma escola não vê nem muda as rubricas de outra (pela API e na base de dados, com a RLS).

const ENSINO = { tipoOperacao: 'SE', tratamentoIva: 'isento_ensino' };
const BENS = { tipoOperacao: 'TB', tratamentoIva: 'taxa_normal' };
let ctx, escolaA, escolaB, propina, uniforme, daB;
const ligar = (escolaId, ligada) => ctx.como(ADMIN).put(`/plataforma/escolas/${escolaId}/facturacao`).send({ ligada });
const criar = async (quem, d) => (await ctx.como(quem).post('/financas/rubricas').send({ valor: 1500, ...d })).body;
const listar = async (quem) => (await ctx.como(quem).get('/facturacao/rubricas')).body;
const gravar = (quem, ...rubricas) => ctx.como(quem).put('/facturacao/rubricas').send({ rubricas });
const naBase = (id) => ctx.um('SELECT nome, tipo_operacao, tratamento_iva FROM rubricas WHERE id = $1', [id]);

beforeAll(async () => {
  ctx = await criarContexto();
  escolaA = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).id;
  escolaB = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).id;
  propina = await criar(A.director, { nome: 'Propina', tipo: 'propina', meses: [9, 10] });
  uniforme = await criar(A.director, { nome: 'Uniforme', tipo: 'outro' });
  daB = await criar(B.director, { nome: 'Propina da B', tipo: 'propina', meses: [9] });
}, 60000);

describe('Com o módulo desligado', () => {
  it('as rubricas criam-se como antes, sem dados fiscais, e a API da facturação recusa', async () => {
    expect(propina).toMatchObject({ nome: 'Propina', tipoOperacao: null, tratamentoIva: null });
    expect((await ctx.como(A.director).get('/facturacao/rubricas')).status).toBe(403);
    expect((await gravar(A.director, { id: propina.id, ...ENSINO })).status).toBe(403);
    expect(await naBase(propina.id)).toMatchObject({ tipo_operacao: null });
    // O nome continua livre, porque nada foi facturado
    expect((await ctx.como(A.director).patch(`/financas/rubricas/${uniforme.id}`).send({ nome: 'Uniforme escolar' })).body.nome).toBe('Uniforme escolar');
  });
});

describe('O tipo de operação e o IVA', () => {
  beforeAll(async () => { await ligar(escolaA, true); });

  it('começam por confirmar, com sugestão só para o que é ensino, e contam no que falta', async () => {
    const { regimeIva, rubricas } = await listar(A.director);
    expect(regimeIva).toBeNull();
    expect(rubricas).toEqual([
      { id: propina.id, nome: 'Propina', tipo: 'propina', valor: 1500, classe: null, anoLectivo: propina.anoLectivo, fiscalidade: null, sugestao: ENSINO, naFactura: null },
      { id: uniforme.id, nome: 'Uniforme escolar', tipo: 'outro', valor: 1500, classe: null, anoLectivo: propina.anoLectivo, fiscalidade: null, sugestao: null, naFactura: null },
    ]);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.emFalta).toContain('rubricas');
  });

  it('o director grava-os de uma vez, ficam na auditoria e deixam de faltar', async () => {
    await ctx.como(A.director).put('/facturacao/dados-fiscais')
      .send({ nif: '5000000001', nomeFiscal: 'Colégio Fictício A, Lda', moradaFiscal: 'Rua Inventada, 1', regimeIva: 'geral' });
    const r = await gravar(A.director, { id: propina.id, ...ENSINO }, { id: uniforme.id, ...BENS });
    expect(r.status).toBe(200);
    expect(r.body.rubricas.map((x) => [x.nome, x.fiscalidade, x.sugestao, x.naFactura?.taxa, x.naFactura?.codigoIsencao])).toEqual([
      ['Propina', ENSINO, null, 0, 'M21'], ['Uniforme escolar', BENS, null, 14, null]]);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.emFalta).not.toContain('rubricas');
    const audit = await ctx.um(`SELECT escola_id, depois FROM auditoria WHERE accao = 'gravar_iva_rubricas'`);
    expect(audit.escola_id).toBe(escolaA);
    expect(audit.depois.rubricas.map((x) => x.nome)).toEqual(['Propina', 'Uniforme escolar']);
    await gravar(A.director, { id: propina.id, ...ENSINO });
    expect((await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE accao = 'gravar_iva_rubricas'`)).n).toBe(1);
  });

  it('mudar o regime da escola muda o que vai na factura, sem mexer nas rubricas', async () => {
    await ctx.como(A.director).put('/facturacao/dados-fiscais')
      .send({ nif: '5000000001', nomeFiscal: 'Colégio Fictício A, Lda', moradaFiscal: 'Rua Inventada, 1', regimeIva: 'exclusao' });
    expect((await listar(A.director)).rubricas.map((x) => [x.naFactura.codigoIsencao, x.naFactura.mencao])).toEqual(
      [['M04', 'IVA - Regime de Exclusão'], ['M04', 'IVA - Regime de Exclusão']]);
    expect(await naBase(uniforme.id)).toMatchObject({ tratamento_iva: 'taxa_normal' });
  });

  it('recusa uma isenção que não é da operação e não grava nenhuma do pedido', async () => {
    const r = await gravar(A.director, { id: uniforme.id, tipoOperacao: 'SG', tratamentoIva: 'taxa_normal' }, { id: propina.id, tipoOperacao: 'TB', tratamentoIva: 'isento_ensino' });
    expect(r.status).toBe(422);
    expect((await gravar(A.director, { id: uniforme.id, tipoOperacao: 'SE' })).status).toBe(400);
    expect(await naBase(uniforme.id)).toMatchObject({ tipo_operacao: 'TB' });
  });

  it('só o director os vê e muda', async () => {
    for (const quem of [A.secretaria, A.subAdministrativo, A.subPedagogico, A.adao, ADMIN]) {
      expect((await ctx.como(quem).get('/facturacao/rubricas')).status, quem).toBe(403);
      expect((await gravar(quem, { id: propina.id, ...BENS })).status, quem).toBe(403);
    }
    expect((await ctx.anonimo().get('/api/v1/facturacao/rubricas')).status).toBe(401);
  });

  it('uma rubrica desactivada continua na lista enquanto houver quem a deva', async () => {
    const taxa = await criar(A.director, { nome: 'Exame de recurso', tipo: 'emolumento' });
    const aluno = await ctx.um('SELECT id FROM alunos WHERE escola_id = $1 LIMIT 1', [escolaA]);
    const cobranca = (await ctx.como(A.secretaria).post(`/alunos/${aluno.id}/cobrancas`).send({ rubrica: taxa.id })).body;
    await ctx.como(A.director).patch(`/financas/rubricas/${taxa.id}`).send({ activa: false });
    const nomes = async () => (await listar(A.director)).rubricas.map((x) => x.nome);
    expect(await nomes()).toContain('Exame de recurso');
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.emFalta).toContain('rubricas');
    expect((await ctx.como(A.director).post(`/cobrancas/${cobranca.id}/anular`).send({ motivo: 'Engano na cobrança' })).status).toBe(200);
    expect(await nomes()).not.toContain('Exame de recurso');
  });
});

describe('Nenhuma rubrica sem estes dados pode ser facturada', () => {
  it('a base de dados recusa marcá-la como facturada, meios dados e isenções trocadas', async () => {
    const nova = await criar(A.director, { nome: 'Cartão de estudante', tipo: 'outro' });
    const mudar = (sql) => ctx.bd.query(`UPDATE rubricas SET ${sql} WHERE id = $1`, [nova.id]);
    await expect(mudar('facturada_em = now()')).rejects.toThrow(/rubricas_facturada_completa/);
    await expect(mudar(`tipo_operacao = 'SG'`)).rejects.toThrow(/rubricas_operacao_e_iva/);
    await expect(mudar(`tipo_operacao = 'SG', tratamento_iva = 'isento_ensino'`)).rejects.toThrow(/rubricas_isencao_da_operacao/);
    await expect(mudar(`tipo_operacao = 'SS', tratamento_iva = 'taxa_normal'`)).rejects.toThrow(/tipo_operacao/);
  });

  it('depois de facturada, o nome não muda (na API e na base), mas o valor e o IVA sim', async () => {
    await ctx.bd.query('UPDATE rubricas SET facturada_em = now() WHERE id = $1', [uniforme.id]);
    const r = await ctx.como(A.director).patch(`/financas/rubricas/${uniforme.id}`).send({ nome: 'Bata' });
    expect(r.status).toBe(422);
    expect(r.body.mensagem).toMatch(/já saiu em facturas/);
    await expect(ctx.bd.query(`UPDATE rubricas SET nome = 'Bata' WHERE id = $1`, [uniforme.id])).rejects.toThrow(/o nome não muda/);
    await expect(ctx.bd.query('UPDATE rubricas SET facturada_em = NULL WHERE id = $1', [uniforme.id])).rejects.toThrow(/o nome não muda/);
    await expect(ctx.bd.query('UPDATE rubricas SET tipo_operacao = NULL, tratamento_iva = NULL WHERE id = $1', [uniforme.id]))
      .rejects.toThrow(/rubricas_facturada_completa/);
    expect((await ctx.como(A.director).patch(`/financas/rubricas/${uniforme.id}`).send({ valor: 2000, nome: 'Uniforme escolar' })).status).toBe(200);
    expect((await gravar(A.director, { id: uniforme.id, tipoOperacao: 'TB', tratamentoIva: 'isento_livros' })).status).toBe(200);
  });
});

describe('Uma escola não vê nem muda as rubricas de outra', () => {
  beforeAll(async () => { await ligar(escolaB, true); });

  it('pela API, cada director só vê as suas', async () => {
    const b = await listar(B.director);
    expect(b.rubricas.map((x) => x.id)).toEqual([daB.id]);
    expect(b.regimeIva).toBeNull(); // o regime da A não passa para a B
    expect((await listar(A.director)).rubricas.map((x) => x.id)).not.toContain(daB.id);
    // O que falta numa escola não conta na outra
    expect((await ctx.como(B.director).get('/facturacao/dados-fiscais')).body.emFalta).toContain('rubricas');
  });

  it('pela API, o director da B não muda as da A, e as dele no mesmo pedido também não ficam', async () => {
    const antes = await naBase(propina.id);
    const r = await gravar(B.director, { id: daB.id, ...ENSINO }, { id: propina.id, ...BENS });
    expect(r.status).toBe(404);
    expect(await naBase(propina.id)).toEqual(antes);
    expect(await naBase(daB.id)).toMatchObject({ tipo_operacao: null });
    expect((await gravar(B.director, { id: daB.id, ...ENSINO, escolaId: escolaA })).status).toBe(200);
    const audit = (await ctx.como(A.director).get('/auditoria?entidade=escola&limite=100')).body.dados;
    expect(audit.some((l) => JSON.stringify(l).includes(daB.id))).toBe(false);
  });

  it('na base de dados, sem filtrar pela escola, a RLS só mostra e só deixa mudar as da própria', async () => {
    const antes = await naBase(propina.id);
    await comContexto(ctx.bdApp, ContextoEscola.daEscola(escolaB), async (l) => {
      expect((await l.query('SELECT DISTINCT escola_id FROM rubricas')).rows).toEqual([{ escola_id: escolaB }]);
      const r = await l.query(`UPDATE rubricas SET tipo_operacao = 'SG', tratamento_iva = 'taxa_normal' WHERE id = $1`, [propina.id]);
      expect(r.rowCount ?? r.affectedRows).toBe(0);
    });
    await expect(comContexto(ctx.bdApp, ContextoEscola.daEscola(escolaB), (l) => l.query('UPDATE rubricas SET escola_id = $1', [escolaA])))
      .rejects.toThrow(/row-level security/);
    expect(await naBase(propina.id)).toEqual(antes);
  });

  it('desligar o módulo esconde os dados sem os apagar', async () => {
    await ligar(escolaA, false);
    expect((await ctx.como(A.director).get('/facturacao/rubricas')).status).toBe(403);
    expect(await naBase(propina.id)).toMatchObject({ tipo_operacao: 'SE' });
  });
});
