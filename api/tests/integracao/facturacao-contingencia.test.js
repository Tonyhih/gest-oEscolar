import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { criarRelogio } from './relogio.js';
import { semEspacos, textoPdf } from '../unit/apoio/textoPdf.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { criarEnviador, ligacoesAgt } from '../../src/aplicacao/facturacao/envio/index.js';
import { registarReposicao } from '../../src/aplicacao/facturacao/index.js';
import { ConsultasComunicacaoFiscal } from '../../src/repositorios/RepositorioComunicacaoFiscal.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 12: o que acontece quando alguma coisa falha. A AGT em baixo, a passagem de ano, as facturas em
// papel, uma cópia da base reposta e a comparação de todos os dias, sempre com a AGT simulada e um relógio que se adianta à mão
// (relogio.js). As chaves são de ensaio; os NIF e os nomes são inventados.

const cofre = new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey);
const programa = new ProgramaFiscal({ nome: 'PJschool Facturação', validacao: 'ENSAIO/0' });
const chaveDoPrograma = await ChavePrivada.gerar();
const ANO = Number(hojeEmAngola().slice(0, 4)) + 1; // o ano em que a história se passa: começa em Março, sempre no futuro
const COMECO = `${ANO}-03-02T09:00:00Z`;
let ctx, relogio, a, b, agt, enviador, registos;

const documentos = (escola = a) => ctx.todos(`SELECT d.*, s.codigo, s.contingencia AS de_contingencia, s.recuperacao FROM fiscal_documentos d JOIN fiscal_series s ON s.id = d.serie_id
  WHERE d.escola_id = $1 ORDER BY d.emitido_em, d.sequencia`, [escola.id]);
const ultimo = async (escola = a) => (await documentos(escola)).at(-1);
const series = (escola = a, onde = 'true') => ctx.todos(`SELECT * FROM fiscal_series WHERE escola_id = $1 AND ${onde} ORDER BY registada_em, codigo`, [escola.id]);
const pedidos = (escola = a) => ctx.todos('SELECT * FROM fiscal_pedidos_series WHERE escola_id = $1 AND terminado_em IS NULL ORDER BY ano, tipo, contingencia, recuperacao', [escola.id]);
const acompanhar = async (escola = a) => {
  const r = await ctx.como(escola.contaDirector).get('/facturacao/acompanhamento');
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const inicio = async (escola = a) => (await ctx.como(escola.contaDirector).get('/inicio/escola')).body.pendencias.facturas;
const ficha = async (escola = a) => (await ctx.como(escola.secretaria).get(`/alunos/${escola.aluno}/financas`)).body;

let seguinte = 0;
async function cobranca(escola = a, { valor = 1500, multa = 0, vencimento = null } = {}) {
  const { id: rubrica } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, multa_percentagem, tipo_operacao, tratamento_iva)
    VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), $2, 'outro', $3, $4, 'TB', 'taxa_normal') RETURNING id`, [escola.id, `Uniforme ${++seguinte}`, valor, multa]);
  return (await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [escola.id, escola.aluno, rubrica, `Uniforme ${seguinte}`, valor, vencimento ?? `${ANO + 2}-12-31`, escola.director.id])).id;
}
/** Regista um pagamento como a secretaria. */
async function pagar({ escola = a, valor = 1500, cobrancas = null, ...corpo } = {}) {
  return ctx.como(escola.secretaria).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas: cobrancas ?? [await cobranca(escola, { valor })], metodo: 'numerario', ...corpo });
}
async function pago(d) {
  const r = await pagar(d);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}

/** As esperas entre tentativas acabam: o próximo trabalho encontra tudo na hora. */
async function acabarEsperas() {
  await ctx.um(`UPDATE fiscal_envios SET proxima_em = clock_timestamp() - interval '1 second', reservado_ate = NULL WHERE terminado_em IS NULL`);
  await ctx.um(`UPDATE fiscal_pedidos_series SET proxima_em = clock_timestamp() - interval '1 second' WHERE terminado_em IS NULL AND erros IS NULL`);
  await ctx.um(`UPDATE fiscal_reposicoes SET proxima_em = clock_timestamp() - interval '1 second' WHERE confirmada_em IS NULL`);
}
async function enviar(voltas = 12) {
  for (let i = 0; i < voltas; i++) {
    await acabarEsperas();
    if (!(await enviador.assinar() + await enviador.enviar()) && !(await ctx.todos('SELECT 1 FROM fiscal_envios WHERE terminado_em IS NULL')).length) return;
  }
}
async function pedirSeries() {
  await acabarEsperas();
  return enviador.tratarDasSeries();
}
/** A escola começa a facturar: o director pede as séries e o enviador vai buscá-las. */
async function comecar(escola = a) {
  const r = await ctx.como(escola.contaDirector).post('/facturacao/series');
  expect(r.status, JSON.stringify(r.body)).toBe(202);
  expect(await pedirSeries()).toBe(7);
}
/** Uma factura já válida: a chave fica provada. */
async function facturado(d) {
  const p = await pago(d);
  await enviar();
  expect((await ultimo(d?.escola)).estado).toBe('valido');
  return p;
}
const TABELAS = ['fiscal_diferencas', 'fiscal_conferencias', 'fiscal_recuperados', 'fiscal_reposicoes', 'fiscal_contingencias', 'fiscal_comunicacao', 'fiscal_pedidos_series', 'fiscal_paragens',
  'fiscal_envio_documentos', 'fiscal_envios', 'fiscal_impressoes', 'fiscal_linhas', 'fiscal_por_facturar', 'fiscal_documentos', 'fiscal_series', 'fiscal_chaves', 'fiscal_clientes', 'fiscal_verificacoes'];
async function semGatilhos(tabelas, fn) {
  for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  try { await fn(); } finally { for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} ENABLE TRIGGER USER`); }
}

