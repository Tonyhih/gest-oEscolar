import { generateKeyPairSync } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { criarContexto, A, B } from './contexto.js';
import { ContextoEscola } from '../../src/infra/contexto-escola.js';
import { comContexto } from '../../src/infra/ligacao.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { lerJws } from '../../src/infra/facturacao/jws.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { casosDeUsoFacturacao, verificarFacturas } from '../../src/aplicacao/facturacao/index.js';
import { criarEnviador, ligacoesAgt, prepararEnvio, retomarEnvios, tratarEnvio } from '../../src/aplicacao/facturacao/envio/index.js';
import { hojeEmAngola } from '../../src/util/relogio.js';

// Facturação electrónica, entrega 8: o enviador assina, envia e pergunta o resultado, sempre à AGT simulada, e aguenta o que
// corre mal pelo caminho. As chaves são de ensaio e nascem em cada corrida; os NIF e os nomes são inventados. Vários
// enviadores ao mesmo tempo provam-se num PostgreSQL verdadeiro (tests/bd/envios-concorrentes.js).

const ANO = Number(hojeEmAngola().slice(0, 4));
const HOJE = new Date().toISOString().slice(0, 10);
const cofre = new CofreAberto(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey);
const novaChave = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const programa = new ProgramaFiscal({ nome: 'PJschool Facturação', validacao: 'ENSAIO/0' });
const chaveDoPrograma = await ChavePrivada.gerar();
let ctx, a, b, agt, ligacoes, enviador, registos;

const naEscola = (escola, fn) => comContexto(ctx.bdApp, ContextoEscola.daEscola(escola.id), fn);
const documentos = (escola) => ctx.todos('SELECT * FROM fiscal_documentos WHERE escola_id = $1 ORDER BY emitido_em, sequencia', [escola.id]);
const estados = async (escola) => (await documentos(escola)).map((d) => d.estado);
const envios = (escola) => ctx.todos('SELECT * FROM fiscal_envios WHERE escola_id = $1 ORDER BY criado_em', [escola.id]);
const paragens = (escola) => ctx.todos('SELECT motivo, codigo, serie_id, fim FROM fiscal_paragens WHERE escola_id = $1 ORDER BY inicio', [escola.id]);
const numerosDe = (envio) => JSON.parse(envio.corpo).documents.map((d) => d.documentNo);

/** O tempo passa: os envios à espera ficam na hora e as reservas esgotam-se. */
const passarTempo = () => ctx.um(`UPDATE fiscal_envios SET proxima_em = now() - interval '1 second', reservado_ate = NULL WHERE terminado_em IS NULL`);
/** Deixa o enviador trabalhar até não haver nada para fazer, com as esperas cortadas. */
async function trabalhar(voltas = 12) {
  for (let i = 0; i < voltas; i++) {
    const n = await enviador.assinar() + await enviador.enviar();
    if (!n && !(await ctx.todos('SELECT 1 FROM fiscal_envios WHERE terminado_em IS NULL')).length) return;
    await passarTempo();
  }
}

let seguinte = 0;
async function facturar(escola, quantas = 1) {
  for (let i = 0; i < quantas; i++) {
    const { id } = await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, criado_por)
      VALUES ($1, $2, $3, $4, 1500, $5, $6) RETURNING id`, [escola.id, escola.aluno, escola.rubrica, `Uniforme ${++seguinte}`, HOJE, escola.director.id]);
    const r = await ctx.como(escola.secretaria).post(`/alunos/${escola.aluno}/pagamentos`).send({ cobrancas: [id], metodo: 'numerario' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  }
}
/** Recomeça sem documentos: cada teste conta os seus. */
async function limpar() {
  const tabelas = ['fiscal_paragens', 'fiscal_envio_documentos', 'fiscal_envios', 'fiscal_linhas', 'fiscal_documentos', 'fiscal_chaves', 'fiscal_verificacoes'];
  for (const t of tabelas) await ctx.um(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  for (const t of tabelas) await ctx.um(`DELETE FROM ${t}`);
  await ctx.um('ALTER TABLE fiscal_series DISABLE TRIGGER USER');
  await ctx.um(`UPDATE fiscal_series SET proximo = primeiro, estado = 'A', ultima_emissao_em = NULL`);
  for (const t of [...tabelas, 'fiscal_series']) await ctx.um(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
}
async function porFora(sql, p) {
  await ctx.um('ALTER TABLE fiscal_documentos DISABLE TRIGGER USER');
  try { await ctx.um(sql, p); } finally { await ctx.um('ALTER TABLE fiscal_documentos ENABLE TRIGGER USER'); }
}
const json = (estado, dados) => ({ estado, corpo: JSON.stringify(dados) });
const recusar = (...erros) => () => json(400, { requestID: '', errorList: erros });
/** A resposta sobre os documentos, mudada: fn(documento, i) devolve o que muda em cada um. */
const comDocumentos = (fn, resultCode = '1') => (tratar) => {
  const r = JSON.parse(tratar().corpo);
  r.statusResult.documentStatusList = r.statusResult.documentStatusList.map((d, i) => ({ ...d, ...fn(d, i) }));
  r.statusResult.resultCode = resultCode;
  return json(200, r);
};
const caiu = () => { throw new Error('fetch failed'); };
const recebeuMasCaiu = (tratar) => { tratar(); throw new Error('socket hang up'); };

/** @param {Record<string, any>} [simulada] o que muda na AGT simulada: as regras por confirmar, as chaves que ela conhece */
function novoEnviador(simulada = {}) {
  registos = [];
  const guardar = (nivel) => (texto) => registos.push(`${nivel} ${texto}`);
  ligacoes = ligacoesAgt({ programa, chaveDoPrograma, bd: ctx.bdApp, simulada });
  agt = ligacoes.get('simulado');
  enviador = criarEnviador({ bd: ctx.bdApp, cofre, ligacoes, registo: { log: guardar('log'), warn: guardar('warn'), error: guardar('error') } });
}

beforeAll(async () => {
  ctx = await criarContexto({ cofrePublico: null });
  const preparar = async (codigo, nif, contas) => {
    const { id } = await ctx.um('SELECT id FROM escolas WHERE codigo = $1', [codigo]);
    const director = { id: (await ctx.um(`SELECT id FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' LIMIT 1`, [id])).id, perfil: 'director', escolaId: id };
    const { aluno } = await ctx.um('SELECT aluno_id AS aluno FROM aluno_encarregados WHERE escola_id = $1 ORDER BY aluno_id LIMIT 1', [id]);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [id]);
    await ctx.um(`INSERT INTO fiscal_escolas (escola_id, nif, nome_fiscal, morada_fiscal, regime_iva, codigo_actividade, adesao_agt_em)
      VALUES ($1, $2, 'Colégio Fictício', 'Rua Inventada, 1', 'geral', '85200', '2026-01-01')`, [id, nif]);
    const sede = (await ctx.um(`INSERT INTO fiscal_estabelecimentos (escola_id, nome, morada, codigo_agt) VALUES ($1, 'Sede', 'Rua Inventada, 1', '1') RETURNING id`, [id])).id;
    const { id: rubrica } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, valor, tipo_operacao, tratamento_iva)
      VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Uniformes', 'outro', 1500, 'TB', 'taxa_normal') RETURNING id`, [id]);
    const escola = { id, codigo, nif, director, secretaria: contas.secretaria, aluno, sede, rubrica };
    await naEscola(escola, (l) => casosDeUsoFacturacao(l).registarSerie.executar(director, { estabelecimentoId: sede, tipo: 'FR', ano: ANO, codigo: `FR${codigo.slice(0, 3)}`, ultimo: 100000 }));
    return escola;
  };
  a = await preparar('LDA-101', '5000000001', A);
  b = await preparar('HBO-201', '5000000002', B);
}, 60000);
beforeEach(async () => { await limpar(); novoEnviador(); });

