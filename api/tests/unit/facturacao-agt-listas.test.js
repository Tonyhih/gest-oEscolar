import { describe, it, expect, beforeAll } from 'vitest';
import { Assinador } from '../../src/infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { camposDoPrograma } from '../../src/infra/facturacao/camposAgt.js';
import { lerJws } from '../../src/infra/facturacao/jws.js';
import { LigacaoAgt } from '../../src/infra/facturacao/agt/LigacaoAgt.js';
import { LigacaoAgtSimulada } from '../../src/infra/facturacao/agt/LigacaoAgtSimulada.js';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';

// Pedir séries e listas à AGT: o que se percebe de cada resposta e o que a simulada confere. Os exemplos são da documentação dela,
// versão 2 («Solicitar Série», «Listar Séries» e «Listar Facturas», lidas a 28 dez 2026), com NIF inventados.

const NIF = '5000000001';
const programa = new ProgramaFiscal({ nome: 'PJschool Facturação', validacao: 'ENSAIO/0' });
const assinador = new Assinador();
let chave, chaveDoPrograma, info;
beforeAll(async () => {
  [chave, chaveDoPrograma] = await Promise.all([ChavePrivada.gerar(), ChavePrivada.gerar()]);
  info = { softwareInfoDetail: camposDoPrograma(programa), jwsSoftwareSignature: assinador.programa(programa, chaveDoPrograma) };
});
class LigacaoDeTeste extends LigacaoAgt {
  constructor(...respostas) { super({ programa: info, assinador }); this.respostas = respostas; this.pedidos = []; }
  async pedir(servico, corpo) { this.pedidos.push([servico, JSON.parse(corpo)]); return this.respostas.length > 1 ? this.respostas.shift() : this.respostas[0]; }
}
const json = (estado, dados) => ({ estado, corpo: JSON.stringify(dados) });
const SUBMISSAO = '8f14e45f-ceea-467f-a8d2-3b1c0f0d6b11';
const pedido = (d = {}) => ({ submissao: SUBMISSAO, nif: NIF, ano: 2027, tipo: 'FR', estabelecimento: '1', contingencia: false, chave, ...d });

describe('Pedir uma série', () => {
  const serie = (d = {}) => json(200, { resultCode: 1, errorList: [''], seriesFEResult: { seriesCode: 'FR6327S2042N', authorizedQuantity: '999999999999', firstDocumentNo: '1', lastDocumentNo: '999999999999', ...d } });

  it('pede com os nomes da AGT e assina o que pede', async () => {
    const l = new LigacaoDeTeste(serie());
    await l.pedirSerie(pedido({ contingencia: true }));
    const [servico, p] = l.pedidos[0];
    expect(servico).toBe('solicitarSerie');
    const campos = { taxRegistrationNumber: NIF, seriesYear: '2027', documentType: 'FR', establishmentNumber: '1', seriesContingencyIndicator: 'C' };
    expect(p).toMatchObject({ schemaVersion: '2.0', submissionUUID: SUBMISSAO, softwareInfo: info, ...campos });
    expect(lerJws(p.jwsSignature, chave.publica)).toEqual(campos);
  });

  it('percebe a resposta, e corta o último número ao que cabe na base', async () => {
    const r = await new LigacaoDeTeste(serie()).pedirSerie(pedido());
    expect(r).toMatchObject({ tipo: 'concedida', codigo: 'FR6327S2042N', primeiro: 1, ultimo: 2147483647 });
    expect(r.resposta.seriesFEResult.lastDocumentNo).toBe('999999999999');
    expect(await new LigacaoDeTeste(serie({ firstDocumentNo: '11', lastDocumentNo: '20' })).pedirSerie(pedido())).toMatchObject({ primeiro: 11, ultimo: 20 });
  });

  it('uma recusa traz os códigos; o que não se percebe é como não ter respondido', async () => {
    expect(await new LigacaoDeTeste(json(400, { errorList: [{ idError: 'E48', descriptionError: 'Estabelecimento desconhecido' }] })).pedirSerie(pedido()))
      .toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'E48', descricao: 'Estabelecimento desconhecido' }] });
    expect(await new LigacaoDeTeste(json(400, {})).pedirSerie(pedido())).toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'HTTP 400' }] });
    for (const mau of [serie({ seriesCode: '' }), serie({ seriesCode: 'FR/1' }), serie({ lastDocumentNo: 'muitos' }), serie({ firstDocumentNo: '5', lastDocumentNo: '4' }), json(200, {}), json(503, {}), json(429, {}),
      json(400, { errorList: [{ idError: 'E98' }] })]) {
      expect(await new LigacaoDeTeste(mau).pedirSerie(pedido())).toEqual({ tipo: 'sem_resposta', falha: expect.stringMatching(/\w/) });
    }
  });
});