/** @param {Record<string, any>} [simulada] */
function novoEnviador(simulada = {}) {
  registos = [];
  const guardar = (nivel) => (texto) => registos.push(`${nivel} ${texto}`);
  // Lembra-se de tudo, como a verdadeira: não vai buscar nada à nossa base, que é a que se vai estragar de propósito
  const ligacoes = ligacoesAgt({ programa, chaveDoPrograma, bd: ctx.bdApp, simulada: { lembraTudo: true, ...simulada } });
  agt = ligacoes.get('simulado');
  enviador = criarEnviador({ bd: ctx.bdApp, cofre, ligacoes, registo: { log: guardar('log'), warn: guardar('warn'), error: guardar('error') } });
}

const CONTAS = [A.director, A.secretaria, B.director, B.secretaria];
const sessoes = new Map();
/** As sessões duram uma hora: a cada salto do relógio assinam-se outra vez, em vez de se voltar a entrar. */
function renovarSessoes() {
  for (const [conta, dados] of sessoes) {
    const agora = Math.floor(Date.now() / 1000);
    ctx.guardarToken(conta, jwt.sign({ ...dados, auth_time: agora, iat: agora, exp: agora + 3600 }, ctx.config.jwt.segredo));
  }
}

beforeAll(async () => {
  relogio = criarRelogio(COMECO, renovarSessoes);
  ctx = await criarContexto();
  const preparar = async (codigo, nif, contas) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    const { aluno } = await ctx.um('SELECT aluno_id AS aluno FROM aluno_encarregados WHERE escola_id = $1 ORDER BY aluno_id LIMIT 1', [id]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
    await ctx.um(`UPDATE rubricas SET tipo_operacao = 'SE', tratamento_iva = 'isento_ensino' WHERE escola_id = $1`, [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    const sede = (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id])).id;
    return { id, codigo, nif, director, secretaria: contas.secretaria, contaDirector: contas.director, aluno, sede };
  };
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
  for (const conta of CONTAS) sessoes.set(conta, jwt.decode(await ctx.token(conta)));
}, 60000);
beforeEach(async () => {
  await semGatilhos(TABELAS, async () => { for (const t of TABELAS) await ctx.um(`DELETE FROM ${t}`); });
  relogio.acertar(COMECO);
  novoEnviador();
});
afterAll(() => relogio.parar());