/** Uma primeira factura válida: daí em diante a chave está provada e os envios levam até 30. */
async function provarChave(escola = a) {
  await facturar(escola);
  await trabalhar();
  expect((await estados(escola)).at(-1)).toBe('valido');
}

describe('O caminho normal', () => {
  it('uma factura é assinada, enviada e dada por válida, com o mesmo conteúdo que se emitiu', async () => {
    await facturar(a);
    expect(await enviador.assinar()).toBe(1);
    expect(await estados(a)).toEqual(['por_enviar']); // daqui em diante já pode haver PDF
    expect(await enviador.enviar()).toBe(2); // preparou e entregou
    expect(await estados(a)).toEqual(['enviado']);
    expect(await enviador.enviar()).toBe(0); // a AGT pede que não se pergunte logo
    await passarTempo();
    expect(await enviador.enviar()).toBe(1);
    expect(await estados(a)).toEqual(['valido']);

    const [d] = await documentos(a);
    const [e] = await envios(a);
    expect(e).toMatchObject({ estado: 'concluido', nif: a.nif, ambiente: 'simulado', referencia: expect.any(String), entregas: 1, consultas: 1, validos: 1, reserva: null, proxima_em: null });
    const pedido = JSON.parse(e.corpo);
    expect(pedido).toEqual({ schemaVersion: '2.0', submissionUUID: e.id, taxRegistrationNumber: a.nif, submissionTimeStamp: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      softwareInfo: { softwareInfoDetail: { productId: 'PJschool Facturação', productVersion: '1.0', softwareValidationNumber: 'ENSAIO/0' }, jwsSoftwareSignature: expect.any(String) },
      numberOfEntries: 1, documents: [{
        documentNo: d.numero, documentStatus: 'N', jwsDocumentSignature: d.assinatura, documentDate: d.data, documentType: 'FR', systemEntryDate: expect.stringMatching(/Z$/),
        customerCountry: 'AO', customerTaxID: '999999999', companyName: d.cliente_nome,
        lines: [{ lineNumber: 1, operationType: 'TB', operationDate: d.data, productCode: expect.any(String), productDescription: expect.any(String), quantity: 1, unitOfMeasure: 'UN',
          unitPriceBase: 1315.789473, unitPrice: 1315.789473, creditAmount: 1315.78, settlementAmount: 0,
          taxes: [{ taxType: 'IVA', taxCountryRegion: 'AO', taxCode: 'NOR', taxPercentage: 14, taxContribution: 184.22 }] }],
        documentTotals: { taxPayable: 184.22, netTotal: 1315.78, grossTotal: 1500 } }] });
    // O que a escola assinou é o que segue
    const { publica } = await ctx.um('SELECT publica FROM fiscal_chaves');
    const { documentNo, documentType, documentDate, customerTaxID, customerCountry, companyName, documentTotals } = pedido.documents[0];
    expect(lerJws(d.assinatura, publica)).toEqual({ documentNo, taxRegistrationNumber: a.nif, documentType, documentDate, customerTaxID, customerCountry, companyName, documentTotals });
    expect(lerJws(pedido.softwareInfo.jwsSoftwareSignature, chaveDoPrograma.publica)).toEqual(pedido.softwareInfo.softwareInfoDetail);
    expect((await naEscola(a, (l) => verificarFacturas(l).executar(a.id))).integra).toBe(true);
    expect(registos).toEqual([]);
  });

  it('a pergunta vai assinada com a chave da escola', async () => {
    await facturar(a);
    let pergunta;
    agt.naSeguinte('obterEstado', (tratar, p) => { pergunta = p; return tratar(); });
    await trabalhar();
    const { publica } = await ctx.um('SELECT publica FROM fiscal_chaves');
    expect(lerJws(pergunta.jwsSignature, publica)).toEqual({ taxRegistrationNumber: a.nif, requestID: (await envios(a))[0].referencia });
  });

  it('com uma chave por provar vai uma factura sozinha; depois, 31 fazem dois envios', async () => {
    await facturar(a, 32);
    await trabalhar();
    expect((await envios(a)).map((e) => numerosDe(e).length)).toEqual([1, 30, 1]);
    expect(new Set(await estados(a))).toEqual(new Set(['valido']));
    const enviados = (await envios(a)).flatMap(numerosDe);
    expect(enviados).toEqual((await documentos(a)).map((d) => d.numero)); // as mais antigas primeiro, e cada uma uma vez
  });

  it('duas escolas nunca seguem no mesmo envio', async () => {
    await facturar(a, 3);
    await facturar(b, 3);
    await trabalhar();
    for (const escola of [a, b]) {
      for (const e of await envios(escola)) {
        expect(JSON.parse(e.corpo).taxRegistrationNumber).toBe(escola.nif);
        const doutras = await ctx.todos('SELECT 1 FROM fiscal_envio_documentos x JOIN fiscal_documentos d ON d.id = x.documento_id WHERE x.envio_id = $1 AND d.escola_id <> $2', [e.id, escola.id]);
        expect(doutras).toEqual([]);
      }
      expect(await estados(escola)).toEqual(['valido', 'valido', 'valido']);
    }
    await naEscola(a, async (l) => expect((await l.query('SELECT DISTINCT escola_id FROM fiscal_envios')).rows).toEqual([{ escola_id: a.id }]));
  });

  it('fora do ensaio, as facturas assinam-se e esperam: ainda não há ligação à AGT', async () => {
    await facturar(a);
    await porFora(`UPDATE fiscal_documentos SET ambiente = 'producao'`);
    expect(await ctx.bdApp.ligacao().usar(ContextoEscola.plataforma()).query('SELECT 1')).toBeTruthy();
    await trabalhar(3);
    expect(await envios(a)).toEqual([]);
    expect(await estados(a)).toEqual(['por_assinar']); // sem chave da AGT, nem isso
  });
});

