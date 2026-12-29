import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { criarRelogio } from './relogio.js';
import { semEspacos, textoPdf } from '../unit/apoio/textoPdf.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { criarEnviador, ligacoesAgt } from '../../src/aplicacao/facturacao/envio/index.js';
import { verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, regras das escolas: multas e meses adiantados facturados, várias notas de crédito, IVA pelo regime,
// Cabinda e facturas recusadas pelo encarregado, do pagamento até à AGT simulada, com um relógio que se adianta à mão. O papel
// está em facturacao-contingencia.test.js e a concorrência em bd/pagamentos-concorrentes.js. NIF e nomes inventados.

const cofre = new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey);
const programa = new ProgramaFiscal({ nome: 'PJschool Facturação', validacao: 'ENSAIO/0' });
const chaveDoPrograma = await ChavePrivada.gerar();
const ANO = Number(hojeEmAngola().slice(0, 4)) + 1; // começa numa terça-feira de Março, sempre no futuro
const MARCO = `${ANO}-03-01`, ABRIL = `${ANO}-04-01`, MAIO = `${ANO}-05-01`;
let ctx, relogio, a, b, agt, enviador, registos;

const documentos = (escola = a) => ctx.todos('SELECT * FROM fiscal_documentos WHERE escola_id = $1 ORDER BY emitido_em, sequencia', [escola.id]);
const doTipo = async (tipo) => (await documentos()).filter((d) => d.tipo === tipo);
const linhas = (id) => ctx.todos('SELECT descricao, taxa::float8 AS taxa, liquido, imposto, codigo_isencao AS codigo, mencao FROM fiscal_linhas WHERE documento_id = $1 ORDER BY ordem', [id]);
const director = (escola = a) => ctx.como(escola.contas.director);
const secretaria = (escola = a) => ctx.como(escola.contas.secretaria);
const acompanhar = async (escola = a) => (await director(escola).get('/facturacao/acompanhamento')).body;
const inicio = async () => (await director().get('/inicio/escola')).body.pendencias.facturas;
const ficha = async () => (await secretaria().get(`/alunos/${a.aluno}/financas`)).body;
const relatorio = async (mes) => { const r = await director().get(`/financas/relatorio?mes=${mes.slice(0, 7)}`); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const integra = () => comContexto(ctx.bdApp, ContextoEscola.daEscola(a.id), async (l) => (await verificarFacturas(l).executar(a.id)).integra);
const mudarEscola = (d) => ctx.um(`UPDATE fiscal_escolas SET ${Object.keys(d).map((k, i) => `${k} = $${i + 2}`)} WHERE escola_id = $1`, [a.id, ...Object.values(d)]);

let seguinte = 0;
async function cobranca({ escola = a, valor = 1500, mes = null, multa = 0, vencimento = `${ANO}-12-31`, fiscalidade = ['SE', 'isento_ensino'], tipo = 'outro' } = {}) {
  const nome = `Serviço ${++seguinte}`;
  const { id: rubrica } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, multa_percentagem, tipo_operacao, tratamento_iva)
    VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), $2, $3, $4, $5, $6, $7) RETURNING id`, [escola.id, nome, tipo, valor, multa, ...fiscalidade]);
  return (await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, mes_referencia, criado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [escola.id, escola.aluno, rubrica, nome, valor, vencimento, mes, escola.director])).id;
}
const pagar = (cobrancas, d = {}, escola = a) => secretaria(escola).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas, metodo: 'numerario', ...d });
async function pago(pedidos, d) {
  const cobrancas = [];
  for (const p of pedidos) cobrancas.push(await cobranca(p));
  const r = await pagar(cobrancas, d);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return { ...r.body, cobrancas };
}
const anular = (p) => director().post(`/pagamentos/${p.id}/anular`).send({ motivo: 'A família mudou de cidade' });
const passarNota = (id, valor, ordem = 1) => director().post(`/facturacao/facturas/${id}/notas-credito`).send({ motivo: 'Mês devolvido', linhas: [{ ordem, valor }] });
async function enviar(voltas = 15) {
  for (let i = 0; i < voltas; i++) {
    await ctx.um(`UPDATE fiscal_envios SET proxima_em = clock_timestamp() - interval '1 second', reservado_ate = NULL WHERE terminado_em IS NULL`);
    if (!(await enviador.assinar() + await enviador.enviar()) && !(await ctx.todos('SELECT 1 FROM fiscal_envios WHERE terminado_em IS NULL')).length) return;
  }
}

const TABELAS = ['fiscal_diferencas', 'fiscal_conferencias', 'fiscal_comunicacao', 'fiscal_contingencias', 'fiscal_paragens', 'fiscal_envio_documentos', 'fiscal_envios', 'fiscal_impressoes', 'fiscal_linhas',
  'fiscal_por_facturar', 'fiscal_documentos', 'fiscal_clientes', 'fiscal_verificacoes'];
async function semGatilhos(fn) {
  const guardadas = [...TABELAS, 'pagamentos', 'pagamento_itens', 'fiscal_series'];
  for (const t of guardadas) await ctx.um(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  try { await fn(); } finally { for (const t of guardadas) await ctx.um(`ALTER TABLE ${t} ENABLE TRIGGER USER`); }
}
function novoEnviador() {
  registos = [];
  const guardar = (texto) => registos.push(texto);
  const ligacoes = ligacoesAgt({ programa, chaveDoPrograma, bd: ctx.bdApp, simulada: { lembraTudo: true } });
  agt = ligacoes.get('simulado');
  enviador = criarEnviador({ bd: ctx.bdApp, cofre, ligacoes, registo: { log: guardar, warn: guardar, error: guardar } });
}
const sessoes = new Map();
function renovarSessoes() {
  for (const [conta, dados] of sessoes) {
    const agora = Math.floor(Date.now() / 1000);
    ctx.guardarToken(conta, jwt.sign({ ...dados, auth_time: agora, iat: agora, exp: agora + 3600 }, ctx.config.jwt.segredo));
  }
}

beforeAll(async () => {
  relogio = criarRelogio(`${ANO}-03-02T09:00:00Z`, renovarSessoes);
  ctx = await criarContexto();
  novoEnviador();
  const preparar = async (codigo, nif, contas) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const { id: chefe } = await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id]);
    const { aluno } = await ctx.um('SELECT aluno_id AS aluno FROM aluno_encarregados WHERE escola_id = $1 ORDER BY aluno_id LIMIT 1', [id]);
    await ctx.um(`UPDATE escolas SET facturacao_electronica = true, provincia = 'Luanda' WHERE id = $1`, [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1')`, [id]);
    return { id, codigo, director: chefe, contas, aluno };
  };
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
  for (const conta of [A.director, A.secretaria, B.director, B.secretaria]) sessoes.set(conta, jwt.decode(await ctx.token(conta)));
  for (const escola of [a, b]) expect((await director(escola).post('/facturacao/series')).status).toBe(202);
  await enviador.tratarDasSeries();
}, 60000);
beforeEach(async () => {
  relogio.acertar(`${ANO}-03-02T09:00:00Z`);
  await semGatilhos(async () => {
    for (const t of TABELAS) await ctx.um(`DELETE FROM ${t}`);
    await ctx.um('DELETE FROM pagamento_itens');
    await ctx.um('DELETE FROM pagamentos');
    await ctx.um(`UPDATE fiscal_series SET proximo = primeiro, estado = 'A', ultima_emissao_em = NULL`);
  });
  await ctx.um(`UPDATE escolas SET provincia = 'Luanda' WHERE id = $1`, [a.id]);
  await mudarEscola({ regime_iva: 'geral', multa_iva: 'segue_servico', adiantados: 'factura_adiantamento', cabinda_taxa_bens: 1, cabinda_servicos: 'nacional', recusa_comprador: 'mantem', restauracao_condicoes: [] });
  novoEnviador();
});
afterAll(() => relogio.parar());

