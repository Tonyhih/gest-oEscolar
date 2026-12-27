import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import { Assinador } from '../../src/infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { LigacaoAgt } from '../../src/infra/facturacao/agt/LigacaoAgt.js';

// O que se percebe de cada resposta da AGT. Os exemplos são da documentação dela, versão 2 (Portal do Parceiro, «Solicitar
// Registo de Documento» e «Obter Estado», lida a 27 dez 2026), com números e NIF inventados. A AGT simulada tem os seus testes
// (facturacao-simulador.test.js).

const NIF = '5000000001';
const programa = { softwareInfoDetail: { productId: 'x', productVersion: '1', softwareValidationNumber: '1' }, jwsSoftwareSignature: 'a.b.c' };

/** Uma ligação que responde sempre o mesmo e guarda o que lhe pediram. */
class LigacaoDeTeste extends LigacaoAgt {
  constructor(responder, opcoes = {}) { super({ programa, assinador: new Assinador(), ...opcoes }); this.responder = responder; this.pedidos = []; }
  async pedir(servico, corpo, { sinal }) { this.pedidos.push([servico, JSON.parse(corpo)]); return this.responder(sinal); }
}
const json = (estado, dados) => ({ estado, corpo: JSON.stringify(dados) });
let chave;
beforeAll(async () => { chave = await ChavePrivada.gerar(); });
const entregar = (responder, opcoes) => new LigacaoDeTeste(responder, opcoes).entregar('{}');
const consultar = (responder) => new LigacaoDeTeste(responder).consultar({ nif: NIF, referencia: '202600000001', chave });

describe('Entregar', () => {
  it('aceite, ou repetido: nos dois casos vem a referência', async () => {
    expect(await entregar(() => json(200, { requestID: '202600000001', errorList: [] }))).toEqual({ tipo: 'aceite', referencia: '202600000001' });
    expect(await entregar(() => json(400, { requestID: '202600000001', errorList: [{ idError: 'E01', descriptionError: 'Pedido repetido' }] }))).toEqual({ tipo: 'aceite', referencia: '202600000001' });
  });

  it.each([['E40', 'chave'], ['E05', 'adesao'], ['E28', 'adesao'], ['E07', 'programa'], ['E08', 'programa'], ['E39', 'programa'], ['E33', 'serie'], ['E38', 'serie'], ['E06', 'prazo'], ['E12', null], ['E96', null], ['novo', null]])(
    'recusado com %s: %s', async (codigo, motivo) => {
      expect(await entregar(() => json(400, { errorList: [{ idError: codigo, descriptionError: ' Texto da AGT. ', documentNo: 'FR X/1' }] })))
        .toEqual({ tipo: 'recusado', erros: [{ codigo, descricao: 'Texto da AGT.', motivo, numero: 'FR X/1' }] });
    });

  it('recusado sem dizer porquê', async () => {
    expect(await entregar(() => json(400, {}))).toEqual({ tipo: 'recusado', erros: [{ codigo: 'HTTP 400', descricao: 'A AGT não disse porquê.', motivo: null, numero: null }] });
  });

  it.each([
    ['a rede caiu', () => { throw new Error('ECONNRESET'); }],
    ['não respondeu a tempo', () => new Promise(() => {})],
    ['5xx', () => json(502, { requestID: 'x' })],
    ['pedidos a mais', () => json(429, {})],
    ['pedidos a mais, com 400', () => json(400, { errorList: [{ idError: 'E98' }] })],
    ['um proxy com uma página', () => ({ estado: 200, corpo: '<html>' })],
    ['200 sem referência nem erros', () => json(200, { errorList: [] })],
    ['null', () => json(200, null)],
    ['sem autorização', () => json(401, {})],
  ])('na dúvida, é como não ter respondido: %s', async (_, responder) => {
    expect(await entregar(responder, { tempoMaximo: 30 })).toEqual({ tipo: 'sem_resposta', falha: expect.stringMatching(/\w/) });
  });

  it('desiste do pedido quando o tempo acaba', async () => {
    let sinal;
    await entregar((s) => { sinal = s; return new Promise(() => {}); }, { tempoMaximo: 20 });
    expect(sinal.aborted).toBe(true);
  });
});