describe('A rede falha', () => {
  it('antes de a AGT receber: repete-se o mesmo pedido, cada vez com mais espera', async () => {
    await provarChave();
    await facturar(a, 2);
    agt.naSeguinte('registarFactura', caiu).naSeguinte('registarFactura', caiu).naSeguinte('registarFactura', () => json(503, {}));
    await enviador.assinar();
    const esperas = [];
    for (let i = 0; i < 3; i++) {
      await enviador.enviar();
      esperas.push(Math.round((await ctx.um(`SELECT extract(epoch FROM proxima_em - clock_timestamp())::float AS s FROM fiscal_envios WHERE estado = 'por_entregar'`)).s));
      expect((await estados(a)).slice(1)).toEqual(['por_enviar', 'por_enviar']);
      await passarTempo();
    }
    expect(esperas).toEqual([5, 10, 20]);
    const [, antes] = await envios(a);
    expect(antes).toMatchObject({ entregas: 3, ultima_falha: 'A AGT respondeu com HTTP 503.' });
    await trabalhar();
    const depois = (await envios(a)).at(-1);
    expect(await envios(a)).toHaveLength(2);
    expect(depois).toMatchObject({ id: antes.id, corpo: antes.corpo, estado: 'concluido', entregas: 4 });
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
  });

  it('depois de a AGT receber: o pedido repetido traz a referência original e nada fica duplicado', async () => {
    await provarChave();
    await facturar(a, 2);
    const referencias = [];
    agt.naSeguinte('registarFactura', (tratar) => { referencias.push(JSON.parse(tratar().corpo).requestID); caiu(); });
    await trabalhar();
    expect(await envios(a)).toHaveLength(2);
    expect((await envios(a)).at(-1)).toMatchObject({ estado: 'concluido', referencia: referencias[0], entregas: 2 });
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
  });

  it('enquanto a AGT está em baixo, as facturas novas são assinadas e juntam-se num só envio seguinte', async () => {
    await provarChave();
    await facturar(a);
    for (let i = 0; i < 3; i++) agt.naSeguinte('registarFactura', caiu);
    for (let i = 0; i < 3; i++) {
      await enviador.assinar();
      await enviador.enviar();
      await facturar(a, 2);
      await passarTempo();
    }
    await enviador.assinar();
    expect(await envios(a)).toHaveLength(2);
    expect((await estados(a)).slice(1)).toEqual(Array(7).fill('por_enviar'));
    await trabalhar();
    expect((await envios(a)).map((e) => numerosDe(e).length)).toEqual([1, 1, 6]);
    expect(new Set(await estados(a))).toEqual(new Set(['valido']));
  });

  it('ao perguntar: a factura continua enviada e volta-se a perguntar', async () => {
    await facturar(a);
    agt.naSeguinte('obterEstado', caiu).naSeguinte('obterEstado', () => ({ estado: 200, corpo: '<html>' })).naSeguinte('obterEstado', () => json(200, { statusResult: { resultCode: '5' } }));
    await enviador.assinar();
    await enviador.enviar();
    for (let i = 0; i < 3; i++) { await passarTempo(); await enviador.enviar(); expect(await estados(a)).toEqual(['enviado']); }
    await trabalhar();
    expect(await estados(a)).toEqual(['valido']);
    expect((await envios(a))[0]).toMatchObject({ entregas: 1, consultas: 4 });
  });
});

describe('O enviador cai a meio', () => {
  it('depois de assinar, depois de gravar o envio ou depois de o entregar: outro arranque retoma', async () => {
    await provarChave();
    await facturar(a, 2);
    await enviador.assinar();
    // Gravou o envio e caiu antes de o entregar
    const { envioId } = await naEscola(a, (l) => prepararEnvio(l, { ligacoes }).executar(a.id, { nif: a.nif, ambiente: 'simulado' }));
    // Outro pega-lhe, entrega-o e cai antes de registar a resposta
    let entregues = 0;
    const cai = { entregar: async (corpo) => { entregues += 1; await agt.entregar(corpo); throw new Error('processo morto'); } };
    await expect(naEscola(a, (l) => tratarEnvio(l, { ligacoes: new Map([['simulado', cai]]), cofre }).executar(a.id, envioId))).rejects.toThrow(/processo morto/);
    // Enquanto a reserva dura, ninguém lhe mexe
    expect(await enviador.enviar()).toBe(0);
    expect(await naEscola(a, (l) => tratarEnvio(l, { ligacoes, cofre }).executar(a.id, envioId))).toBeNull();
    expect(entregues).toBe(1);
    await trabalhar();
    expect(await envios(a)).toHaveLength(2);
    expect((await envios(a)).at(-1)).toMatchObject({ id: envioId, estado: 'concluido', entregas: 2 });
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
  });

  it('quem perdeu a reserva não regista a resposta que trazia', async () => {
    await facturar(a);
    await enviador.assinar();
    const { envioId } = await naEscola(a, (l) => prepararEnvio(l, { ligacoes }).executar(a.id, { nif: a.nif, ambiente: 'simulado' }));
    const lento = { entregar: async (corpo) => {
      const r = await agt.entregar(corpo);
      await passarTempo(); // a reserva esgotou-se e outro fez tudo entretanto
      await enviador.enviar();
      return r;
    } };
    expect(await naEscola(a, (l) => tratarEnvio(l, { ligacoes: new Map([['simulado', lento]]), cofre }).executar(a.id, envioId))).toBeNull();
    expect((await envios(a))[0]).toMatchObject({ estado: 'aceite', entregas: 2 });
    await trabalhar();
    expect(await estados(a)).toEqual(['valido']);
  });

  it('o simulador reinicia e esquece-se: responde «cancelado» e as facturas seguem noutro envio, com o mesmo número', async () => {
    await provarChave();
    await facturar(a, 2);
    await enviador.assinar();
    await enviador.enviar();
    const numeros = (await documentos(a)).map((d) => d.numero);
    novoEnviador();
    await trabalhar();
    expect((await envios(a)).map((e) => e.estado)).toEqual(['concluido', 'cancelado', 'concluido']);
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
    expect((await documentos(a)).map((d) => d.numero)).toEqual(numeros);
    expect((await ctx.todos(`SELECT resultado, count(*)::int AS n FROM fiscal_envio_documentos GROUP BY 1 ORDER BY 1`))).toEqual([{ resultado: 'devolvido', n: 2 }, { resultado: 'valido', n: 3 }]);
  });
});