// ======================================================================
describe('Meses pagos adiantados', () => {
  const tresMeses = () => pago([{ mes: MARCO }, { mes: ABRIL }, { mes: MAIO }]);

  it('o mês em curso sai na factura-recibo e os outros na de adiantamento; quando cada um começa, o enviador factura-o e abate-o', async () => {
    const p = await tresMeses();
    expect([p.factura.numero.slice(0, 2), p.outrasFacturas.map((f) => [f.numero.slice(0, 2), f.total])]).toEqual(['FR', [['FA', 3000]]]);
    await enviar();
    expect((await documentos()).map((d) => [d.tipo, d.total, d.estado])).toEqual([['FR', 1500, 'valido'], ['FA', 3000, 'valido']]);
    expect(await enviador.facturarMeses()).toBe(0); // ainda não começou nenhum
    relogio.acertar(`${ANO}-03-31T22:30:00Z`); // 23:30 em Luanda
    expect(await enviador.facturarMeses()).toBe(0);
    relogio.acertar(`${ANO}-03-31T23:30:00Z`); // já é Abril
    expect(await enviador.facturarMeses()).toBe(1);
    expect(await enviador.facturarMeses()).toBe(0); // uma vez só
    await enviar();

    const [, fa, frAbril, ncAbril] = await documentos();
    expect(frAbril).toMatchObject({ tipo: 'FR', total: 1500, estado: 'valido', data: ABRIL, mes: ABRIL, pagamento_id: p.id, adiantamento_documento_id: fa.id, emitido_por: null });
    expect(ncAbril).toMatchObject({ tipo: 'NC', total: 1500, estado: 'valido', mes: ABRIL, referencia_documento_id: fa.id, natureza: 'rectificacao', emitido_por: null });
    expect(ncAbril.motivo).toBe(`Regularização do adiantamento, Abril ${ANO}`);
    expect(fa.estado).toBe('valido');

    relogio.acertar(`${ANO}-05-03T09:00:00Z`);
    expect(await enviador.facturarMeses()).toBe(1);
    await enviar();
    expect((await documentos()).map((d) => [d.tipo, d.total, d.estado])).toEqual([
      ['FR', 1500, 'valido'], ['FA', 3000, expect.stringMatching(/^(valido|anulado)$/)], ['FR', 1500, 'valido'], ['NC', 1500, 'valido'], ['FR', 1500, 'valido'], ['NC', 1500, 'valido']]);
    expect(registos.filter((t) => /erro|falh/i.test(t))).toEqual([]);
    expect(await integra()).toBe(true);
    // O dinheiro entrou uma vez, em Março: a factura do mês e a nota que a abate não mexem nas contas
    expect(await relatorio(MARCO)).toMatchObject({ totalRecebido: 4500, pagamentos: 1 });
    expect(await relatorio(ABRIL)).toMatchObject({ totalRecebido: 0, pagamentos: 0 });
    expect(await relatorio(ABRIL)).not.toHaveProperty('devolvido');
  });

  it('o director também os factura, sem esperar; a secretaria e a outra escola não, e não há dois do mesmo mês', async () => {
    const p = await tresMeses();
    await enviar();
    const { id } = p.outrasFacturas[0];
    const facturar = (quem) => quem.post(`/facturacao/adiantamentos/${id}/facturar`);
    expect((await facturar(director())).body.mensagem).toMatch(/nenhum mês/);
    relogio.acertar(`${ANO}-05-04T09:00:00Z`);
    expect((await acompanhar()).adiantamentos).toEqual([{ id, numero: p.outrasFacturas[0].numero, total: 3000, recibo: p.numeroTexto, alunoId: a.aluno, alunoNome: expect.any(String), meses: [`${ANO}-04`, `${ANO}-05`] }]);
    expect(await inicio()).toMatchObject({ adiantamentos: 1 });
    expect((await facturar(secretaria())).status).toBe(403);
    expect((await acompanhar(b)).adiantamentos).toEqual([]);
    expect((await facturar(director(b))).status).toBe(409);
    const r = await facturar(director());
    expect([r.status, r.body.meses.map((m) => m.mes)]).toEqual([201, [ABRIL, MAIO]]);
    expect((await facturar(director())).status).toBe(409);
    expect((await acompanhar()).adiantamentos).toEqual([]);
    expect((await ctx.todos(`SELECT depois FROM auditoria WHERE accao = 'facturar_mes_adiantado' ORDER BY id DESC LIMIT 2`)).map((x) => x.depois.mes)).toEqual([`${ANO}-05`, `${ANO}-04`]);
    // Na ficha vêem-se as quatro: a do mês, a de adiantamento e uma por cada mês que começou
    const { factura, outrasFacturas } = (await ficha()).pagamentos.find((x) => x.id === p.id);
    expect([factura.numero.slice(0, 2), outrasFacturas.map((f) => [f.numero.slice(0, 2), f.mes])]).toEqual(['FR', [['FA', undefined], ['FR', `${ANO}-04`], ['FR', `${ANO}-05`]]]);
  });

  it('o papel de cada uma diz o que é: a de adiantamento, a factura do mês e a nota que a abate', async () => {
    const p = await pago([{ mes: ABRIL }]);
    await enviar();
    relogio.acertar(`${ANO}-04-01T09:00:00Z`);
    await enviador.facturarMeses();
    await enviar();
    const papel = async (id) => semEspacos(textoPdf((await secretaria().post(`/facturacao/facturas/${id}/impressoes`).send({}).buffer(true)
      .parse((res, fim) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => fim(null, Buffer.concat(c))); })).body));
    const [fa, fr, nc] = await documentos();
    expect(await papel(fa.id)).toContain(semEspacos('FACTURA DE ADIANTAMENTO'));
    expect(await papel(fr.id)).toContain(semEspacos(fa.numero));
    expect(await papel(nc.id)).toContain(semEspacos(`Regularização do adiantamento, Abril ${ANO}`));
    // A palavra que a lei pede vai no papel e no que se envia à AGT
    expect(await papel(nc.id)).toContain(semEspacos(`Rectificação da factura de adiantamento ${fa.numero}: abate Abril de ${ANO}`));
    const [{ reason }] = await ctx.todos(`SELECT x->'lines'->0->'referenceInfo'->>'reason' AS reason FROM fiscal_envios e, jsonb_array_elements(e.corpo::jsonb->'documents') x
      WHERE x->>'documentNo' = $1`, [nc.numero]);
    expect(reason).toBe(`Rectificação: Regularização do adiantamento, Abril ${ANO}`);
    expect(p.factura.numero).toBe(fa.numero);
  });

  it('o que se devolveu de um mês já não se factura; um mês devolvido inteiro não chega a ter factura', async () => {
    const p = await pago([{ mes: ABRIL, valor: 1000 }, { mes: MAIO, valor: 1000 }]);
    await enviar();
    expect((await passarNota(p.factura.id, 250.5)).status).toBe(201);
    expect((await passarNota(p.factura.id, 1000, 2)).status).toBe(201);
    await enviar();
    relogio.acertar(`${ANO}-05-04T09:00:00Z`);
    expect(await enviador.facturarMeses()).toBe(1);
    await enviar();
    expect((await documentos()).slice(3).map((d) => [d.tipo, d.total, d.estado, d.mes])).toEqual([['FR', 749.5, 'valido', ABRIL], ['NC', 749.5, 'valido', ABRIL]]);
    expect(await enviador.facturarMeses()).toBe(0);
  });

  it('anular o pagamento a meio devolve cada factura uma vez, pelo que ainda vale, e a soma é o que se recebeu', async () => {
    const p = await tresMeses();
    await enviar();
    relogio.acertar(`${ANO}-04-05T09:00:00Z`);
    await enviador.facturarMeses();
    await enviar();
    const r = await anular(p);
    expect([r.status, r.body.notasCredito?.length]).toEqual([200, 3]); // Março, Abril e o que falta do adiantamento
    const notas = (await doTipo('NC')).filter((d) => !d.mes);
    expect(notas.map((d) => d.total)).toEqual([1500, 1500, 1500]);
    await enviar();
    expect((await documentos()).every((d) => ['valido', 'anulado'].includes(d.estado))).toBe(true);
    // O mês em que se recebeu fica como estava, e a devolução conta em Abril
    expect(await relatorio(MARCO)).toMatchObject({ totalRecebido: 4500, pagamentos: 1 });
    expect(await relatorio(ABRIL)).toMatchObject({ totalRecebido: -4500, pagamentos: 0, devolvido: { notas: 3, total: 4500 } });
    relogio.acertar(`${ANO}-05-04T09:00:00Z`);
    expect(await enviador.facturarMeses()).toBe(0); // Maio já não se factura
    expect(await integra()).toBe(true);
  });

  it('enquanto a AGT não aceitar a de adiantamento, espera-se por ela; se a rejeitar, substitui-se por outra igual', async () => {
    const p = await pago([{ mes: ABRIL }], { nifCliente: '5000000077' });
    relogio.acertar(`${ANO}-04-05T09:00:00Z`);
    expect(await enviador.facturarMeses()).toBe(0);
    agt.ordens.rejeitar('E11');
    await enviar();
    expect(await enviador.facturarMeses()).toBe(0);
    const r = await director().post(`/facturacao/facturas/${p.factura.id}/substituir`).send({ nif: null });
    expect([r.status, r.body.numero.slice(0, 2)]).toEqual([201, 'FA']);
    await enviar();
    expect(await enviador.facturarMeses()).toBe(1);
  });

  it('se a escola escolher uma só factura-recibo, os meses adiantados vão nela', async () => {
    await mudarEscola({ adiantados: 'factura_recibo' });
    const p = await tresMeses();
    expect(p.outrasFacturas).toBeUndefined();
    expect((await documentos()).map((d) => [d.tipo, d.total])).toEqual([['FR', 4500]]);
  });
});

