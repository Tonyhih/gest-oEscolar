import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B, ADMIN } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';

// Facturação electrónica, entrega 1: «uma escola não vê nem muda os dados de outra». Prova-se em duas camadas: pela
// API (a escola vem sempre da conta) e na base de dados, com o papel da API e a RLS, como se a API tivesse uma falha.
// Todos os NIF são inventados.

const FISCAIS_A = { nif: '5000000001', nomeFiscal: 'Colégio Fictício A, Lda', moradaFiscal: 'Rua Inventada, 1, Luanda', regimeIva: 'geral' };
const FISCAIS_B = { nif: '5000000002', nomeFiscal: 'Colégio Fictício B, Lda', moradaFiscal: 'Rua Inventada, 2, Huambo', regimeIva: 'simplificado' };

let ctx, escolaA, escolaB;
const ligar = (escolaId, ligada) => ctx.como(ADMIN).put(`/plataforma/escolas/${escolaId}/facturacao`).send({ ligada });
beforeAll(async () => {
  ctx = await criarContexto();
  escolaA = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).id;
  escolaB = (await ctx.um(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).id;
}, 60000);

describe('O interruptor do módulo', () => {
  it('está desligado em todas as escolas e a API recusa o que é da facturação', async () => {
    expect((await ctx.um('SELECT count(*)::int AS n FROM escolas WHERE facturacao_electronica')).n).toBe(0);
    expect((await ctx.como(A.director).get('/escola')).body.facturacaoElectronica).toBe(false);
    for (const r of [await ctx.como(A.director).get('/facturacao/dados-fiscais'),
      await ctx.como(A.director).put('/facturacao/dados-fiscais').send(FISCAIS_A),
      await ctx.como(A.director).post('/facturacao/estabelecimentos').send({ nome: 'Sede', morada: 'Rua Inventada, 1' })]) {
      expect(r.status).toBe(403);
      expect(r.body.mensagem).toMatch(/não está ligada/);
    }
    expect((await ctx.um('SELECT count(*)::int AS n FROM fiscal_escolas')).n).toBe(0);
  });

  it('só a plataforma o muda, só naquela escola, e fica na auditoria dela', async () => {
    expect((await ctx.como(A.director).put(`/plataforma/escolas/${escolaA}/facturacao`).send({ ligada: true })).status).toBe(403);
    expect((await ligar(escolaA, 'sim')).status).toBe(400);
    expect((await ligar('00000000-0000-4000-8000-000000000000', true)).status).toBe(404);
    const r = await ligar(escolaA, true);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ escolaId: escolaA, facturacaoElectronica: true });
    expect((await ctx.como(A.director).get('/escola')).body.facturacaoElectronica).toBe(true);
    expect((await ctx.como(B.director).get('/escola')).body.facturacaoElectronica).toBe(false);
    const escolas = (await ctx.como(ADMIN).get('/plataforma/escolas')).body.dados;
    expect(escolas.find((e) => e.id === escolaA).facturacaoElectronica).toBe(true);
    expect(escolas.find((e) => e.id === escolaB).facturacaoElectronica).toBe(false);
    const audit = (await ctx.como(A.director).get('/auditoria?entidade=escola')).body.dados;
    expect(audit.filter((l) => l.accao === 'ligar_facturacao')).toHaveLength(1);
    expect((await ctx.como(B.director).get('/auditoria?entidade=escola')).body.dados.some((l) => l.accao === 'ligar_facturacao')).toBe(false);
    // Ligar outra vez não muda nada nem repete o registo
    await ligar(escolaA, true);
    expect((await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE accao = 'ligar_facturacao'`)).n).toBe(1);
  });
});

describe('Os dados fiscais da escola', () => {
  it('começam vazios e dizem o que falta', async () => {
    const r = await ctx.como(A.director).get('/facturacao/dados-fiscais');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ dados: null, estabelecimentos: [], emFalta: ['dados_fiscais', 'estabelecimento'] });
  });

  it('o director grava-os e muda-os; o ambiente não é dele', async () => {
    const regras = { multaIva: 'segue_servico', adiantados: 'factura_adiantamento', cabindaTaxaBens: 1, cabindaServicos: 'nacional', papelData: 'registo', recusaComprador: 'mantem', restauracaoCondicoes: [] };
    const r = await ctx.como(A.director).put('/facturacao/dados-fiscais').send({ ...FISCAIS_A, nif: '5000 000 001', ambiente: 'producao' });
    expect(r.status).toBe(200);
    expect(r.body.dados).toEqual({ ...FISCAIS_A, codigoActividade: null, adesaoAgtEm: null, modo: 'factura_recibo', ambiente: 'simulado', regras });
    const completos = { ...FISCAIS_A, codigoActividade: '85100', adesaoAgtEm: '2026-01-15', modo: 'factura_e_recibo' };
    expect((await ctx.como(A.director).put('/facturacao/dados-fiscais').send(completos)).body.dados).toEqual({ ...completos, ambiente: 'simulado', regras });
    expect((await ctx.um('SELECT count(*)::int AS n FROM fiscal_escolas')).n).toBe(1);
    const audit = await ctx.um(`SELECT antes, depois, escola_id FROM auditoria WHERE accao = 'gravar_dados_fiscais' ORDER BY id DESC LIMIT 1`);
    expect(audit).toMatchObject({ escola_id: escolaA, antes: { modo: 'factura_recibo' }, depois: { modo: 'factura_e_recibo' } });
  });

  it('as regras da escola mudam-se uma a uma, ficam na auditoria, e quem não as manda não as apaga', async () => {
    const gravar = async (d) => (await ctx.como(A.director).put('/facturacao/dados-fiscais').send({ ...FISCAIS_A, codigoActividade: '85100', adesaoAgtEm: '2026-01-15', modo: 'factura_e_recibo', ...d }));
    const { body } = await gravar({ regras: { multaIva: 'taxa_normal', restauracaoCondicoes: ['imoveis', 'veiculos', 'facturas_electronicas', 'declaracoes'] } });
    expect(body.dados.regras).toMatchObject({ multaIva: 'taxa_normal', cabindaTaxaBens: 1, restauracaoCondicoes: ['imoveis', 'veiculos', 'facturas_electronicas', 'declaracoes'] });
    expect((await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'gravar_dados_fiscais' ORDER BY id DESC LIMIT 1`)))
      .toMatchObject({ antes: { multaIva: 'segue_servico', restauracaoCondicoes: [] }, depois: { multaIva: 'taxa_normal' } });
    expect((await gravar({})).body.dados.regras.multaIva).toBe('taxa_normal'); // a versão antiga do ecrã não as conhece
    expect((await gravar({ regras: { multaIva: 'segue_servico', restauracaoCondicoes: [] } })).body.dados.regras).toMatchObject({ multaIva: 'segue_servico', restauracaoCondicoes: [] });
    expect((await gravar({ regras: { cabindaTaxaBens: 14 } })).status).toBe(400);
  });

  it('recusa um NIF sem a forma certa, um regime fora da lista e uma adesão no futuro', async () => {
    const gravar = (d) => ctx.como(A.director).put('/facturacao/dados-fiscais').send({ ...FISCAIS_A, ...d });
    expect((await gravar({ nif: '999999999' })).status).toBe(422);
    expect((await gravar({ regimeIva: 'caixa' })).status).toBe(400);
    expect((await gravar({ codigoActividade: 'abc' })).status).toBe(400);
    expect((await gravar({ adesaoAgtEm: '2099-01-01' })).status).toBe(422);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.dados.codigoActividade).toBe('85100');
  });

  it('os outros perfis da escola não os vêem nem os mudam', async () => {
    for (const quem of [A.secretaria, A.subAdministrativo, A.subPedagogico, A.adao]) {
      expect((await ctx.como(quem).get('/facturacao/dados-fiscais')).status, quem).toBe(403);
      expect((await ctx.como(quem).put('/facturacao/dados-fiscais').send(FISCAIS_A)).status, quem).toBe(403);
      expect((await ctx.como(quem).post('/facturacao/estabelecimentos').send({ nome: 'X1', morada: 'Rua Inventada, 9' })).status, quem).toBe(403);
    }
    expect((await ctx.como(ADMIN).get('/facturacao/dados-fiscais')).status).toBe(403);
    expect((await ctx.anonimo().get('/api/v1/facturacao/dados-fiscais')).status).toBe(401);
  });

  it('estabelecimentos: cria, completa o código, desactiva; nome e código não se repetem', async () => {
    const criar = (d) => ctx.como(A.director).post('/facturacao/estabelecimentos').send({ morada: 'Rua Inventada, 1', ...d });
    const sede = await criar({ nome: 'Sede' });
    expect(sede.status).toBe(201);
    expect(sede.body).toEqual({ id: expect.any(String), nome: 'Sede', morada: 'Rua Inventada, 1', codigoAgt: null, activo: true });
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.emFalta).toEqual(['codigo_estabelecimento']);
    expect((await criar({ nome: 'sede' })).status).toBe(409);
    const mudar = (id, d) => ctx.como(A.director).patch(`/facturacao/estabelecimentos/${id}`).send(d);
    expect((await mudar(sede.body.id, { codigoAgt: '1' })).body.codigoAgt).toBe('1');
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.emFalta).toEqual([]);
    expect((await criar({ nome: 'Anexo', codigoAgt: '1' })).status).toBe(409);
    expect((await mudar(sede.body.id, {})).status).toBe(400);
    const anexo = (await criar({ nome: 'Anexo', codigoAgt: '2' })).body;
    expect((await mudar(anexo.id, { activo: false })).body.activo).toBe(false);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body.estabelecimentos.map((e) => [e.nome, e.activo]))
      .toEqual([['Sede', true], ['Anexo', false]]);
  });
});