describe('O que a AGT responde', () => {
  it('válida, com penalização ou rejeitada: cada uma fica com o seu resultado e os erros', async () => {
    await provarChave();
    await facturar(a, 3);
    agt.naSeguinte('obterEstado', comDocumentos((_, i) => [{}, { documentStatus: 'P', errorList: [{ errorCode: 'P01', errorDescription: 'Fora do prazo.' }] },
      { documentStatus: 'I', errorList: [{ errorCode: 'E15', errorDescription: 'Total errado.' }] }][i]));
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido', 'rejeitado']);
    const r = await ctx.todos(`SELECT x.resultado, x.erros FROM fiscal_envio_documentos x JOIN fiscal_documentos d ON d.id = x.documento_id ORDER BY d.sequencia`);
    expect(r.slice(1)).toEqual([{ resultado: 'valido', erros: [] }, { resultado: 'valido_com_aviso', erros: [{ codigo: 'P01', descricao: 'Fora do prazo.' }] },
      { resultado: 'rejeitado', erros: [{ codigo: 'E15', descricao: 'Total errado.' }] }]);
    const numeros = (await documentos(a)).map((d) => d.numero);
    expect(registos).toEqual([`warn LDA-101: a AGT aceitou a factura ${numeros[2]} com penalização.`, `warn LDA-101: a AGT rejeitou a factura ${numeros[3]} (E15).`]);
    expect(await paragens(a)).toEqual([]); // o erro era da factura: as outras seguem
    await facturar(a);
    await trabalhar();
    expect((await estados(a)).at(-1)).toBe('valido');
  });

  it('cedo de mais ou a tratar: espera e volta a perguntar', async () => {
    await facturar(a);
    agt.naSeguinte('obterEstado', () => json(422, { errorEntry: { errorCode: 'E97', errorDescription: 'Prematuro' } }))
      .naSeguinte('obterEstado', () => json(422, { errorEntry: { errorCode: 'E96', errorDescription: 'Em processamento' } }))
      .naSeguinte('obterEstado', () => json(429, {}))
      .naSeguinte('obterEstado', (_, p) => json(200, { statusResult: { requestID: p.requestID, resultCode: 8, documentStatusList: [] } }));
    await trabalhar();
    expect(await estados(a)).toEqual(['valido']);
    expect((await envios(a))[0]).toMatchObject({ entregas: 1, consultas: 5, estado: 'concluido' });
    expect(registos).toEqual([]);
  });

  it('só sobre algumas: guarda essas e continua a perguntar pelas outras', async () => {
    await provarChave();
    await facturar(a, 2);
    agt.naSeguinte('obterEstado', (tratar) => { const r = JSON.parse(tratar().corpo); r.statusResult.documentStatusList.pop(); return json(200, r); });
    await enviador.assinar();
    await enviador.enviar();
    await passarTempo();
    await enviador.enviar();
    expect(await estados(a)).toEqual(['valido', 'valido', 'enviado']);
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
    expect((await envios(a)).at(-1)).toMatchObject({ estado: 'concluido', validos: 2 });
  });

  it('já registada (E09): vale o que a AGT decidiu no pedido em que ela entrou', async () => {
    await provarChave();
    await facturar(a, 2);
    // O primeiro pedido é aceite, mas a AGT diz que o cancelou: as facturas seguem noutro e ela já as tem
    agt.naSeguinte('obterEstado', (_, p) => json(200, { statusResult: { requestID: p.requestID, resultCode: '9', documentStatusList: [] } }));
    await trabalhar();
    expect((await envios(a)).map((e) => e.estado)).toEqual(['concluido', 'cancelado', 'concluido']);
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
  });

  it('já registada, mas sem se conseguir saber em que pedido: não adivinha', async () => {
    await provarChave();
    await facturar(a);
    agt.naSeguinte('obterEstado', comDocumentos(() => ({ documentStatus: 'I', errorList: [{ errorCode: 'E09', errorDescription: 'Já registado' }] }), '2'));
    await enviador.assinar();
    await enviador.enviar();
    await passarTempo();
    await enviador.enviar();
    expect((await estados(a)).at(-1)).toBe('enviado');
    expect((await envios(a)).at(-1)).toMatchObject({ estado: 'aceite', ultima_falha: expect.stringMatching(/ainda não respondeu sobre 1/) });
  });
});