// ======================================================================
describe('Pagamentos por facturar', () => {
  /** Uma factura alterada por fora pára a emissão da escola; devolve a função que a repõe. */
  async function pararEmissao() {
    await pago([{}]);
    const [d] = await documentos();
    const porFora = (nome) => semGatilhos(() => ctx.um('UPDATE fiscal_documentos SET cliente_nome = $2 WHERE id = $1', [d.id, nome]));
    await porFora('Outro');
    expect(await integra()).toBe(false);
    return async () => { await porFora(d.cliente_nome); expect(await integra()).toBe(true); };
  }

  it('aparecem com o 5.º dia útil do pagamento, e facturam-se com a data do dia, que diz quando se pagou', async () => {
    const voltar = await pararEmissao();
    const p = await pago([{ multa: 10, vencimento: `${ANO}-01-10` }, { mes: ABRIL }]);
    expect(p.semFactura).toEqual({ motivos: ['emissao_parada'] });
    const facturar = (quem = director()) => quem.post(`/facturacao/pagamentos/${p.id}/facturar`).send({});
    expect((await facturar()).status).toBe(409); // ainda está parada
    // Terça-feira, dia 2: o quinto dia útil é a terça seguinte
    expect((await acompanhar()).porFacturar).toEqual([{ pagamentoId: p.id, recibo: p.numeroTexto, data: `${ANO}-03-02`, total: 3150, motivos: ['emissao_parada'], estabelecimentoId: null,
      alunoId: a.aluno, alunoNome: expect.any(String), limite: `${ANO}-03-09`, foraDoPrazo: false }]);
    relogio.acertar(`${ANO}-03-10T09:00:00Z`);
    expect((await acompanhar()).porFacturar).toMatchObject([{ foraDoPrazo: true }]);
    await voltar();
    expect(await inicio()).toMatchObject({ porFacturar: 1 });

    expect((await facturar(secretaria())).status).toBe(403);
    expect((await facturar(director(b))).status).toBe(404);
    const r = await facturar();
    expect([r.status, r.body.facturas.map((n) => n.slice(0, 2))]).toEqual([201, ['FR', 'FA']]);
    expect((await facturar()).status).toBe(404); // já não está por facturar
    const [, fr, fa] = await documentos();
    expect([fr, fa].map((d) => [d.total, d.data, d.pagamento_id])).toEqual([[1650, `${ANO}-03-10`, p.id], [1500, `${ANO}-03-10`, p.id]]);
    expect((await ctx.todos('SELECT DISTINCT data_servico FROM fiscal_linhas WHERE documento_id = ANY($1)', [[fr.id, fa.id]]))).toEqual([{ data_servico: `${ANO}-03-02` }]);
    expect((await acompanhar()).porFacturar).toEqual([]);
    await enviar();
    expect((await documentos()).every((d) => d.estado === 'valido')).toBe(true);
    expect(await integra()).toBe(true);
  });

  it('um pagamento anulado entretanto já não se factura', async () => {
    const voltar = await pararEmissao();
    const p = await pago([{}]);
    expect((await anular(p)).status).toBe(200);
    await voltar();
    expect((await acompanhar()).porFacturar).toEqual([]);
    expect((await director().post(`/facturacao/pagamentos/${p.id}/facturar`).send({})).status).toBe(409);
  });
});