describe('Listar as séries', () => {
  it('dá o último número de cada uma, venha sozinho ou no número do documento, e aceita a gralha do exemplo', async () => {
    const info1 = { seriesCode: 'FR1', documentType: 'FR', seriesYear: '2027', seriesStatus: 'U', lastDocumentCreated: '42', seriesContingencyIndicator: 'N' };
    const lista = [info1, { ...info1, seriesCode: 'FR2', lastDocumentCreated: 'FR FR2/7', seriesContingencyIndicator: 'C', seriesStatus: 'F' }, { ...info1, seriesCode: 'FR3', lastDocumentCreated: undefined }];
    for (const campo of ['seriesInfo', 'seriresInfo']) {
      expect(await new LigacaoDeTeste(json(200, { resultCode: '1', [campo]: lista })).listarSeries({ nif: NIF, estabelecimento: '1', chave })).toEqual({ tipo: 'series', series: [
        { codigo: 'FR1', tipo: 'FR', ano: 2027, fechada: false, contingencia: false, ultimo: 42 }, { codigo: 'FR2', tipo: 'FR', ano: 2027, fechada: true, contingencia: true, ultimo: 7 },
        { codigo: 'FR3', tipo: 'FR', ano: 2027, fechada: false, contingencia: false, ultimo: null }] });
    }
    expect(await new LigacaoDeTeste(json(200, {})).listarSeries({ nif: NIF, estabelecimento: '1', chave })).toMatchObject({ tipo: 'sem_resposta' });
    expect(await new LigacaoDeTeste(json(422, { errorEntry: { errorCode: 'E94', errorDescription: 'x' } })).listarSeries({ nif: NIF, estabelecimento: '1', chave })).toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'E94' }] });
  });
});

describe('Listar as facturas', () => {
  const item = (n, d = {}) => ({ documentInfo: { documentNo: `FR X/${n}`, documentDate: '2027-03-01', documentType: 'FR', documentTotals: { grossTotal: 1500.5 } }, customerAcceptance: 'N', ...d });
  const pagina = (total, ...itens) => json(200, { documentListResult: { documentResultCount: total, documentResultList: itens } });
  const listar = (l) => l.facturasEntre({ nif: NIF, de: '2027-03-01', ate: '2027-03-02', chave });

  it('junta as páginas e diz o que o comprador respondeu', async () => {
    const l = new LigacaoDeTeste(pagina(3, item(1), item(2, { customerAcceptance: 'R' })), pagina(3, item(3, { customerAcceptance: 'V' })));
    expect(await listar(l)).toEqual({ tipo: 'facturas', facturas: [
      { numero: 'FR X/1', tipo: 'FR', data: '2027-03-01', total: '1500.50', comprador: 'nada' }, { numero: 'FR X/2', tipo: 'FR', data: '2027-03-01', total: '1500.50', comprador: 'recusou' },
      { numero: 'FR X/3', tipo: 'FR', data: '2027-03-01', total: '1500.50', comprador: 'aceitou' }] });
    expect(l.pedidos.map(([s, p]) => [s, p.page, p.tipoListagem])).toEqual([['listarFacturas', 0, 'EMITIDAS'], ['listarFacturas', 1, 'EMITIDAS']]);
    expect(lerJws(l.pedidos[1][1].jwsSignature, chave.publica)).toEqual({ taxRegistrationNumber: NIF, queryStartDate: '2027-03-01', queryEndDate: '2027-03-02', requestedPage: 1 });
    expect(await listar(new LigacaoDeTeste(pagina(0)))).toEqual({ tipo: 'facturas', facturas: [] });
  });

  it('meia lista não serve: se a AGT não a der toda, é como não ter respondido', async () => {
    expect(await listar(new LigacaoDeTeste(pagina(5, item(1)), pagina(5)))).toMatchObject({ tipo: 'sem_resposta', falha: expect.stringMatching(/até ao fim/) });
    expect(await listar(new LigacaoDeTeste(pagina(5, item(1))))).toMatchObject({ tipo: 'sem_resposta' }); // repete sempre a mesma página
    expect(await listar(new LigacaoDeTeste(pagina(2, item(1)), json(502, {})))).toMatchObject({ tipo: 'sem_resposta' });
    expect(await listar(new LigacaoDeTeste(pagina(1, { documentInfo: { documentNo: 'FR X/1' } })))).toMatchObject({ tipo: 'sem_resposta' });
    expect(await listar(new LigacaoDeTeste(json(200, { documentListResult: {} })))).toMatchObject({ tipo: 'sem_resposta' });
  });
});