// ======================================================================
describe('Pedir as séries à AGT', () => {
  it('o director pede-as, e só quando chegam é que os pagamentos passam a criar factura', async () => {
    expect((await pago()).factura).toBeUndefined();
    const r = await ctx.como(A.director).post('/facturacao/series');
    expect([r.status, r.body]).toEqual([202, { pedidas: 7 }]);
    expect((await pago()).factura).toBeUndefined();
    expect((await acompanhar()).pedidosSeries.map((p) => [p.tipo, p.ano, p.contingencia, p.recuperacao, p.erros])).toEqual([
      ['FR', ANO, false, false, []], ['FA', ANO, false, false, []], ['NC', ANO, false, false, []], ['FR', ANO, true, false, []], ['FA', ANO, true, false, []], ['NC', ANO, true, false, []],
      ['FR', ANO, false, true, []]]);

    expect(await pedirSeries()).toBe(7);
    const dadas = await series();
    expect(dadas.map((s) => [s.tipo, s.contingencia, s.recuperacao, s.ano, s.estado, s.primeiro, s.ultimo])).toEqual(expect.arrayContaining([
      ['FR', false, false, ANO, 'A', 1, 2147483647], ['FR', true, false, ANO, 'A', 1, 2147483647], ['FR', false, true, ANO, 'A', 1, 2147483647]]));
    // A AGT dá séries até 999999999999, que não cabe: fica guardado o que ela disse
    expect(dadas[0].resposta_agt.seriesFEResult).toMatchObject({ seriesCode: dadas[0].codigo, lastDocumentNo: '999999999999' });
    expect(dadas.every((s) => s.registada_por === null)).toBe(true);
    expect((await pago()).factura.numero).toBe(`FR ${dadas.find((s) => s.tipo === 'FR' && !s.contingencia && !s.recuperacao).codigo}/1`);
    expect(await pedirSeries()).toBe(0); // não falta nenhuma
    expect(await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'pedir_series_fiscais' ORDER BY id DESC LIMIT 1`)).toEqual({ depois: { pedidas: 7, ambiente: 'simulado' } });
    expect(await series(b)).toEqual([]);
  });

  it('é só do director, e diz o que falta para as pedir', async () => {
    expect((await ctx.como(A.secretaria).post('/facturacao/series')).status).toBe(403);
    const mensagem = async () => (await ctx.como(A.director).post('/facturacao/series')).body.mensagem;
    await ctx.um('UPDATE fiscal_estabelecimentos SET codigo_agt = NULL WHERE escola_id = $1', [a.id]);
    expect(await mensagem()).toMatch(/estabelecimento/);
    await ctx.um(`UPDATE fiscal_estabelecimentos SET codigo_agt = '1' WHERE escola_id = $1`, [a.id]);
    await ctx.um('UPDATE fiscal_escolas SET adesao_agt_em = NULL WHERE escola_id = $1', [a.id]);
    expect(await mensagem()).toMatch(/data de adesão/);
    await ctx.um(`UPDATE fiscal_escolas SET adesao_agt_em = '2026-01-01' WHERE escola_id = $1`, [a.id]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = false WHERE id = $1', [a.id]);
    expect((await ctx.como(A.director).post('/facturacao/series')).status).toBe(403);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [a.id]);
    expect(await pedidos()).toEqual([]);
  });

  it('uma recusada aparece ao director com o que a AGT disse, e só se repete no dia seguinte ou quando ele mandar', async () => {
    agt.ordens.negar('solicitarSerie', 'E48', { descricao: 'Estabelecimento desconhecido' });
    await ctx.como(A.director).post('/facturacao/series');
    expect(await pedirSeries()).toBe(6);
    expect((await acompanhar()).pedidosSeries).toMatchObject([{ tipo: 'FR', contingencia: false, erros: [{ codigo: 'E48', descricao: 'Estabelecimento desconhecido' }] }]);
    expect(registos).toContain(`warn LDA-101: a AGT recusou a série de FR de ${ANO} (E48).`);
    expect(await enviador.tratarDasSeries()).toBe(0);
    await ctx.como(A.director).post('/facturacao/series');
    expect(await enviador.tratarDasSeries()).toBe(1);
    expect((await acompanhar()).pedidosSeries).toEqual([]);
  });

  it('sem resposta, repete o mesmo pedido, e não insiste com os outros', async () => {
    const vistos = [];
    agt.naSeguinte('solicitarSerie', (tratar, p) => { vistos.push(p.submissionUUID); throw new Error('caiu'); })
      .naSeguinte('solicitarSerie', (tratar, p) => { vistos.push(p.submissionUUID); return tratar(); });
    await ctx.como(A.director).post('/facturacao/series');
    expect(await pedirSeries()).toBe(0);
    expect(vistos).toHaveLength(1);
    expect(await pedirSeries()).toBe(7);
    expect(vistos[1]).toBe(vistos[0]);
  });

  it('quando uma está a chegar ao fim pede outra, que toma o lugar dela sem falhar nenhum número', async () => {
    agt.naSeguinte('solicitarSerie', (tratar) => { // a AGT só autoriza 10 números
      const r = JSON.parse(tratar().corpo);
      Object.assign(r.seriesFEResult, { authorizedQuantity: '10', lastDocumentNo: '10' });
      return { estado: 200, corpo: JSON.stringify(r) };
    });
    await comecar();
    for (let i = 0; i < 9; i++) await pago();
    const [primeira] = await series(a, `tipo = 'FR' AND NOT contingencia AND NOT recuperacao`);
    expect(await pedirSeries()).toBe(1);
    const normais = () => series(a, `tipo = 'FR' AND NOT contingencia AND NOT recuperacao`);
    expect((await normais()).map((s) => s.estado).sort()).toEqual(['A', 'U']);
    expect((await pago()).factura.numero).toBe(`FR ${primeira.codigo}/10`);
    const depois = (await normais()).find((s) => s.id !== primeira.id);
    expect((await normais()).find((s) => s.id === primeira.id)).toMatchObject({ estado: 'F', proximo: 11 });
    expect((await pago()).factura.numero).toBe(`FR ${depois.codigo}/1`);
  });
});

// ======================================================================
describe('A AGT em baixo', () => {
  /** Passa uma hora desde que o primeiro envio falhou. */
  async function cairDuranteUmaHora() {
    const voltar = agt.ordens.cairTudo();
    await pago();
    await enviar(3);
    relogio.passar({ minutos: 30 });
    expect((await pago()).factura.contingencia).toBeUndefined(); // um soluço não chega
    relogio.passar({ minutos: 31 });
    await enviar(2);
    return voltar;
  }

  it('ao fim de uma hora as facturas saem na série C, com a frase da lei no papel, e seguem todas quando ela volta', async () => {
    await comecar();
    await facturado();
    const voltar = await cairDuranteUmaHora();
    expect(registos.at(-1)).toMatch(/warn LDA-101: a AGT não recebe facturas há mais de uma hora/);
    expect((await ficha()).facturacao).toMatchObject({ contingencia: true });
    const p = await pago();
    expect(p.factura).toMatchObject({ contingencia: true });
    const d = await ultimo();
    expect(d).toMatchObject({ contingencia: true, de_contingencia: true, sequencia: 1 });
    expect(d.codigo).toMatch(/C$/);

    await enviar(2);
    for (const formato of ['a4', 'talao']) {
      const r = await ctx.como(A.secretaria).post(`/facturacao/facturas/${d.id}/impressoes`).send({ formato }).buffer(true)
        .parse((res, fim) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => fim(null, Buffer.concat(c))); });
      expect(semEspacos(textoPdf(r.body))).toContain(semEspacos('Emitido em contingência, pendente de autorização'));
    }
    const ecra = await acompanhar();
    expect(ecra.comunicacao).toMatchObject({ contingencia: true, impedimento: null });
    expect(ecra.contingencias).toEqual([{ id: expect.any(String), inicio: expect.any(String), fim: null, avisadaEm: null, documentos: 1 }]);
    expect(await inicio()).toMatchObject({ contingencias: 1 });

    voltar();
    await enviar();
    expect((await documentos()).map((x) => x.estado)).toEqual(Array(4).fill('valido'));
    expect(registos.filter((r) => /acabou a contingência/.test(r))).toHaveLength(1);
    expect((await pago()).factura.contingencia).toBeUndefined();
    expect((await ultimo())).toMatchObject({ contingencia: false, de_contingencia: false, sequencia: 4 });

    // A contingência acabou, mas continua no ecrã até o director dizer que informou a AGT
    const [c] = (await acompanhar()).contingencias;
    expect(c).toMatchObject({ fim: expect.any(String), documentos: 1 });
    expect((await ctx.como(A.secretaria).post(`/facturacao/contingencias/${c.id}/avisada`)).status).toBe(403);
    expect((await ctx.como(B.director).post(`/facturacao/contingencias/${c.id}/avisada`)).status).toBe(404);
    expect((await ctx.como(A.director).post(`/facturacao/contingencias/${c.id}/avisada`)).status).toBe(200);
    expect((await ctx.como(A.director).post(`/facturacao/contingencias/${c.id}/avisada`)).status).toBe(404);
    expect((await acompanhar()).contingencias).toEqual([]);
    expect(await ctx.um(`SELECT count(*)::int AS n FROM auditoria WHERE accao = 'avisar_agt_contingencia' AND escola_id = $1`, [a.id])).toEqual({ n: 1 });
  });

  it('uma nota de crédito passada nesse tempo também sai na série C', async () => {
    await comecar();
    const p = await facturado();
    await cairDuranteUmaHora();
    const r = await ctx.como(A.director).post(`/pagamentos/${p.id}/anular`).send({ motivo: 'Engano' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await ultimo()).toMatchObject({ tipo: 'NC', contingencia: true, de_contingencia: true });
  });

  it('se a escola não tiver a série C, continua na normal: não deixa de facturar', async () => {
    await comecar();
    await facturado();
    await semGatilhos(['fiscal_series'], () => ctx.um(`UPDATE fiscal_series SET estado = 'F' WHERE contingencia`));
    await cairDuranteUmaHora();
    await pago();
    expect(await ultimo()).toMatchObject({ contingencia: false, sequencia: 4 });
  });

  it('não abre uma contingência se a AGT recebeu facturas entretanto, mesmo que essa entrega tenha hora anterior', async () => {
    await comecar();
    await facturado();
    const consultas = new ConsultasComunicacaoFiscal((sql, p) => ctx.todos(sql, p));
    const [onde] = await ctx.todos('SELECT nif, ambiente FROM fiscal_comunicacao WHERE escola_id = $1', [a.id]);
    const { ultimaEntrega } = await consultas.situacao(a.id, onde);
    await ctx.um(`UPDATE fiscal_comunicacao SET ultima_entrega_em = ultima_entrega_em - interval '1 millisecond' WHERE escola_id = $1`, [a.id]);
    expect(await consultas.comecar(a.id, onde, ultimaEntrega)).toBe(false);
    expect(await consultas.comecar(a.id, onde, (await consultas.situacao(a.id, onde)).ultimaEntrega)).toBe(true);
    expect(await consultas.comecar(a.id, onde, (await consultas.situacao(a.id, onde)).ultimaEntrega)).toBe(false); // já lá está
  });

  it('a falha de uma escola não põe as outras em contingência', async () => {
    await comecar();
    await comecar(b);
    await facturado();
    await cairDuranteUmaHora();
    await pago({ escola: b });
    expect(await ultimo(b)).toMatchObject({ contingencia: false });
  });

  it('uma recusa da AGT não é uma falha: ela respondeu', async () => {
    await comecar();
    agt.ordens.recusar('E40');
    await pago();
    await enviar(2);
    relogio.passar({ horas: 3 });
    await enviar(2);
    await pago();
    expect(await ultimo()).toMatchObject({ contingencia: false });
    expect((await acompanhar()).contingencias).toEqual([]);
  });
});

// ======================================================================
describe('Muitos dias sem a AGT', () => {
  it('avisa aos 30 e aos 50 dias, e depois dos 60 a lei manda parar: os pagamentos registam-se sem factura', async () => {
    await comecar();
    const valida = await facturado();
    const voltar = agt.ordens.cairTudo();
    await pago();
    await enviar(2);
    relogio.passar({ dias: 29, horas: 23 });
    expect((await acompanhar()).comunicacao).toMatchObject({ dias: 29, nivel: null });
    relogio.passar({ horas: 2 });
    expect((await acompanhar()).comunicacao).toMatchObject({ dias: 30, nivel: 'aviso', impedimento: null });
    expect(await inicio()).toMatchObject({ diasSemComunicar: 30 });
    relogio.passar({ dias: 20 });
    expect((await acompanhar()).comunicacao).toMatchObject({ dias: 50, nivel: 'grave' });
    relogio.passar({ dias: 9, horas: 22 });
    expect((await pago()).factura).toBeDefined(); // ainda dentro dos 60
    relogio.passar({ horas: 3 });
    expect((await acompanhar()).comunicacao).toMatchObject({ dias: 60, nivel: 'bloqueio', impedimento: 'sem_comunicacao' });
    expect((await ficha()).facturacao).toMatchObject({ emissaoParada: true, impedimento: 'sem_comunicacao' });
    const p = await pago();
    expect([p.factura, p.semFactura]).toEqual([undefined, { motivos: ['sem_comunicacao'] }]);
    const nota = await ctx.como(A.director).post(`/pagamentos/${valida.id}/anular`).send({ motivo: 'Engano' });
    expect([nota.status, nota.body.mensagem]).toEqual([409, expect.stringMatching(/mais de 60 dias/)]);

    voltar();
    await enviar();
    expect((await acompanhar()).comunicacao).toMatchObject({ dias: 0, nivel: null, impedimento: null });
    expect((await pago()).factura).toBeDefined();
  });

  it('uma escola que não emitiu nada durante dois meses não está sem comunicar', async () => {
    await comecar();
    await facturado();
    relogio.passar({ dias: 75 });
    expect((await acompanhar()).comunicacao).toMatchObject({ dias: 0, nivel: null, impedimento: null });
    expect((await pago()).factura).toBeDefined();
  });
});

// ======================================================================
describe('Facturas passadas em papel', () => {
  const papel = (numero, d = {}) => ({ facturaAnterior: { origem: 'M', serie: 'A 2027', numero, data: `${ANO}-02-26`, autorizacao: 'AGT 12/2027', ...d } });

  it('entram numa série só para elas, com a série e o número do papel, e seguem para a AGT', async () => {
    await comecar();
    expect((await ficha()).facturacao).toMatchObject({ aceitaPapel: true });
    expect((await ficha()).facturacao).not.toHaveProperty('aceitaDuplicado');
    const p = await pago({ dataPagamento: `${ANO}-02-26`, ...papel('0123') });
    expect(p.factura).toMatchObject({ regista: 'factura em papel, série A 2027 n.º 123' });
    const d = await ultimo();
    expect(d).toMatchObject({ recuperacao: true, origem: 'M', origem_serie: 'A 2027', origem_numero: '123', origem_data: `${ANO}-02-26`, origem_autorizacao: 'AGT 12/2027', data: `${ANO}-03-02`, sequencia: 1, contingencia: false });
    await enviar();
    expect((await ultimo()).estado).toBe('valido');
    const r = await ctx.como(A.secretaria).post(`/facturacao/facturas/${d.id}/impressoes`).send({}).buffer(true)
      .parse((res, fim) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => fim(null, Buffer.concat(c))); });
    expect(semEspacos(textoPdf(r.body))).toContain(semEspacos(`Regista a factura em papel, série A 2027 n.º 123, de 26/02/${ANO}, autorização da AGT n.º AGT 12/2027.`));
    // As facturas normais não gastam números dessa série
    expect((await pago()).factura.regista).toBeUndefined();
    expect(await ultimo()).toMatchObject({ recuperacao: false, sequencia: 1, origem: null });
  });

  it('cada papel só entra uma vez, escreva-se como se escrever, e o pagamento repetido não fica', async () => {
    await comecar();
    const p = await pago(papel('0123'));
    const antes = await ctx.um('SELECT count(*)::int AS n FROM pagamentos');
    const c = await cobranca();
    for (const repetido of [papel('123'), papel('00123', { serie: ' a  2027 ' })]) {
      const r = await pagar({ cobrancas: [c], ...repetido });
      expect([r.status, r.body.mensagem]).toEqual([409, expect.stringContaining(`já entrou, no recibo ${p.numeroTexto}`)]);
    }
    expect(await ctx.um('SELECT count(*)::int AS n FROM pagamentos')).toEqual(antes);
    await pago({ cobrancas: [c], ...papel('124') });
    // A segunda defesa, se a aplicação se enganar
    const { id } = await ctx.um(`SELECT id FROM fiscal_documentos WHERE origem_numero = '124'`);
    await semGatilhos(['fiscal_documentos'], () => expect(ctx.um(`UPDATE fiscal_documentos SET origem_numero = '123' WHERE id = $1`, [id])).rejects.toThrow(/origem_unica/));
  });

  it('um papel é um só: a multa e um mês por começar vão na mesma factura-recibo', async () => {
    await comecar();
    const comMulta = await cobranca(a, { multa: 10, vencimento: `${ANO}-01-10` });
    const adiantada = await cobranca();
    await ctx.um('UPDATE cobrancas SET mes_referencia = $2 WHERE id = $1', [adiantada, `${ANO}-06-01`]);
    const p = await pago({ cobrancas: [comMulta, adiantada], ...papel('7') });
    expect(p.outrasFacturas).toBeUndefined();
    expect(await ultimo()).toMatchObject({ tipo: 'FR', recuperacao: true, origem_numero: '7', total: 3150 });
    expect((await pagar(papel('7'))).status).toBe(409);
  });

  it('se a escola o escolher, vai para a AGT com a data do papel, e nunca com uma de antes da adesão', async () => {
    await comecar();
    await ctx.um(`UPDATE fiscal_escolas SET papel_data = 'papel' WHERE escola_id = $1`, [a.id]);
    try {
      await pago(papel('70'));
      expect(await ultimo()).toMatchObject({ data: `${ANO}-02-26`, origem_data: `${ANO}-02-26` });
      await pago(papel('60', { data: `${ANO}-02-20` })); // fora de ordem, como os papéis aparecem
      expect(await ultimo()).toMatchObject({ data: `${ANO}-02-20`, sequencia: 2 });
      await pago(papel('50', { data: `${ANO - 1}-12-30` })); // a série do ano que passou já fechou: fica a de hoje
      expect(await ultimo()).toMatchObject({ data: `${ANO}-03-02`, origem_data: `${ANO - 1}-12-30` });
      await enviar();
      expect((await documentos()).map((d) => d.estado)).toEqual(['valido', 'valido', 'valido']);
      await ctx.um('UPDATE fiscal_escolas SET adesao_agt_em = $2 WHERE escola_id = $1', [a.id, `${ANO}-02-22`]);
      const r = await pagar(papel('40', { data: `${ANO}-02-20` }));
      expect([r.status, r.body.mensagem]).toEqual([422, expect.stringMatching(/anterior à adesão/)]);
    } finally { await ctx.um(`UPDATE fiscal_escolas SET papel_data = 'registo', adesao_agt_em = '2026-01-01' WHERE escola_id = $1`, [a.id]); }
  });

  it('se a AGT rejeitar a que o regista, a que vem no lugar dela leva o mesmo papel', async () => {
    await comecar();
    agt.ordens.rejeitar('E11');
    await pago({ ...papel('55') });
    await enviar();
    const rejeitada = await ultimo();
    expect(rejeitada.estado).toBe('rejeitado');
    const r = await ctx.como(A.director).post(`/facturacao/facturas/${rejeitada.id}/substituir`).send({ nif: null });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(await ultimo()).toMatchObject({ recuperacao: true, sequencia: 2, origem_numero: '55', corrige_documento_id: rejeitada.id });
  });

  it('recusa um papel sem série, sem número, do futuro, ou numa escola que ainda não factura', async () => {
    const recusado = async (corpo, estado, texto) => { const r = await pagar(corpo); expect([r.status, JSON.stringify(r.body)]).toEqual([estado, expect.stringMatching(texto)]); };
    await recusado(papel('1'), 422, /ainda não factura/);
    await comecar();
    await recusado(papel('1', { serie: undefined }), 400, /série que está no papel/);
    await recusado(papel('1', { autorizacao: undefined }), 400, /autorização da AGT que está no bloco/);
    await recusado(papel('ABC'), 422, /série e o número/);
    await recusado(papel('1', { data: `${ANO}-03-03` }), 422, /futura/);
    await recusado({ facturaAnterior: { origem: 'D', numero: 'FR FRA1/3', data: `${ANO}-02-26` } }, 422, /repor uma cópia/);
    expect(await documentos()).toEqual([]);
  });
});

// ======================================================================
describe('A passagem de ano', () => {
  const doAno = async (ano) => (await series()).filter((s) => s.ano === ano).length;

  it('pede as séries do ano novo a partir de 16 de Dezembro, e o que se pagou sem internet a 31 factura-se já com elas', async () => {
    relogio.acertar(`${ANO}-12-10T09:00:00Z`);
    await comecar();
    await facturado();
    relogio.acertar(`${ANO}-12-15T22:30:00Z`); // 23:30 em Luanda
    expect(await pedirSeries()).toBe(0);
    relogio.acertar(`${ANO}-12-15T23:30:00Z`); // já dia 16
    expect((await acompanhar()).comunicacao.anoSeguinte).toBe(ANO + 1);
    expect(await pedirSeries()).toBe(7);
    expect([await doAno(ANO), await doAno(ANO + 1)]).toEqual([7, 7]);

    // Até à meia-noite em Luanda, ainda é o ano velho
    relogio.acertar(`${ANO}-12-31T22:59:00Z`);
    const ultima = await pago();
    expect(await ultimo()).toMatchObject({ data: `${ANO}-12-31`, sequencia: 2 });

    // O telemóvel esteve sem internet: o pagamento de dia 31 só chega dia 2, e leva a data verdadeira
    relogio.acertar(`${ANO + 1}-01-02T08:00:00Z`);
    const atrasado = await pago({ dataPagamento: `${ANO}-12-31` });
    const d = await ultimo();
    expect(d).toMatchObject({ data: `${ANO + 1}-01-02`, sequencia: 1 });
    expect((await series(a, `codigo = '${d.codigo}'`))[0]).toMatchObject({ ano: ANO + 1, tipo: 'FR' });
    expect(await ctx.um('SELECT data_servico FROM fiscal_linhas WHERE documento_id = $1', [d.id])).toEqual({ data_servico: `${ANO}-12-31` });
    expect([ultima.ano, atrasado.ano]).toEqual([ANO, ANO]); // o recibo é do dia em que se pagou
    expect(ultima.numero + 1).toBe(atrasado.numero);

    await enviar();
    expect((await documentos()).map((x) => x.estado)).toEqual(['valido', 'valido', 'valido']);
    await pedirSeries();
    expect((await series()).filter((s) => s.estado !== 'F').every((s) => s.ano === ANO + 1)).toBe(true);
  });

  it('uma nota de crédito em Janeiro sobre uma factura de Dezembro sai na série do ano novo', async () => {
    relogio.acertar(`${ANO}-12-20T09:00:00Z`);
    const r = await ctx.como(A.director).post('/facturacao/series');
    expect(r.body).toEqual({ pedidas: 14 });
    await pedirSeries();
    const p = await facturado();
    relogio.acertar(`${ANO + 1}-01-05T09:00:00Z`);
    expect((await ctx.como(A.director).post(`/pagamentos/${p.id}/anular`).send({ motivo: 'Engano' })).status).toBe(200);
    const nota = await ultimo();
    expect(nota).toMatchObject({ tipo: 'NC', data: `${ANO + 1}-01-05`, sequencia: 1 });
    expect((await series(a, `codigo = '${nota.codigo}'`))[0].ano).toBe(ANO + 1);
    await enviar();
    expect((await documentos()).map((x) => x.estado)).toEqual(['anulado', 'valido']);
  });

  it('se a escola troca de chave com um pedido a caminho, a recusa não conta: repete-se logo com a nova', async () => {
    const pedir = agt.pedirSerie.bind(agt);
    let trocas = 0;
    agt.pedirSerie = async (dados) => {
      if (!trocas++) await ctx.um('UPDATE fiscal_chaves SET fim = clock_timestamp() WHERE escola_id = $1 AND fim IS NULL', [a.id]);
      return pedir(dados);
    };
    await ctx.como(A.director).post('/facturacao/series');
    await pedirSeries();
    expect(registos.filter((t) => /recusou/.test(t))).toEqual([]);
    expect((await acompanhar()).pedidosSeries.filter((x) => x.erros.length)).toEqual([]);
    await pedirSeries();
    expect(await series(a)).toHaveLength(7);
  });

  it('se a AGT não deu as do ano novo a tempo, o pagamento é recusado com a razão, e nada se perde', async () => {
    relogio.acertar(`${ANO}-12-10T09:00:00Z`);
    await comecar();
    agt.ordens.cairTudo();
    relogio.acertar(`${ANO}-12-28T09:00:00Z`);
    await pedirSeries();
    expect((await acompanhar()).pedidosSeries).toHaveLength(7);
    relogio.acertar(`${ANO + 1}-01-04T09:00:00Z`);
    const r = await pagar();
    expect([r.status, r.body.mensagem]).toEqual([422, expect.stringContaining(`Não há uma série de factura-recibo de ${ANO + 1}`)]);
  });
});

// ======================================================================
describe('Repor uma cópia da base de dados', () => {
  /** A base volta a estar como na cópia: sem os últimos pagamentos nem as facturas deles, e com a série mais atrás. */
  async function reporCopia(quantas) {
    const perdidos = (await documentos()).slice(-quantas);
    const ids = perdidos.map((d) => d.id);
    const pagamentos = perdidos.map((d) => d.pagamento_id);
    await semGatilhos(['fiscal_envio_documentos', 'fiscal_linhas', 'fiscal_documentos', 'fiscal_series', 'pagamentos', 'pagamento_itens', 'cobrancas'], async () => {
      await ctx.um('DELETE FROM fiscal_envio_documentos WHERE documento_id = ANY($1::uuid[])', [ids]);
      await ctx.um('DELETE FROM fiscal_linhas WHERE documento_id = ANY($1::uuid[])', [ids]);
      await ctx.um('DELETE FROM fiscal_documentos WHERE id = ANY($1::uuid[])', [ids]);
      await ctx.um(`UPDATE cobrancas SET estado = 'pendente' WHERE id IN (SELECT cobranca_id FROM pagamento_itens WHERE pagamento_id = ANY($1::uuid[]))`, [pagamentos]);
      await ctx.um('DELETE FROM pagamento_itens WHERE pagamento_id = ANY($1::uuid[])', [pagamentos]);
      await ctx.um('DELETE FROM pagamentos WHERE id = ANY($1::uuid[])', [pagamentos]);
      await ctx.um('UPDATE fiscal_series SET proximo = proximo - $2 WHERE codigo = $1', [perdidos[0].codigo, quantas]);
    });
    return perdidos;
  }
  const registar = (copiaDe, jaHouve = 0) => registarReposicao(ctx.bdApp).executar({ copiaDe, jaHouve });
  const duplicado = (d, valor = 1500) => ({ valor, facturaAnterior: { origem: 'D', numero: d.numero, data: d.data } });

  it('fecha a emissão, confirma com a AGT, troca as séries, e nenhum número se repete', async () => {
    await comecar();
    await facturado();
    await pago();
    relogio.passar({ horas: 2 });
    const copia = `${ANO}-03-02T10:30:00Z`;
    await pago({ valor: 2000 });
    await pago({ valor: 3000 });
    await enviar();
    const emitidos = (await documentos()).map((d) => d.numero);
    const [terceira, quarta] = await reporCopia(2);
    expect(await registar(copia)).toEqual([{ codigo: 'LDA-101', ordem: 1 }]);

    // Fechada: o pagamento regista-se, mas sem factura
    expect((await ficha()).facturacao).toMatchObject({ impedimento: 'reposicao', emissaoParada: true });
    expect((await pago()).semFactura).toEqual({ motivos: ['reposicao'] });
    expect((await acompanhar()).reposicao).toMatchObject({ ordem: 1, confirmadaEm: null });
    expect(await inicio()).toMatchObject({ impedimento: 'reposicao' });

    // Com a AGT em baixo continua fechada, por muito que se tente
    const voltar = agt.ordens.cairTudo();
    await pedirSeries();
    await pedirSeries();
    expect((await pago()).semFactura).toEqual({ motivos: ['reposicao'] });
    expect((await ctx.um('SELECT confirmada_em, ultima_falha FROM fiscal_reposicoes'))).toEqual({ confirmada_em: null, ultima_falha: expect.stringMatching(/em baixo/) });
    voltar();

    expect(await pedirSeries()).toBe(7);
    const ecra = (await acompanhar()).reposicao;
    expect(ecra).toMatchObject({ terminadaEm: expect.any(String), porRecuperar: [{ numero: terceira.numero, total: 2000 }, { numero: quarta.numero, total: 3000 }] });
    expect(ecra.series.find((s) => s.codigo === terceira.codigo)).toEqual({ codigo: terceira.codigo, nosso: 2, agt: 4 });
    expect((await series(a, `estado <> 'F'`)).map((s) => s.codigo)).not.toContain(terceira.codigo);
    const nova = await pago();
    expect(emitidos).not.toContain(nova.factura.numero);
    expect(nova.factura.numero).toMatch(/\/1$/);
    await enviar();
    expect((await documentos()).every((d) => d.estado === 'valido')).toBe(true);

    // As que faltam entram pelo duplicado, sem se emitir outra vez
    const antes = (await documentos()).length;
    const errado = await pagar(duplicado(terceira, 1500));
    expect([errado.status, errado.body.mensagem]).toEqual([422, expect.stringMatching(/é de 2000 Kz na AGT, e este pagamento é de 1500 Kz/)]);
    const recuperado = await pago(duplicado(terceira, 2000));
    expect(recuperado).toMatchObject({ facturaRecuperada: terceira.numero });
    expect(recuperado.semFactura).toBeUndefined();
    expect((await documentos()).length).toBe(antes);
    expect((await pagar(duplicado(terceira, 2000))).status).toBe(409);
    expect((await acompanhar()).reposicao.porRecuperar.map((r) => r.numero)).toEqual([quarta.numero]);
    // E não se anulam como se não tivessem factura
    const anular = await ctx.como(A.director).post(`/pagamentos/${recuperado.id}/anular`).send({ motivo: 'Engano' });
    expect([anular.status, anular.body.mensagem]).toEqual([409, expect.stringMatching(/só a AGT a tem/)]);
  });

  it('uma que nem chegou à AGT entra na série das recuperadas, com o número do duplicado', async () => {
    await comecar();
    await facturado();
    agt.ordens.cairTudo();
    await pago({ valor: 2500 });
    const [perdida] = await reporCopia(1);
    novoEnviador();
    await registar(COMECO);
    await pedirSeries();
    const p = await pago(duplicado(perdida, 2500));
    expect(p.factura).toMatchObject({ regista: `factura ${perdida.numero}` });
    expect(await ultimo()).toMatchObject({ recuperacao: true, origem: 'D', origem_numero: '2', origem_serie: perdida.codigo });
    // Uma que cá está não se perdeu
    const [primeira] = await documentos();
    const r = await pagar(duplicado(primeira));
    expect([r.status, r.body.mensagem]).toEqual([409, expect.stringMatching(/não se perdeu/)]);
  });

  it('o que se registou com o duplicado enquanto a emissão estava fechada liga-se sozinho quando a AGT responde', async () => {
    await comecar();
    await facturado();
    await pago({ valor: 2000 });
    await enviar();
    const [perdida] = await reporCopia(1);
    await registar(COMECO);
    const p = await pago(duplicado(perdida, 2000));
    expect(p.semFactura).toEqual({ motivos: ['reposicao'] });
    expect((await acompanhar()).totais.porFacturar).toBe(1);
    await pedirSeries();
    expect((await ficha()).pagamentos.find((x) => x.id === p.id)).toMatchObject({ facturaRecuperada: perdida.numero });
    expect((await acompanhar()).totais.porFacturar).toBe(0);
  });

  it('conta cada reposição, também as que a própria cópia não traz, e uma segunda antes de acabar recomeça', async () => {
    await comecar();
    await facturado();
    expect(await registar(COMECO, 2)).toEqual([{ codigo: 'LDA-101', ordem: 3 }]);
    expect(await registar(COMECO, 3)).toEqual([{ codigo: 'LDA-101', ordem: 3 }]);
    await pedirSeries();
    expect(await registar(COMECO, 1)).toEqual([{ codigo: 'LDA-101', ordem: 4 }]);
    for (const mau of [undefined, 'ontem', '2026-12-28T02:15:00', `${ANO + 5}-01-01T00:00:00Z`]) await expect(registar(mau)).rejects.toThrow(TypeError);
  });

  it('se ninguém o disser, a comparação do dia seguinte descobre-o e fecha a emissão antes de se repetir um número', async () => {
    await comecar();
    await facturado();
    await pago({ valor: 2000 });
    await enviar();
    const [perdida] = await reporCopia(1);
    relogio.passar({ dias: 1 });
    await enviador.conferir();
    expect(registos.at(-1)).toMatch(/URGENTE.*a AGT tem números que o PJschool ainda ia dar/);
    expect((await pago()).semFactura).toEqual({ motivos: ['reposicao'] });
    expect((await acompanhar()).reposicao).toMatchObject({ causa: 'descoberta' });
    await pedirSeries();
    expect((await acompanhar()).reposicao.porRecuperar.map((r) => r.numero)).toEqual([perdida.numero]);
    expect((await pago()).factura.numero).not.toBe(perdida.numero);
  });
});

// ======================================================================
describe('Comparar com a AGT todos os dias', () => {
  const amanha = () => relogio.passar({ dias: 1 });

  it('sem diferenças, diz ao director que dia comparou, e não volta a comparar o mesmo dia', async () => {
    await comecar();
    await facturado();
    for (let i = 0; i < 11; i++) await pago(); // a lista da AGT vem às páginas de dez
    await enviar();
    expect(await enviador.conferir()).toBe(0); // o próprio dia ainda não acabou
    amanha();
    expect(await enviador.conferir()).toBe(1);
    expect(await enviador.conferir()).toBe(0);
    const ecra = await acompanhar();
    expect(ecra.conferencia).toMatchObject({ dia: `${ANO}-03-02`, naAgt: 12, aqui: 12 });
    expect(ecra.diferencas).toEqual([]);
    expect(await inicio()).toBeUndefined();
  });

  it('mostra o que o comprador recusou, o que a AGT não tem e o que tem com outro valor; o director marca o que já viu', async () => {
    await comecar();
    await facturado();
    for (let i = 0; i < 3; i++) await pago();
    await enviar();
    const [recusada, falta, outroValor] = await documentos();
    agt.arquivo.responderComprador(recusada.numero, 'R');
    agt.naSeguinte('listarFacturas', async (tratar) => {
      const r = JSON.parse((await tratar()).corpo);
      const { documentResultList: l } = r.documentListResult;
      r.documentListResult.documentResultList = l.filter((x) => x.documentInfo.documentNo !== falta.numero);
      r.documentListResult.documentResultCount -= 1;
      l.find((x) => x.documentInfo.documentNo === outroValor.numero).documentInfo.documentTotals.grossTotal = 999.5;
      return { estado: 200, corpo: JSON.stringify(r) };
    });
    amanha();
    expect(await enviador.conferir()).toBe(1);
    const { diferencas, totais } = await acompanhar();
    expect(totais).toMatchObject({ diferencas: 2, recusadas: 1 });
    expect(diferencas.map((d) => [d.tipo, d.numero, d.totalAgt, d.total])).toEqual(expect.arrayContaining([
      ['comprador', recusada.numero, 1500, 1500], ['falta_na_agt', falta.numero, null, 1500], ['valor', outroValor.numero, 999.5, 1500]]));
    expect(diferencas[0]).toMatchObject({ alunoId: a.aluno, alunoNome: expect.any(String) });
    expect(await inicio()).toMatchObject({ diferencas: 2, recusadas: 1 });

    const { id } = diferencas.find((d) => d.tipo === 'comprador');
    expect((await ctx.como(A.secretaria).post(`/facturacao/diferencas/${id}/vista`)).status).toBe(403);
    expect((await ctx.como(B.director).post(`/facturacao/diferencas/${id}/vista`)).status).toBe(404);
    // Uma recusa do comprador não basta ver: trata-se (facturacao-regras.test.js)
    expect((await ctx.como(A.director).post(`/facturacao/diferencas/${id}/vista`)).body.mensagem).toMatch(/diga porque a recusou/);
    expect((await ctx.como(A.director).post(`/facturacao/diferencas/${id}/recusa`).send({ motivo: 'Engano dele', decisao: 'certa', prova: 'Matrícula assinada' })).body).toEqual({ id, tratada: true });
    const { id: outra } = diferencas.find((d) => d.tipo === 'valor');
    expect((await ctx.como(A.director).post(`/facturacao/diferencas/${outra}/vista`)).status).toBe(200);
    expect((await acompanhar()).diferencas.map((d) => d.tipo).sort()).toEqual(['falta_na_agt']);

    // Uma semana depois a AGT já as tem certas: resolvem-se sozinhas. A recusa do comprador fica vista e não volta
    relogio.passar({ dias: 6 });
    expect(await enviador.conferir()).toBeGreaterThan(0);
    expect((await acompanhar()).diferencas).toEqual([]);
  });

  it('o comprador tem dois meses: uma recusa ao fim de 40 dias ainda se vê', async () => {
    await comecar();
    await facturado();
    const { numero } = await ultimo();
    amanha();
    await enviador.conferir();
    relogio.passar({ dias: 40 });
    await enviador.conferir();
    agt.arquivo.responderComprador(numero, 'R');
    relogio.passar({ dias: 20 });
    await enviador.conferir();
    expect((await acompanhar()).diferencas).toMatchObject([{ tipo: 'comprador', numero }]);
  });

  it('sem resposta não dá nada por comparado, e com meia lista também não', async () => {
    await comecar();
    await facturado();
    amanha();
    agt.ordens.cairAntes('listarFacturas');
    expect(await enviador.conferir()).toBe(0);
    expect(registos.at(-1)).toMatch(/não foi possível comparar as facturas com a AGT/);
    novoEnviador({ memoria: null });
    agt.naSeguinte('listarFacturas', () => ({ estado: 200, corpo: JSON.stringify({ documentListResult: { documentResultCount: 9, documentResultList: [] } }) }));
    expect(await enviador.conferir()).toBe(0);
    expect((await acompanhar())).toMatchObject({ conferencia: null, diferencas: [] });
  });

  it('duas escolas com o mesmo NIF: as facturas de uma não aparecem como diferenças na outra', async () => {
    await ctx.um('UPDATE fiscal_escolas SET nif = $2 WHERE escola_id = $1', [b.id, a.nif]);
    try {
      await comecar();
      await comecar(b);
      await facturado();
      await facturado({ escola: b });
      amanha();
      expect(await enviador.conferir()).toBe(2);
      expect((await acompanhar()).diferencas).toEqual([]);
      expect((await acompanhar(b)).diferencas).toEqual([]);
    } finally {
      await ctx.um('UPDATE fiscal_escolas SET nif = $2 WHERE escola_id = $1', [b.id, b.nif]);
    }
  });

  it('em ensaio, a simulada reinicia e vai buscar à base o que já tinha aceitado: não aparecem diferenças falsas', async () => {
    await comecar();
    await facturado();
    novoEnviador({ lembraTudo: false });
    amanha();
    expect(await enviador.conferir()).toBe(1);
    expect((await acompanhar()).diferencas).toEqual([]);
  });
});