describe('Um pedido recusado inteiro', () => {
  const emFila = async (n) => { await provarChave(); await facturar(a, n); };

  it('por causa de uma factura: essa pára e as outras seguem', async () => {
    await emFila(3);
    const [, , ma] = await (async () => { await enviador.assinar(); return documentos(a); })();
    agt.naSeguinte('registarFactura', recusar({ idError: 'E12', descriptionError: 'Campo inválido.', documentNo: ma.numero }));
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'valido', 'parado', 'valido']);
    expect((await envios(a)).map((e) => e.estado)).toEqual(['concluido', 'recusado', 'concluido']);
    expect(await ctx.um(`SELECT resultado, erros FROM fiscal_envio_documentos WHERE documento_id = $1`, [ma.id])).toEqual({ resultado: 'devolvido', erros: [{ codigo: 'E12', descricao: 'Campo inválido.' }] });
    expect(await naEscola(a, (l) => retomarEnvios(l).executar(a.id))).toEqual({ paragens: [], documentos: 1 });
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido', 'valido']);
  });

  it.each([['E28', 'adesao', 'escola'], ['E07', 'programa', 'equipa'], ['E03', 'tecnico', 'equipa']])('%s: os envios param (%s) e recomeçam quando se resolver', async (codigo, motivo, quem) => {
    await emFila(2);
    agt.naSeguinte('registarFactura', recusar({ idError: codigo, descriptionError: 'Não.' }));
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'parado', 'parado']);
    expect(await paragens(a)).toEqual([{ motivo, codigo, serie_id: null, fim: null }]);
    expect(registos.join('\n')).toMatch(new RegExp(`os envios pararam: .* \\(${codigo}\\)\\. Resolve-o a ${quem}`));
    // O que se emitir entretanto assina-se e espera
    await facturar(a);
    await facturar(b);
    await trabalhar(3);
    expect((await estados(a)).at(-1)).toBe('por_enviar');
    expect(await envios(a)).toHaveLength(2);
    // Se a AGT não reconhece o programa, nenhuma escola envia; o resto é só desta
    expect([await estados(b), (await envios(b)).length]).toEqual(motivo === 'programa' ? [['por_enviar'], 0] : [['valido'], 1]);
    expect(await naEscola(a, (l) => retomarEnvios(l).executar(a.id))).toEqual({ paragens: [{ motivo, codigo }], documentos: 2 });
    await trabalhar();
    expect(new Set([...await estados(a), ...await estados(b)])).toEqual(new Set(['valido']));
  });

  it('por causa do programa, os envios já preparados das outras escolas também esperam', async () => {
    await facturar(b);
    agt.naSeguinte('registarFactura', caiu);
    await enviador.assinar();
    await enviador.enviar(); // o da B fica preparado, à espera de nova tentativa
    await facturar(a);
    await enviador.assinar();
    agt.naSeguinte('registarFactura', recusar({ idError: 'E07', descriptionError: 'Não certificado.' }));
    await enviador.enviar();
    expect(await estados(a)).toEqual(['parado']);
    await passarTempo();
    expect(await enviador.enviar()).toBe(0);
    expect((await envios(b))[0]).toMatchObject({ estado: 'por_entregar', entregas: 1 });
    for (const escola of [a, b]) await naEscola(escola, (l) => retomarEnvios(l).executar(escola.id));
    await trabalhar();
    expect([...await estados(a), ...await estados(b)]).toEqual(['valido', 'valido']);
  });

  it('por causa da série: só ela pára', async () => {
    await emFila(1);
    await enviador.assinar();
    const [, d] = await documentos(a);
    agt.naSeguinte('registarFactura', recusar({ idError: 'E35', descriptionError: 'Série fechada.', documentNo: d.numero }));
    await trabalhar();
    expect(await paragens(a)).toEqual([{ motivo: 'serie', codigo: 'E35', serie_id: d.serie_id, fim: null }]);
    await facturar(a);
    await trabalhar(3);
    expect(await estados(a)).toEqual(['valido', 'parado', 'por_enviar']);
  });

  it('por ser antigo (E06): faz-se outro com a hora certa; acabado de fazer, é o relógio que está errado e pára', async () => {
    await emFila(1);
    agt.naSeguinte('registarFactura', caiu);
    await enviador.assinar();
    await enviador.enviar();
    await ctx.um('ALTER TABLE fiscal_envios DISABLE TRIGGER USER');
    await ctx.um(`UPDATE fiscal_envios SET criado_em = now() - interval '2 days' WHERE estado = 'por_entregar'`);
    await ctx.um('ALTER TABLE fiscal_envios ENABLE TRIGGER USER');
    await passarTempo();
    const fora = recusar({ idError: 'E06', descriptionError: 'Data fora do período.' });
    agt.naSeguinte('registarFactura', fora);
    await enviador.enviar();
    expect((await envios(a)).map((e) => e.estado)).toEqual(['recusado', 'concluido']); // o antigo primeiro
    expect(await estados(a)).toEqual(['valido', 'por_enviar']);
    expect(await paragens(a)).toEqual([]);
    agt.naSeguinte('registarFactura', fora);
    await enviador.enviar();
    expect(await paragens(a)).toEqual([{ motivo: 'tecnico', codigo: 'E06', serie_id: null, fim: null }]);
    expect(await estados(a)).toEqual(['valido', 'parado']);
  });

  it('depois de aceite, sem decidir nenhuma: as facturas não se perdem', async () => {
    await emFila(2);
    agt.naSeguinte('obterEstado', (_, p) => json(200, { statusResult: { requestID: p.requestID, resultCode: '2', documentStatusList: [], requestErrorList: [{ errorCode: 'E08', errorDescription: 'Assinatura do programa.' }] } }));
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'parado', 'parado']);
    expect(await paragens(a)).toMatchObject([{ motivo: 'programa', codigo: 'E08' }]);
  });

  it('uma factura que volta para trás cinco vezes pára, em vez de andar às voltas', async () => {
    await emFila(1);
    for (let i = 0; i < 6; i++) agt.naSeguinte('obterEstado', (_, p) => json(200, { statusResult: { requestID: p.requestID, resultCode: '9', documentStatusList: [] } }));
    await trabalhar(30);
    expect((await envios(a)).filter((e) => e.estado === 'cancelado')).toHaveLength(5);
    expect(await estados(a)).toEqual(['valido', 'parado']);
    expect(await paragens(a)).toMatchObject([{ motivo: 'tecnico' }]);
  });

  it('uma pergunta recusada não devolve as facturas: a AGT tem-nas', async () => {
    await emFila(1);
    agt.naSeguinte('obterEstado', () => json(400, { errorList: [{ idError: 'E40', descriptionError: 'Assinatura do pedido.' }] }));
    await enviador.assinar();
    await enviador.enviar();
    await passarTempo();
    await enviador.enviar();
    expect((await estados(a)).at(-1)).toBe('enviado');
    expect(await paragens(a)).toMatchObject([{ motivo: 'chave', codigo: 'E40' }]);
    await trabalhar();
    expect((await estados(a)).at(-1)).toBe('valido'); // continuou a perguntar
  });
});