// ======================================================================
describe('Várias notas de crédito e os relatórios', () => {
  it('cada nota conta no mês dela, até ao que falta, e a AGT aceita-as todas', async () => {
    const p = await pago([{ valor: 1000 }, { valor: 500 }]);
    await enviar();
    expect((await passarNota(p.factura.id, 400)).status).toBe(201);
    expect((await passarNota(p.factura.id, 100)).status).toBe(201);
    relogio.acertar(`${ANO}-04-05T09:00:00Z`);
    expect((await passarNota(p.factura.id, 600)).status).toBe(422); // só faltam 500 nesta linha
    expect((await passarNota(p.factura.id, 500)).status).toBe(201);
    await enviar();
    expect((await doTipo('NC')).map((d) => [d.total, d.estado])).toEqual([[400, 'valido'], [100, 'valido'], [500, 'valido']]);
    expect(await relatorio(MARCO)).toMatchObject({ totalRecebido: 1000, pagamentos: 1, devolvido: { notas: 2, total: 500 } });
    expect(await relatorio(ABRIL)).toMatchObject({ totalRecebido: -500, pagamentos: 0, devolvido: { notas: 1, total: 500 } });
    expect((await relatorio(MARCO)).porRubrica.reduce((s, r) => s + r.total, 0)).toBe(1000);
    expect((await director().get(`/financas/resumo?mes=${ANO}-04`)).body).toMatchObject({ totalRecebido: -500, devolvido: { notas: 1, total: 500 } });
  });

  it('uma que a AGT rejeitou não conta', async () => {
    const p = await pago([{ valor: 1000 }]);
    await enviar();
    agt.ordens.rejeitar('E42');
    await passarNota(p.factura.id, 400);
    expect(await relatorio(MARCO)).toMatchObject({ totalRecebido: 600 });
    await enviar();
    expect(await relatorio(MARCO)).toMatchObject({ totalRecebido: 1000 });
  });
});