describe('Uma escola não vê nem muda os dados de outra', () => {
  let sedeA, sedeB, antesA;
  beforeAll(async () => {
    await ligar(escolaB, true);
    await ctx.como(B.director).put('/facturacao/dados-fiscais').send(FISCAIS_B);
    sedeB = (await ctx.como(B.director).post('/facturacao/estabelecimentos').send({ nome: 'Sede', morada: 'Rua Inventada, 2', codigoAgt: '1' })).body;
    antesA = (await ctx.como(A.director).get('/facturacao/dados-fiscais')).body;
    sedeA = antesA.estabelecimentos.find((e) => e.nome === 'Sede');
  });

  it('pela API, cada director lê só os da sua escola (o mesmo nome e código nas duas não chocam)', async () => {
    expect(sedeB).toMatchObject({ nome: 'Sede', codigoAgt: '1' });
    const b = (await ctx.como(B.director).get('/facturacao/dados-fiscais')).body;
    expect(b.dados).toMatchObject(FISCAIS_B);
    expect(b.estabelecimentos.map((e) => e.id)).toEqual([sedeB.id]);
    expect(antesA.dados.nif).toBe(FISCAIS_A.nif);
    expect(antesA.estabelecimentos.map((e) => e.id)).not.toContain(sedeB.id);
  });

  it('pela API, o director da B não muda nada da A, nem indicando a escola ou o id dela', async () => {
    const r = await ctx.como(B.director).put(`/facturacao/dados-fiscais?escolaId=${escolaA}`)
      .send({ ...FISCAIS_B, nomeFiscal: 'Intruso, Lda', escolaId: escolaA, escola_id: escolaA });
    expect(r.status).toBe(200); // gravou na B, a escola da conta
    expect((await ctx.como(B.director).patch(`/facturacao/estabelecimentos/${sedeA.id}`).send({ nome: 'Tomado' })).status).toBe(404);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body).toEqual(antesA);
    expect((await ctx.como(B.director).get('/facturacao/dados-fiscais')).body.dados.nomeFiscal).toBe('Intruso, Lda');
    // As auditorias também não se misturam
    const audit = (await ctx.como(A.director).get('/auditoria?entidade=escola&limite=100')).body.dados;
    expect(audit.some((l) => JSON.stringify(l).includes(FISCAIS_B.nif))).toBe(false);
  });

  it('na base de dados, sem filtrar pela escola, a RLS só mostra as linhas da própria', async () => {
    for (const [escola, nif] of [[escolaA, FISCAIS_A.nif], [escolaB, FISCAIS_B.nif]]) {
      await comContexto(ctx.bdApp, ContextoEscola.daEscola(escola), async (l) => {
        expect((await l.query('SELECT escola_id, nif FROM fiscal_escolas')).rows).toEqual([{ escola_id: escola, nif }]);
        expect((await l.query('SELECT DISTINCT escola_id FROM fiscal_estabelecimentos')).rows).toEqual([{ escola_id: escola }]);
      });
    }
    await comContexto(ctx.bdApp, ContextoEscola.nenhum(), async (l) => {
      expect((await l.query('SELECT 1 FROM fiscal_escolas UNION ALL SELECT 1 FROM fiscal_estabelecimentos')).rows).toEqual([]);
    });
  });

  it('na base de dados, a escola B não altera, não apaga, não cria nem passa linhas para a A', async () => {
    const naB = (sql, p) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escolaB), async (l) => {
      const r = await l.query(sql, p);
      return r.rowCount ?? r.affectedRows;
    });
    for (const t of ['fiscal_escolas', 'fiscal_estabelecimentos']) {
      expect(await naB(`UPDATE ${t} SET actualizado_em = now() WHERE escola_id = $1`, [escolaA]), t).toBe(0);
      expect(await naB(`DELETE FROM ${t} WHERE escola_id = $1`, [escolaA]), t).toBe(0);
      await expect(naB(`UPDATE ${t} SET escola_id = $1, actualizado_por = NULL`, [escolaA]), t).rejects.toThrow(/row-level security/);
    }
    await expect(naB(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada) VALUES ($1, 'Intruso', 'Rua Inventada, 3')`, [escolaA]))
      .rejects.toThrow(/row-level security/);
    await expect(naB(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva)
      VALUES ($1, '5000000003', 'Intruso', 'Rua Inventada, 3', 'geral') ON CONFLICT (escola_id) DO UPDATE SET nif = EXCLUDED.nif`, [escolaA]))
      .rejects.toThrow(/row-level security/);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body).toEqual(antesA);
  });

  it('o autor da alteração tem de ser da mesma escola (chave composta), mesmo para a plataforma', async () => {
    const directorB = await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [escolaB]);
    await expect(ctx.bd.query('UPDATE fiscal_escolas SET actualizado_por = $2 WHERE escola_id = $1', [escolaA, directorB.id]))
      .rejects.toThrow(/foreign key/);
  });

  it('desligar o módulo esconde os dados sem os apagar', async () => {
    await ligar(escolaA, false);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).status).toBe(403);
    expect((await ctx.como(B.director).get('/facturacao/dados-fiscais')).status).toBe(200);
    await ligar(escolaA, true);
    expect((await ctx.como(A.director).get('/facturacao/dados-fiscais')).body).toEqual(antesA);
  });
});