describe('A AGT simulada', () => {
  const simulada = (d = {}) => new LigacaoAgtSimulada({ programa: info, assinador, chaveDoPrograma: chaveDoPrograma.publica, chavesDoNif: async () => [{ publica: chave.publica, vale: true }],
    agora: () => Date.parse('2027-12-10T10:00:00Z'), ...d });

  it('dá séries com códigos diferentes, com o ano e o tipo, e lista-as', async () => {
    const agt = simulada();
    const [n, c] = [await agt.pedirSerie(pedido()), await agt.pedirSerie(pedido({ contingencia: true }))];
    expect([n.codigo, c.codigo]).toEqual([expect.stringMatching(/^FR27S\w+N$/), expect.stringMatching(/^FR27S\w+C$/)]);
    expect((await agt.listarSeries({ nif: NIF, estabelecimento: '1', chave })).series).toMatchObject([{ codigo: n.codigo, contingencia: false, ultimo: null }, { codigo: c.codigo, contingencia: true }]);
    expect((await agt.listarSeries({ nif: NIF, estabelecimento: '2', chave })).series).toEqual([]);
  });

  it('do ano seguinte, só a partir de 16 de Dezembro; do passado, nunca', async () => {
    const pedir = async (instante, ano) => (await simulada({ agora: () => Date.parse(instante) }).pedirSerie(pedido({ ano }))).tipo;
    expect(await pedir('2027-12-15T22:59:00Z', 2028)).toBe('recusado');
    expect(await pedir('2027-12-15T23:00:00Z', 2028)).toBe('concedida'); // já dia 16 em Luanda
    expect(await pedir('2027-12-20T10:00:00Z', 2029)).toBe('recusado');
    expect(await pedir('2028-01-02T10:00:00Z', 2027)).toBe('recusado');
  });

  it('recusa o que não vem assinado com a chave da escola, o que não traz os campos e quem não aderiu', async () => {
    const codigos = async (agt, fn) => { const r = await fn(agt); return r.erros.map((e) => e.codigo); };
    const pedidos = [(a, c = chave) => a.pedirSerie(pedido({ chave: c })), (a, c = chave) => a.listarSeries({ nif: NIF, estabelecimento: '1', chave: c }),
      (a, c = chave) => a.facturasEntre({ nif: NIF, de: '2027-01-01', ate: '2027-01-01', chave: c })];
    const outra = await ChavePrivada.gerar();
    for (const pedir of pedidos) {
      expect(await codigos(simulada(), (a) => pedir(a, outra))).toEqual(['E40']);
      expect(await codigos(simulada({ chavesDoNif: async () => [] }), pedir)).toEqual(['E06']);
      expect(await codigos(simulada({ chaveDoPrograma: outra.publica }), pedir)).toEqual(['E08']);
    }
    expect(await codigos(simulada(), (a) => a.pedirSerie(pedido({ estabelecimento: '' })))).toEqual(['E02']);
    expect(await codigos(simulada(), (a) => a.pedirSerie(pedido({ tipo: 'XX' })))).toEqual(['E03']);
    // Se a AGT afinal não assinar o indicador de contingência, vê-se aqui
    expect(await codigos(simulada({ regras: { indicadorNaAssinatura: false } }), pedidos[0])).toEqual(['E40']);
  });

  it('em baixo, não responde a nada até voltar', async () => {
    const agt = simulada();
    const voltar = agt.ordens.cairTudo();
    expect((await agt.pedirSerie(pedido())).tipo).toBe('sem_resposta');
    expect((await agt.entregar('{}')).tipo).toBe('sem_resposta');
    voltar();
    expect((await agt.pedirSerie(pedido())).tipo).toBe('concedida');
  });
});