// ======================================================================
describe('O IVA pelo regime da escola', () => {
  const REFEICAO = { valor: 1070, fiscalidade: ['SHS', 'taxa_restauracao'] };
  const TRANSPORTE = { valor: 1140, fiscalidade: ['STP', 'taxa_normal'] };
  const TODAS = ['imoveis', 'veiculos', 'facturas_electronicas', 'declaracoes'];
  const facturadas = async (pedidos) => { const p = await pago(pedidos); const l = await linhas(p.factura.id); return l.map((x) => [x.taxa, x.liquido, x.imposto]); };
  const validas = async () => { await enviar(); return (await documentos()).every((d) => d.estado === 'valido'); };

  it('regime geral: 14% no transporte e nas refeições; 7% nas refeições só com as quatro condições', async () => {
    expect(await facturadas([TRANSPORTE])).toEqual([[14, 1000, 140]]);
    expect(await facturadas([{ ...REFEICAO, valor: 1140 }])).toEqual([[14, 1000, 140]]);
    await mudarEscola({ restauracao_condicoes: TODAS.slice(1) });
    expect(await facturadas([{ ...REFEICAO, valor: 1140 }])).toEqual([[14, 1000, 140]]);
    await mudarEscola({ restauracao_condicoes: TODAS });
    expect(await facturadas([REFEICAO])).toEqual([[7, 1000, 70]]);
    expect(await validas()).toBe(true);
  });

  it.each([['simplificado', 'IVA - Regime Simplificado'], ['exclusao', 'IVA - Regime de Exclusão']])('regime %s: sem IVA à parte, com a menção da lei, também na multa', async (regime, mencao) => {
    await mudarEscola({ regime_iva: regime, restauracao_condicoes: TODAS, multa_iva: 'taxa_normal' });
    const p = await pago([TRANSPORTE, REFEICAO, { multa: 10, vencimento: `${ANO}-01-10` }]);
    const l = await linhas(p.factura.id);
    expect(l).toHaveLength(4);
    expect(new Set(l.map((x) => `${x.taxa} ${x.imposto} ${x.mencao}`))).toEqual(new Set([`0 0 ${mencao}`]));
    expect(await validas()).toBe(true);
  });

  it.each([['segue_servico', { taxa: 0, imposto: 0, codigo: 'M21' }], ['nao_sujeita', { taxa: 0, imposto: 0, codigo: 'M02' }], ['taxa_normal', { taxa: 14, imposto: 14, codigo: null }]])(
    'a multa de uma propina, com a regra %s', async (regra, esperado) => {
      await mudarEscola({ multa_iva: regra });
      const p = await pago([{ valor: 1140, multa: 10, vencimento: `${ANO}-01-10` }]);
      const [propina, multa] = await linhas(p.factura.id);
      expect(propina).toMatchObject({ liquido: 1140, imposto: 0, codigo: 'M21' });
      expect(multa).toMatchObject(esperado);
      expect((await documentos())[0].total).toBe(1254);
      expect(await validas()).toBe(true);
    });

  it('Cabinda: 1% nos bens e a taxa do resto do país nos serviços; as duas mudam-se sem código novo', async () => {
    await ctx.um(`UPDATE escolas SET provincia = 'Cabinda' WHERE id = $1`, [a.id]);
    const uniforme = { valor: 1010, fiscalidade: ['TB', 'taxa_normal'] };
    expect(await facturadas([uniforme])).toEqual([[1, 1000, 10]]);
    expect(await facturadas([TRANSPORTE])).toEqual([[14, 1000, 140]]);
    expect(await facturadas([{}])).toEqual([[0, 1500, 0]]);
    await mudarEscola({ cabinda_taxa_bens: 2, cabinda_servicos: 'reduzida' });
    expect(await facturadas([{ ...uniforme, valor: 1020 }])).toEqual([[2, 1000, 20]]);
    expect(await facturadas([{ ...TRANSPORTE, valor: 1020 }])).toEqual([[2, 1000, 20]]);
    expect(await validas()).toBe(true); // a AGT simulada confere a região AO-CAB e a taxa
    expect((await director().get('/facturacao/rubricas')).status).toBe(200);
  });

  it('mudar as regras não mexe no que já se facturou, e a nota de crédito leva o IVA da factura dela', async () => {
    const p = await pago([TRANSPORTE]);
    await enviar();
    await mudarEscola({ regime_iva: 'exclusao' });
    await anular(p);
    const [fr, nc] = await documentos();
    expect([fr, nc].map((d) => [d.liquido, d.imposto])).toEqual([[1000, 140], [1000, 140]]);
    expect(await validas().then(async () => (await documentos()).map((d) => d.estado))).toEqual(['anulado', 'valido']);
  });
});