describe('Perguntar o resultado', () => {
  const resultado = (r) => json(200, { statusResult: { requestID: '202600000001', taxRegistrationNumber: NIF, requestErrorList: [], ...r } });
  const doc = (documentNo, documentStatus, ...errorList) => ({ documentNo, documentStatus, errorList });

  it('válido, válido com penalização e inválido', async () => {
    expect(await consultar(() => resultado({ resultCode: '1', documentStatusList: [doc('1', 'V'), doc('2', 'P', { errorCode: 'P1', errorDescription: 'Tarde' }), doc('3', 'I', { errorCode: 'E15', errorDescription: 'Mal' }), doc('4', 'I')] })))
      .toEqual({ tipo: 'resultado', referenciaOriginal: null, documentos: [{ numero: '1', resultado: 'valido', erros: [] },
        { numero: '2', resultado: 'valido_com_aviso', erros: [expect.objectContaining({ codigo: 'P1' })] }, { numero: '3', resultado: 'rejeitado', erros: [expect.objectContaining({ codigo: 'E15' })] },
        { numero: '4', resultado: 'rejeitado', erros: [expect.objectContaining({ codigo: '?' })] }] });
  });

  it('já registado, com a referência do pedido em que entrou', async () => {
    expect(await consultar(() => resultado({ resultCode: 2, successRequestID: '202500000009', documentStatusList: [doc('1', 'I', { errorCode: 'E09' })] })))
      .toMatchObject({ tipo: 'resultado', referenciaOriginal: '202500000009', documentos: [{ numero: '1', resultado: 'repetido' }] });
  });

  it.each([
    ['7', () => resultado({ resultCode: '7' }), 'espera'],
    ['8, em número', () => resultado({ resultCode: 8, documentStatusList: [] }), 'espera'],
    ['422 E96', () => json(422, { errorEntry: { errorCode: 'E96' } }), 'espera'],
    ['422 E97', () => json(422, { errorEntry: { errorCode: 'E97' } }), 'espera'],
    ['9', () => resultado({ resultCode: '9' }), 'cancelado'],
    ['2 sem documentos e com erros do pedido', () => resultado({ resultCode: '2', documentStatusList: [], requestErrorList: [{ errorCode: 'E08' }] }), 'recusado'],
    ['400 E96, que é a pergunta mal feita', () => json(400, { errorList: [{ idError: 'E96' }] }), 'consulta_recusada'],
    ['422 E95', () => json(422, { errorEntry: { errorCode: 'E95' } }), 'consulta_recusada'],
    ['um resultado novo', () => resultado({ resultCode: '3', documentStatusList: [doc('1', 'V')] }), 'sem_resposta'],
    ['um estado de documento novo', () => resultado({ resultCode: '0', documentStatusList: [doc('1', 'X')] }), 'sem_resposta'],
    ['a resposta de outro pedido', () => resultado({ requestID: '7', resultCode: '0', documentStatusList: [doc('1', 'V')] }), 'sem_resposta'],
    ['503', () => json(503, {}), 'sem_resposta'],
  ])('%s: %s', async (_, responder, tipo) => {
    expect((await consultar(responder)).tipo).toBe(tipo);
  });
});

describe('Nada sai para a internet', () => {
  it('a ligação é abstracta, só existe a simulada, e o código não abre ligações nem conhece outro endereço da AGT além do que o código QR imprime', () => {
    expect(() => new LigacaoAgt({ programa, assinador: new Assinador() })).toThrow(/abstracta/);
    const src = new URL('../../src/', import.meta.url).pathname;
    const js = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.js'));
    const com = (re, ficheiros = js) => ficheiros.filter((f) => re.test(readFileSync(src + f, 'utf8')));
    expect(com(/extends LigacaoAgt\b/)).toEqual(['infra/facturacao/agt/LigacaoAgtSimulada.js']);
    // Só o texto que o código QR leva para o papel (entrega 10): esse ficheiro nem importa nem abre nada
    const doQr = 'infra/facturacao/consultaAgt.js';
    expect(com(/minfin\.gov\.ao/)).toEqual([doQr]);
    expect(com(/^import|import\(|fetch\(/m, [doQr])).toEqual([]);
    expect(com(/fetch\(|node:https?|node:net|https?:\/\//, js.filter((f) => /facturacao|nviador/.test(f) && f !== doQr))).toEqual([]);
  });
});