describe('Com a AGT simulada a conferir e a obedecer', () => {
  it('só há ligação para as escolas em ensaio', () => { expect([...ligacoes.keys()]).toEqual(['simulado']); });

  it('dois meses de propina isenta, um uniforme com IVA e o NIF do encarregado: a factura é válida, e continua sem valor fiscal', async () => {
    const { id: propina } = await ctx.um(`INSERT INTO rubricas (escola_id, ano_lectivo_id, nome, tipo, meses, valor, tipo_operacao, tratamento_iva)
      VALUES ($1, (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo), 'Propina de ensaio', 'propina', '{10,11}', 45000.55, 'SE', 'isento_ensino') RETURNING id`, [a.id]);
    const cobrar = async (rubrica, descricao, valor, mes) => (await ctx.um(`INSERT INTO cobrancas (escola_id, aluno_id, rubrica_id, descricao, valor, vencimento, mes_referencia, criado_por)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [a.id, a.aluno, rubrica, descricao, valor, HOJE, mes, a.director.id])).id;
    const cobrancas = [await cobrar(propina, 'Propina 1', 45000.55, `${ANO - 1}-10-01`), await cobrar(propina, 'Propina 2', 45000.55, `${ANO - 1}-11-01`), await cobrar(a.rubrica, 'Uniforme', 7333.33, null)];
    const r = await ctx.como(a.secretaria).post(`/alunos/${a.aluno}/pagamentos`).send({ cobrancas, metodo: 'numerario', nifCliente: '5000000077' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await trabalhar();
    expect(await estados(a)).toEqual(['valido']);
    const [enviada] = JSON.parse((await envios(a))[0].corpo).documents;
    expect(enviada).toMatchObject({ customerTaxID: '5000000077', documentTotals: { grossTotal: 97334.43 } });
    expect(enviada.lines.map((l) => l.taxes[0].taxCode).sort()).toEqual(['ISE', 'ISE', 'NOR']);
    const ficha = (await ctx.como(a.secretaria).get(`/alunos/${a.aluno}/financas`)).body;
    expect(ficha.pagamentos.find((p) => p.id === r.body.id).factura).toMatchObject({ estado: 'valido', semValorFiscal: true });
  });

  it.each([[true], [false]])('o programa assinado com a chave errada: param os envios de todas, seja dito na hora (%s) ou só ao perguntar', async (recusaNaHora) => {
    novoEnviador({ chaveDoPrograma: (await ChavePrivada.gerar()).publica, regras: { recusaNaHora } });
    await facturar(a);
    await trabalhar(4);
    expect((await estados(a))[0]).toBe(recusaNaHora ? 'parado' : 'enviado'); // sem poder perguntar, não se adivinha
    expect(await paragens(a)).toEqual([{ motivo: 'programa', codigo: 'E08', serie_id: null, fim: null }]);
    await facturar(b);
    await trabalhar(3);
    expect(await envios(b)).toEqual([]);
  });

  it.each(['em_curso', 'prematura', 'E96', 'E97'])('demora a decidir (%s): pergunta-se outra vez, sem enviar de novo', async (como) => {
    await facturar(a);
    agt.ordens.demorar(3, { como });
    await trabalhar();
    expect(await estados(a)).toEqual(['valido']);
    expect(await envios(a)).toMatchObject([{ entregas: 1, consultas: 4 }]);
    expect(registos).toEqual([]);
  });

  it('cai, cala-se, pede para esperar e recebe duas vezes: cada factura entra uma só vez', async () => {
    novoEnviador({ tempoMaximo: 500 });
    await provarChave();
    await facturar(a, 3);
    agt.ordens.cairAntes('registarFactura').esperar('registarFactura').cairDepois('registarFactura').calar('registarFactura').repetir('registarFactura')
      .cairAntes('obterEstado').calar('obterEstado').esperar('obterEstado').repetir('obterEstado');
    await trabalhar(20);
    expect(await estados(a)).toEqual(Array(4).fill('valido'));
    expect(await envios(a)).toHaveLength(2);
    expect((await envios(a)).at(-1)).toMatchObject({ estado: 'concluido', entregas: 5, validos: 3 });
    expect(await ctx.todos('SELECT resultado, count(*)::int AS n FROM fiscal_envio_documentos GROUP BY 1')).toEqual([{ resultado: 'valido', n: 4 }]);
  });

  it('cancela um pedido que tinha aceitado: as facturas seguem noutro, com o mesmo número', async () => {
    await provarChave();
    await facturar(a, 2);
    agt.ordens.cancelar();
    await trabalhar();
    expect((await envios(a)).map((e) => e.estado)).toEqual(['concluido', 'cancelado', 'concluido']);
    expect(numerosDe((await envios(a))[2])).toEqual(numerosDe((await envios(a))[1]));
    expect(await estados(a)).toEqual(['valido', 'valido', 'valido']);
  });

  it('rejeita uma e penaliza outra: a rejeitada nunca mais segue, nem quando se retomam os envios, e a seguinte leva um número novo', async () => {
    await provarChave();
    await facturar(a, 3);
    await enviador.assinar();
    const [, ma, tarde] = await documentos(a);
    agt.ordens.rejeitar('E11', { documento: ma.numero }).penalizar('P01', { documento: tarde.numero });
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'rejeitado', 'valido', 'valido']);
    expect(registos).toEqual([`warn LDA-101: a AGT rejeitou a factura ${ma.numero} (E11).`, `warn LDA-101: a AGT aceitou a factura ${tarde.numero} com penalização.`]);
    await naEscola(a, (l) => retomarEnvios(l).executar(a.id));
    await facturar(a);
    await trabalhar();
    expect(await estados(a)).toEqual(['valido', 'rejeitado', 'valido', 'valido', 'valido']);
    expect((await envios(a)).flatMap(numerosDe).filter((n) => n === ma.numero)).toHaveLength(1);
    expect((await documentos(a)).map((d) => Number(d.sequencia))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('A chave da escola', () => {
  /** Com o ambiente «testes» ligado ao simulador, para se poder trocar a chave como a sério. */
  async function comChaveVerdadeira(fn) {
    ligacoes.set('testes', agt);
    enviador = criarEnviador({ bd: ctx.bdApp, cofre, ligacoes, registo: { log: () => {}, warn: (t) => registos.push(t), error: (t) => registos.push(t) } });
    await ctx.um(`UPDATE fiscal_escolas SET ambiente = 'testes' WHERE escola_id = $1`, [a.id]);
    const serie = await ctx.um(`SELECT id FROM fiscal_series WHERE escola_id = $1 AND ambiente = 'testes'`, [a.id]);
    if (!serie) await naEscola(a, (l) => casosDeUsoFacturacao(l).registarSerie.executar(a.director, { estabelecimentoId: a.sede, tipo: 'FR', ano: ANO, codigo: 'FRTST', ultimo: 100000 }));
    const guardar = () => naEscola(a, (l) => casosDeUsoFacturacao(l, { cofre }).guardarChave.executar(a.director, { chave: novaChave() }));
    try { await guardar(); await fn(guardar); } finally { await ctx.um(`UPDATE fiscal_escolas SET ambiente = 'simulado' WHERE escola_id = $1`, [a.id]); }
  }
  const E40 = { errorCode: 'E40', errorDescription: 'Assinatura inválida.' };

  it('errada: só se perde o número de uma factura, os envios param, e recomeçam sozinhos com a chave nova', async () => {
    await comChaveVerdadeira(async (guardar) => {
      await facturar(a, 4);
      agt.naSeguinte('obterEstado', comDocumentos(() => ({ documentStatus: 'I', errorList: [E40] }), '2'));
      await trabalhar(5);
      expect(await estados(a)).toEqual(['rejeitado', 'por_enviar', 'por_enviar', 'por_enviar']);
      expect(await paragens(a)).toEqual([{ motivo: 'chave', codigo: 'E40', serie_id: null, fim: null }]);
      await guardar();
      expect((await paragens(a))[0].fim).not.toBeNull();
      expect(await estados(a)).toEqual(['rejeitado', 'parado', 'parado', 'parado']);
      await trabalhar();
      expect(await estados(a)).toEqual(['rejeitado', 'valido', 'valido', 'valido']);
      const chave = (await ctx.um('SELECT id FROM fiscal_chaves WHERE escola_id = $1 AND fim IS NULL', [a.id])).id;
      expect((await documentos(a)).slice(1).map((d) => d.chave_id)).toEqual([chave, chave, chave]);
    });
  });

  it('trocada com um envio por entregar que nunca saiu: ele não segue e as facturas assinam-se com a nova', async () => {
    await comChaveVerdadeira(async (guardar) => {
      await facturar(a);
      await enviador.assinar();
      await naEscola(a, (l) => prepararEnvio(l, { ligacoes }).executar(a.id, { nif: a.nif, ambiente: 'testes' }));
      await guardar();
      expect(await estados(a)).toEqual(['por_enviar']); // está num envio: não se lhe mexe
      await trabalhar();
      expect((await envios(a)).map((e) => [e.estado, e.referencia === null])).toEqual([['recusado', true], ['concluido', false]]);
      expect(await estados(a)).toEqual(['valido']);
    });
  });

  it('trocada com um envio que a AGT talvez tenha recebido: repete-se o mesmo, sem assinar outra vez', async () => {
    await comChaveVerdadeira(async (guardar) => {
      await facturar(a);
      agt.naSeguinte('registarFactura', recebeuMasCaiu);
      await enviador.assinar();
      await enviador.enviar();
      const { assinatura } = (await documentos(a))[0];
      await guardar();
      await trabalhar();
      expect(await envios(a)).toHaveLength(1);
      expect((await documentos(a))[0]).toMatchObject({ estado: 'valido', assinatura });
    });
  });

  // Daqui para baixo não se inventa a resposta: a AGT simulada confere mesmo as assinaturas
  it('diferente da que está no portal da AGT: a primeira factura espera, as outras não seguem, e só ela se perde quando se corrige', async () => {
    let noPortal = (await ChavePrivada.gerar()).publica;
    novoEnviador({ chavesDoNif: async () => [{ publica: noPortal, vale: true }] });
    await comChaveVerdadeira(async (guardar) => {
      await facturar(a, 4);
      await trabalhar(4);
      expect(await estados(a)).toEqual(['enviado', 'por_enviar', 'por_enviar', 'por_enviar']); // nem a pergunta ela aceita
      expect(await paragens(a)).toEqual([{ motivo: 'chave', codigo: 'E40', serie_id: null, fim: null }]);
      await guardar();
      noPortal = (await ctx.um('SELECT publica FROM fiscal_chaves WHERE escola_id = $1 AND fim IS NULL', [a.id])).publica;
      await trabalhar();
      expect(await estados(a)).toEqual(['rejeitado', 'valido', 'valido', 'valido']);
    });
  });

  it.each([[false, 'rejeitado'], [true, 'valido']])('trocada com um envio que não chegou à AGT: se ela aceita a chave anterior (%s), a factura fica «%s» e as seguintes entram', async (aceitaChaveAnterior, estado) => {
    novoEnviador({ regras: { aceitaChaveAnterior } });
    await comChaveVerdadeira(async (guardar) => {
      await facturar(a);
      agt.ordens.cairAntes('registarFactura');
      await enviador.assinar();
      await enviador.enviar();
      await guardar(); // daqui não se sabe se o pedido chegou: repete-se igual
      await trabalhar();
      expect(await estados(a)).toEqual([estado]);
      expect(await envios(a)).toHaveLength(1);
      await facturar(a);
      await trabalhar();
      expect(await estados(a)).toEqual([estado, 'valido']);
      expect((await paragens(a)).filter((p) => !p.fim)).toEqual([]);
    });
  });
});

describe('Uma factura alterada depois de assinada', () => {
  it('não segue, as outras seguem, e avisa-se uma vez por hora', async () => {
    await provarChave();
    await facturar(a, 3);
    await enviador.assinar();
    const [, , ma] = await documentos(a);
    await porFora(`UPDATE fiscal_documentos SET cliente_nome = 'Outro' WHERE id = $1`, [ma.id]);
    await trabalhar();
    await trabalhar(3);
    expect(await estados(a)).toEqual(['valido', 'valido', 'por_enviar', 'valido']);
    expect(registos).toEqual([`error URGENTE. LDA-101: a factura ${ma.numero} foi alterada depois de emitida. Não se assina nem se envia.`]);
  });
});

describe('Todos os dias', () => {
  it('verifica as facturas de cada escola uma vez, e diz quando alguma foi alterada', async () => {
    await facturar(a);
    await trabalhar();
    await enviador.verificar();
    expect(registos).toEqual(['log Verificação das facturas: HBO-201: 0 documento(s) conferido(s), sem alterações.', 'log Verificação das facturas: LDA-101: 1 documento(s) conferido(s), sem alterações.']);
    novoEnviador(); // reiniciar não a repete
    await enviador.verificar();
    expect(registos).toEqual([]);
    // No dia seguinte
    await ctx.um('ALTER TABLE fiscal_verificacoes DISABLE TRIGGER USER');
    await ctx.um(`UPDATE fiscal_verificacoes SET verificada_em = verificada_em - interval '1 day'`);
    await ctx.um('ALTER TABLE fiscal_verificacoes ENABLE TRIGGER USER');
    await porFora('UPDATE fiscal_documentos SET cliente_nome = $1', ['Outro']);
    await enviador.verificar();
    expect(registos).toContainEqual(expect.stringMatching(/^error Verificação das facturas: LDA-101: \d problema\(s\) em 1 documento\(s\)\. A emissão desta escola fica parada\.$/));
    expect((await ctx.um('SELECT integra FROM fiscal_verificacoes WHERE escola_id = $1 ORDER BY verificada_em DESC LIMIT 1', [a.id])).integra).toBe(false);
  });

  it('avisa das facturas atrasadas, às 2 horas e com mais força às 12', async () => {
    await facturar(a);
    await enviador.avisar();
    expect(registos).toEqual([]);
    await porFora(`UPDATE fiscal_documentos SET emitido_em = emitido_em - interval '3 hours'`);
    await enviador.avisar();
    await porFora(`UPDATE fiscal_documentos SET emitido_em = emitido_em - interval '10 hours'`);
    await enviador.avisar();
    expect(registos).toEqual(['warn LDA-101: 1 factura(s) em «por_assinar» há 3 horas ou mais.', 'error URGENTE. LDA-101: 1 factura(s) em «por_assinar» há 13 horas ou mais.']);
  });
});

describe('Uma escola com problemas não pára as outras', () => {
  it('a que falha fica de lado um minuto e diz-se porquê', async () => {
    await facturar(a);
    await trabalhar(1);
    await ctx.um('ALTER TABLE fiscal_chaves DISABLE TRIGGER USER');
    await ctx.um(`UPDATE fiscal_chaves SET cifrado = '\\x00' WHERE escola_id = $1`, [a.id]);
    await ctx.um('ALTER TABLE fiscal_chaves ENABLE TRIGGER USER');
    await facturar(a);
    await facturar(b);
    await enviador.assinar();
    await enviador.assinar();
    expect((await estados(a)).at(-1)).toBe('por_assinar');
    expect(await estados(b)).toEqual(['por_enviar']);
    expect(registos).toEqual(['error LDA-101: não foi possível assinar (A chave guardada desta escola não abre: foi alterada ou não é dela.).']);
  });
});

describe('Com o módulo desligado', () => {
  it('não há nada para fazer; e o que já se tinha emitido segue até ao fim', async () => {
    expect(await enviador.assinar() + await enviador.enviar()).toBe(0);
    await facturar(a);
    await ctx.um('UPDATE escolas SET facturacao_electronica = false WHERE id = $1', [a.id]);
    await trabalhar();
    expect(await estados(a)).toEqual(['valido']);
    await ctx.um('UPDATE escolas SET facturacao_electronica = true WHERE id = $1', [a.id]);
  });
});

describe('A base de dados recusa', () => {
  it('mudar um envio, apagar o que se enviou ou mudar uma resposta', async () => {
    await provarChave();
    await facturar(a);
    agt.naSeguinte('registarFactura', caiu);
    await enviador.assinar();
    await enviador.enviar();
    const [feito, aberto] = await envios(a);
    await expect(ctx.um(`UPDATE fiscal_envios SET corpo = '{}' WHERE id = $1`, [aberto.id])).rejects.toThrow(/não se altera: repete-se igual/);
    await expect(ctx.um(`UPDATE fiscal_envios SET ultima_falha = 'x' WHERE id = $1`, [feito.id])).rejects.toThrow(/terminado não se altera/);
    await expect(ctx.um(`UPDATE fiscal_envios SET estado = 'cancelado', terminado_em = now(), proxima_em = NULL WHERE id = $1`, [aberto.id])).rejects.toThrow(/não pode passar|não se pode|transi/i);
    await expect(ctx.um(`UPDATE fiscal_envio_documentos SET resultado = 'rejeitado' WHERE envio_id = $1`, [feito.id])).rejects.toThrow(/resposta da AGT a um documento não se altera/);
    for (const t of ['fiscal_envios', 'fiscal_envio_documentos']) {
      await expect(ctx.um(`DELETE FROM ${t}`), t).rejects.toThrow(/só aceita inserções/);
      await expect(ctx.um(`TRUNCATE ${t} CASCADE`), t).rejects.toThrow(/não se esvazia/);
    }
    // A mesma factura em dois envios por acabar, ou decidida duas vezes
    const [valida, porEnviar] = await documentos(a);
    const outro = (await ctx.um(`INSERT INTO fiscal_envios SELECT (jsonb_populate_record(e, $2::jsonb)).* FROM fiscal_envios e WHERE id = $1 RETURNING id`,
      [feito.id, JSON.stringify({ id: '00000000-0000-4000-8000-0000000000e1' })])).id;
    const por = (doc, resultado) => ctx.um(`INSERT INTO fiscal_envio_documentos (escola_id, envio_id, documento_id, resultado, erros, decidido_em) VALUES ($1, $2, $3, $4::text, '[]', CASE WHEN $4::text IS NULL THEN NULL ELSE now() END)`, [a.id, outro, doc.id, resultado]);
    await expect(por(porEnviar, null)).rejects.toThrow(/um_por_acabar/);
    await expect(por(valida, 'valido')).rejects.toThrow(/uma_decisao/);
  });

  it('ver ou gravar envios de outra escola', async () => {
    await provarChave();
    await naEscola(b, async (l) => {
      for (const t of ['fiscal_envios', 'fiscal_envio_documentos', 'fiscal_paragens']) expect((await l.query(`SELECT 1 FROM ${t}`)).rows, t).toEqual([]);
      await expect(l.query(`INSERT INTO fiscal_paragens (escola_id, nif, ambiente, motivo, codigo, descricao) VALUES ($1, 'x', 'simulado', 'tecnico', '-', '-')`, [a.id])).rejects.toThrow(/row-level security/);
    });
  });
});