// ======================================================================
describe('Uma factura que o encarregado recusou na AGT', () => {
  /** Uma factura válida que o encarregado recusou, já descoberta pela conferência do dia seguinte. */
  async function recusada() {
    const p = await pago([{}]);
    await enviar();
    agt.arquivo.responderComprador(p.factura.numero, 'R');
    relogio.passar({ dias: 1 });
    await enviador.conferir();
    const { diferencas: [d], totais } = await acompanhar();
    expect([d.tipo, d.numero, totais.recusadas]).toEqual(['comprador', p.factura.numero, 1]);
    return { p, id: d.id };
  }
  const tratar = (id, corpo, quem = director()) => quem.post(`/facturacao/diferencas/${id}/recusa`).send(corpo);

  it('avisa o director no início; o motivo guarda-se primeiro e a decisão pode ficar para depois', async () => {
    const { id } = await recusada();
    expect(await inicio()).toMatchObject({ recusadas: 1 });
    expect((await tratar(id, { motivo: 'Diz que já tinha pago' }, secretaria())).status).toBe(403);
    expect((await tratar(id, { motivo: 'Diz que já tinha pago' }, director(b))).status).toBe(404);
    expect((await tratar(id, {})).status).toBe(400);
    expect((await tratar(id, { motivo: 'Diz que já tinha pago' })).body).toEqual({ id, tratada: false });
    expect((await acompanhar()).diferencas).toMatchObject([{ id, recusaMotivo: 'Diz que já tinha pago' }]);
  });

  it('se está certa, mantém-se, com a prova do serviço', async () => {
    const { id } = await recusada();
    expect((await tratar(id, { motivo: 'Enganou-se', decisao: 'certa' })).body.mensagem).toMatch(/prova tem do serviço/);
    expect((await tratar(id, { motivo: 'Enganou-se', decisao: 'certa', prova: 'Matrícula e presenças de Março' })).body).toEqual({ id, tratada: true });
    expect((await acompanhar()).diferencas).toEqual([]);
    expect(await inicio()).toBeUndefined();
    expect(await ctx.um('SELECT recusa_motivo, recusa_decisao, recusa_prova FROM fiscal_diferencas WHERE id = $1', [id]))
      .toEqual({ recusa_motivo: 'Enganou-se', recusa_decisao: 'certa', recusa_prova: 'Matrícula e presenças de Março' });
    expect((await documentos()).map((d) => d.estado)).toEqual(['valido']);
    expect((await tratar(id, { motivo: 'Outra vez' })).status).toBe(404);
  });

  it('se está errada, só se fecha depois da nota de crédito', async () => {
    const { p, id } = await recusada();
    expect((await tratar(id, { motivo: 'O valor está errado', decisao: 'errada' })).body.mensagem).toMatch(/primeiro a nota de crédito/);
    expect((await anular(p)).status).toBe(200);
    expect((await tratar(id, { motivo: 'O valor está errado', decisao: 'errada' })).body).toEqual({ id, tratada: true });
    expect((await acompanhar()).totais.recusadas).toBe(0);
  });

  it('se a AGT disser que a recusa a anula sempre, a escola muda a regra e já não se pode manter', async () => {
    const { id } = await recusada();
    await mudarEscola({ recusa_comprador: 'exige_nota' });
    expect((await tratar(id, { motivo: 'Enganou-se', decisao: 'certa', prova: 'Matrícula' })).status).toBe(422);
  });
});
