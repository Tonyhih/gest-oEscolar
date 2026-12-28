import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { LinhaFiscal, MOTIVO_MAXIMO, PrecoUnitario, ProgramaFiscal, TotaisFiscais } from '../../src/dominio/facturacao/index.js';
import { Assinador } from '../../src/infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { camposDoPrograma } from '../../src/infra/facturacao/camposAgt.js';
import { LigacaoAgtSimulada } from '../../src/infra/facturacao/agt/LigacaoAgtSimulada.js';
import { REGRAS, regrasCom } from '../../src/infra/facturacao/agt/simulador/regrasDaAgt.js';

// Facturação electrónica, entrega 9: a AGT simulada confere cada factura como a documentação da AGT manda (versão 2, lida a 27 dez
// 2026) e faz o que se lhe mandar. As chaves nascem em cada corrida; os NIF e os nomes são inventados.

const NIF = '5000000001';
const ISENTO = { taxa: 0, codigoIsencao: 'M21', mencao: 'Isento' };
const NORMAL = { taxa: 14, codigoIsencao: null, mencao: null };
const assinador = new Assinador();
const programa = new ProgramaFiscal({ nome: 'Ensaio', validacao: '0' });
let escola, outra, produtor, agt, chaves;

beforeAll(async () => { [escola, outra, produtor] = await Promise.all([ChavePrivada.gerar(), ChavePrivada.gerar(), ChavePrivada.gerar()]); });

const simulador = (opcoes = {}, { assinadoPor = produtor, assina = assinador } = {}) => new LigacaoAgtSimulada({
  programa: { softwareInfoDetail: camposDoPrograma(programa), jwsSoftwareSignature: assina.programa(programa, assinadoPor) },
  assinador: assina, chaveDoPrograma: produtor.publica, chavesDoNif: async (nif) => (nif === NIF ? chaves : []), ...opcoes });
beforeEach(() => { chaves = [{ publica: escola.publica, vale: true }]; agt = simulador(); });

const linha = (dados = {}) => new LinhaFiscal({ codigo: 'P', descricao: 'Propina', tipoOperacao: 'SE', precoBase: '1500', imposto: ISENTO, ...dados });
let conta = 0;
/** Uma factura como sai da base de dados, com as contas do domínio e assinada. */
function factura(linhas = [linha()], mudar = {}, { chave = escola, assina = assinador } = {}) {
  const t = TotaisFiscais.somar(linhas.map((l) => l.totais));
  const d = { numero: `FR FRX/${++conta}`, emissor_nif: NIF, tipo: 'FR', data: '2026-12-27', cliente_nif: null, cliente_nome: 'Cliente', imposto: t.imposto.kwanzas, liquido: t.liquido.kwanzas,
    total: t.total.kwanzas, assinado_em: '2026-12-27T10:00:00.000Z', linhas: linhas.map((l, i) => ({ ordem: i + 1, ...l.paraLinha() })), ...mudar };
  return { ...d, assinatura: assina.documento(d, chave) };
}
/** O pedido com estas facturas; mexer(pedido) estraga-o antes de seguir. */
function pedido(documentos, mexer = null, ligacao = agt) {
  const p = JSON.parse(ligacao.escrever({ submissao: randomUUID(), nif: NIF, documentos }));
  mexer?.(p);
  return JSON.stringify(p);
}
const perguntar = (referencia, ligacao = agt, chave = escola) => ligacao.consultar({ nif: NIF, referencia, chave });
/** Envia e pergunta: os códigos de erro de cada factura, ou «V» se ficou válida. */
async function decisoes(documentos, mexer, ligacao = agt) {
  const r = await ligacao.entregar(pedido(documentos, mexer, ligacao));
  expect(r, JSON.stringify(r)).toMatchObject({ tipo: 'aceite' });
  const e = await perguntar(r.referencia, ligacao);
  return e.documentos.map((d) => (d.resultado === 'valido' ? 'V' : d.erros.map((x) => x.codigo).join(' ')));
}

describe('As facturas do PJschool', () => {
  it('são válidas: propina isenta, uniforme com IVA, várias linhas, desconto, consumidor final e cliente com NIF', async () => {
    const uniforme = linha({ codigo: 'U', descricao: 'Uniforme', tipoOperacao: 'TB', imposto: NORMAL, precoBase: PrecoUnitario.semIva(new Dinheiro(114000), 1400) });
    expect(await decisoes([factura(), factura([linha(), uniforme, linha()]), factura([linha({ precoBase: '333.33', quantidade: 3, desconto: 12.5, tipoOperacao: 'TB', imposto: NORMAL })]),
      factura([linha()], { cliente_nif: '5000000009', cliente_nome: 'Encarregado' })])).toEqual(['V', 'V', 'V', 'V']);
  });

  it('uma linha com desconto e isenção segue com os campos que a AGT pede; um recibo ainda não se escreve', async () => {
    const f = factura([linha({ precoBase: '62.5', quantidade: 2, desconto: 20 })]);
    expect(JSON.parse(pedido([f])).documents[0].lines).toEqual([{ lineNumber: 1, operationType: 'SE', productCode: 'P', productDescription: 'Propina', quantity: 2, unitOfMeasure: 'UN',
      unitPriceBase: 62.5, unitPrice: 50, creditAmount: 100, settlementAmount: 25, taxes: [{ taxType: 'IVA', taxCountryRegion: 'AO', taxCode: 'ISE', taxPercentage: 0, taxContribution: 0, taxExemptionCode: 'M21' }] }]);
    expect(await decisoes([f])).toEqual(['V']);
    expect(() => pedido([{ ...f, tipo: 'RG' }])).toThrow(/Ainda não se envia/);
  });

  it('as contas do domínio e as do simulador, feitas à parte, dão o mesmo ao cêntimo em 3000 facturas ao acaso', async () => {
    let s = 11;
    const sorte = (a, b) => { s = (s * 48271) % 2147483647; return a + (s % (b - a + 1)); }; // sempre as mesmas
    const aoAcaso = () => {
      const taxa = [0, 14, 7, 5][sorte(0, 3)];
      return linha({ quantidade: sorte(1, 12), desconto: sorte(0, 1) ? sorte(1, 9000) / 100 : 0, tipoOperacao: 'TB', imposto: taxa ? { ...NORMAL, taxa } : ISENTO,
        precoBase: PrecoUnitario.semIva(new Dinheiro(sorte(100, 10 ** sorte(3, 9))), taxa * 100) });
    };
    for (let i = 0; i < 100; i++) {
      const resultado = await decisoes(Array.from({ length: 30 }, () => factura(Array.from({ length: sorte(1, 4) }, aoAcaso))));
      expect(new Set(resultado)).toEqual(new Set(['V']));
    }
  }, 60000);
});

describe('Notas de crédito e correcções', () => {
  const uniforme = (preco = 114000) => linha({ codigo: 'U', descricao: 'Uniforme', tipoOperacao: 'TB', imposto: NORMAL, precoBase: PrecoUnitario.semIva(new Dinheiro(preco), 1400) });
  const nota = (original, linhas, mudar = {}) => factura(linhas, { numero: `NC NCX/${++conta}`, tipo: 'NC', referencia_numero: original.numero, natureza: 'anulacao', motivo: 'Pagamento anulado', ...mudar });

  it('uma nota debita e diz a factura e o motivo; uma correcção diz o número rejeitado', async () => {
    const f = factura([linha(), uniforme()]);
    const nc = nota(f, [linha(), uniforme()]);
    const [doc] = JSON.parse(pedido([nc])).documents;
    expect(doc).toMatchObject({ documentType: 'NC', documentStatus: 'N' });
    expect(doc).not.toHaveProperty('rejectedDocumentNo');
    expect(doc.lines.map((l) => [l.debitAmount, l.creditAmount, l.referenceInfo])).toEqual(
      [1500, 1000].map((v) => [v, undefined, { reference: f.numero, reason: 'Anulação: Pagamento anulado' }]));
    const [abate] = JSON.parse(pedido([nota(f, [linha()], { natureza: 'rectificacao', motivo: 'x'.repeat(MOTIVO_MAXIMO) })])).documents;
    expect(abate.lines[0].referenceInfo.reason).toBe(`Rectificação: ${'x'.repeat(MOTIVO_MAXIMO)}`);
    expect(abate.lines[0].referenceInfo.reason).toHaveLength(60); // o que a AGT aceita
    expect(await decisoes([f])).toEqual(['V']);
    expect(await decisoes([nc])).toEqual(['V']);
    const [corrigida] = JSON.parse(pedido([factura([linha()], { corrige_numero: 'FR FRX/9' })])).documents;
    expect(corrigida).toMatchObject({ documentStatus: 'C', rejectedDocumentNo: 'FR FRX/9' });
    expect(JSON.parse(pedido([f])).documents[0].lines[0]).not.toHaveProperty('referenceInfo');
  });

  it('nunca aceita mais do que a factura tem, somando as notas; uma rejeitada não conta', async () => {
    const f = factura([uniforme(11400)]);
    expect(await decisoes([f])).toEqual(['V']);
    agt.ordens.rejeitar('E99');
    expect(await decisoes([nota(f, [uniforme(11400)])])).toEqual(['E99']);
    expect(await decisoes([nota(f, [uniforme(5700)]), nota(f, [uniforme(5700)]), nota(f, [uniforme(114)])])).toEqual(['V', 'V', 'E42']);
  });

  it('sobre uma factura rejeitada não há nota (E14), nem sobre uma que não conhece se ela se lembrar de tudo', async () => {
    const f = factura([linha()], {}, { chave: outra });
    expect(await decisoes([f])).toEqual(['E40']);
    expect(await decisoes([nota(f, [linha()])])).toEqual(['E14']);
    const estranha = nota({ numero: 'FR FRX/9999' }, [linha()]);
    expect(await decisoes([estranha])).toEqual(['V']); // a de ensaio esquece ao reiniciar
    expect(await decisoes([estranha], null, simulador({ lembraTudo: true }))).toEqual(['E14']);
  });

  it('só se corrige o que ela rejeitou', async () => {
    const [boa, ma] = [factura(), factura([linha()], {}, { chave: outra })];
    expect(await decisoes([boa, ma])).toEqual(['V', 'E40']);
    expect(await decisoes([factura([linha()], { corrige_numero: ma.numero }), factura([linha()], { corrige_numero: boa.numero })])).toEqual(['V', 'E99']);
    expect(await decisoes([factura([linha()], { corrige_numero: 'FR FRX/9999' })], null, simulador({ lembraTudo: true }))).toEqual(['E99']);
  });

  it('o débito corta-se ao cêntimo como o crédito; se a AGT o quiser para cima, muda-se a regra e vê-se logo', async () => {
    const f = factura([uniforme(100)]); // 0,877193 Kz sem IVA
    const nc = () => nota(f, [uniforme(100)]);
    expect(await decisoes([nc()])).toEqual(['V']);
    expect(await decisoes([nc()], null, simulador({ regras: { debitoPorExcesso: true } }))).toEqual(['E21']);
  });

  it.each([
    ['sem a factura', (p) => { delete p.documents[0].lines[0].referenceInfo.reference; }, 'E01'],
    ['com um motivo de mais de 60 caracteres', (p) => { p.documents[0].lines[0].referenceInfo.reason = 'x'.repeat(61); }, 'E02'],
  ])('uma referência %s: %s', async (_, mexer, codigo) => {
    expect(await agt.entregar(pedido([nota({ numero: 'FR FRX/1' }, [linha()])], mexer))).toMatchObject({ tipo: 'recusado', erros: [{ codigo }] });
  });
});

describe('A forma do pedido vê-se na hora', () => {
  const recusa = async (mexer, documentos = [factura()]) => {
    const r = await agt.entregar(pedido(documentos, mexer));
    return r.tipo === 'recusado' ? [...new Set(r.erros.map((e) => e.codigo))] : r;
  };
  it.each([
    ['falta um campo do pedido', (p) => { delete p.submissionTimeStamp; }, 'E01'],
    ['falta um campo da factura', (p) => { delete p.documents[0].companyName; }, 'E01'],
    ['falta um campo da linha', (p) => { delete p.documents[0].lines[0].unitPriceBase; }, 'E01'],
    ['falta dizer o que se corrige', (p) => { p.documents[0].documentStatus = 'C'; }, 'E01'],
    ['não há facturas', (p) => { delete p.documents; }, 'E01'],
    ['o identificador não é um UUID', (p) => { p.submissionUUID = 'u1'; }, 'E02'],
    ['zeros à esquerda no número', (p) => { p.documents[0].documentNo = 'FR FRX/007'; }, 'E02'],
    ['número com menos de 8 caracteres', (p) => { p.documents[0].documentNo = 'FR X/1'; }, 'E02'],
    ['um dia que não existe', (p) => { p.documents[0].documentDate = '2026-02-30'; }, 'E02'],
    ['um valor em texto', (p) => { p.documents[0].documentTotals.netTotal = '1500'; }, 'E02'],
    ['um valor negativo', (p) => { p.documents[0].lines[0].creditAmount = -1; }, 'E02'],
    ['código de isenção curto', (p) => { p.documents[0].lines[0].taxes[0].taxExemptionCode = 'M'; }, 'E02'],
    ['linhas que não são objectos', (p) => { p.documents[0].lines = [null]; }, 'E02'],
    ['tipo de documento desconhecido', (p) => { p.documents[0].documentType = 'XX'; }, 'E03'],
    ['tipo de operação desconhecido', (p) => { p.documents[0].lines[0].operationType = 'XX'; }, 'E03'],
    ['outra versão do esquema', (p) => { p.schemaVersion = '1.0'; }, 'E03'],
    ['o número de facturas não bate', (p) => { p.numberOfEntries = 2; }, 'E04'],
  ])('%s: %s', async (_, mexer, codigo) => { expect(await recusa(mexer)).toEqual([codigo]); });

  it('31 facturas são a mais, e o erro de uma factura traz o número dela', async () => {
    expect(await recusa(null, Array.from({ length: 31 }, () => factura()))).toEqual(['E03']);
    const documentos = [factura(), factura()];
    expect(await agt.entregar(pedido(documentos, (p) => { p.documents[1].companyName = ''; }))).toMatchObject({ erros: [{ codigo: 'E02', numero: documentos[1].numero }] });
  });
});

describe('As assinaturas', () => {
  it('uma factura assinada com outra chave, ou mudada depois de assinada, é rejeitada', async () => {
    expect(await decisoes([factura([linha()], {}, { chave: outra }), factura()])).toEqual(['E40', 'V']);
    expect(await decisoes([factura()], (p) => { p.documents[0].companyName = 'Outro'; })).toEqual(['E40']);
    expect(await decisoes([factura()], (p) => { p.documents[0].jwsDocumentSignature = 'a.b.c'; })).toEqual(['E40']);
  });

  it('a chave anterior deixa de valer; se a AGT a aceitar, muda-se a regra', async () => {
    chaves = [{ publica: outra.publica, vale: true }, { publica: escola.publica, vale: false }];
    const enviar = async (ligacao) => {
      const { referencia } = await ligacao.entregar(pedido([factura()], null, ligacao));
      expect(await perguntar(referencia, ligacao)).toMatchObject({ tipo: 'consulta_recusada', erros: [{ codigo: 'E40', motivo: 'chave' }] }); // a pergunta leva sempre a de agora
      return (await perguntar(referencia, ligacao, outra)).documentos[0].resultado;
    };
    expect(await enviar(agt)).toBe('rejeitado');
    expect(await enviar(simulador({ regras: { aceitaChaveAnterior: true } }))).toBe('valido');
  });

  it('o programa assinado com outra chave: o pedido é recusado inteiro, na hora ou só ao perguntar', async () => {
    const recusado = { tipo: 'recusado', erros: [{ codigo: 'E08', motivo: 'programa' }] };
    const na = simulador({}, { assinadoPor: outra });
    expect(await na.entregar(pedido([factura()], null, na))).toMatchObject(recusado);
    // Só ao perguntar: quem pergunta já tem de vir com a chave certa
    const depois = simulador({ regras: { recusaNaHora: false } });
    const d = factura();
    const { referencia } = await depois.entregar(pedido([d], (p) => { p.softwareInfo.jwsSoftwareSignature = assinador.programa(programa, outra); }, depois));
    expect(await perguntar(referencia, depois)).toMatchObject(recusado);
    expect(await decisoes([d], null, depois)).toEqual(['V']); // a AGT não ficou com ela
  });

  it('um contribuinte que a AGT não conhece, ou um pedido fora do prazo', async () => {
    chaves = [];
    expect(await agt.entregar(pedido([factura()]))).toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'E28', motivo: 'adesao' }] });
    chaves = [{ publica: escola.publica, vale: true }];
    const daquiADoisDias = simulador({ regras: { prazoDoPedidoHoras: 24 }, agora: () => Date.now() + 48 * 3600 * 1000 });
    expect(await daquiADoisDias.entregar(pedido([factura()], null, daquiADoisDias))).toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'E06', motivo: 'prazo' }] });
  });
});

describe('As contas e o conteúdo de cada factura', () => {
  const linhaDe = (p) => p.documents[0].lines[0];
  const comIva = () => [factura([linha({ tipoOperacao: 'TB', imposto: NORMAL, precoBase: '100.05' })])];
  it.each([
    ['montante da linha', (p) => { linhaDe(p).creditAmount += 0.01; p.documents[0].documentTotals.netTotal += 0.01; }, 'E21'],
    ['imposto da linha arredondado para baixo', (p) => { linhaDe(p).taxes[0].taxContribution = 14; }, 'E99'],
    ['taxa que não é a do código', (p) => { linhaDe(p).taxes[0].taxPercentage = 7; }, 'E18'],
    ['isento com IVA', (p) => { linhaDe(p).taxes[0].taxCode = 'ISE'; }, 'E20'],
    ['débito e crédito na mesma linha', (p) => { linhaDe(p).debitAmount = 1; }, 'E15'],
    ['uma factura a débito', (p) => { linhaDe(p).debitAmount = linhaDe(p).creditAmount; delete linhaDe(p).creditAmount; }, 'E17'],
    ['numeração das linhas', (p) => { linhaDe(p).lineNumber = 2; }, 'E12'],
    ['um recibo com linhas', (p) => { p.documents[0].documentType = 'RG'; }, 'E26'],
    ['uma nota de crédito sem a factura', (p) => { p.documents[0].documentType = 'NC'; }, 'E13'],
    ['uma nota de crédito escrita a crédito', (p) => { p.documents[0].documentType = 'NC'; }, 'E16'],
    ['um recibo sem dizer o que recebe', (p) => { p.documents[0].documentType = 'RG'; }, 'E27'],
    ['NIF do cliente mal escrito', (p) => { p.documents[0].customerTaxID = '123'; }, 'E10'],
    ['total do imposto', (p) => { p.documents[0].documentTotals.taxPayable += 1; }, 'E22'],
    ['total sem imposto', (p) => { p.documents[0].documentTotals.netTotal += 1; }, 'E23'],
    ['total com imposto', (p) => { p.documents[0].documentTotals.grossTotal += 1; }, 'E24'],
    ['um total com três casas', (p) => { p.documents[0].documentTotals.grossTotal += 0.001; }, 'E24'],
  ])('%s: %s', async (_, mexer, codigo) => { expect((await decisoes(comIva(), mexer))[0].split(' ')).toContain(codigo); });

  it('o imposto arredonda-se para cima e o montante corta-se: 100,05 a 14% são 14,01', async () => {
    const documentos = comIva();
    expect(JSON.parse(pedido(documentos)).documents[0].lines[0].taxes[0].taxContribution).toBe(14.01);
    expect(await decisoes(documentos)).toEqual(['V']);
  });
});

describe('O que a AGT deixou por dizer está em regras, e as nossas facturas passam com os valores de origem', () => {
  const com = (regras, documentos = [factura()], assina) => { const l = simulador({ regras }, { assina }); return decisoes(documentos, null, l); };
  it('cabeçalho JWT ou JOSE', async () => {
    const jose = new Assinador({ typ: 'JOSE' });
    const daJose = () => [factura([linha()], {}, { assina: jose })];
    expect(await com({}, daJose(), jose)).toEqual(['V']);
    expect(await com({ tiposDoCabecalho: ['JOSE'] }, daJose(), jose)).toEqual(['V']);
    const so = simulador({ regras: { tiposDoCabecalho: ['JOSE'] } });
    expect(await so.entregar(pedido([factura()], null, so))).toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'E08' }] });
  });

  it('se o limite de 256 caracteres valesse, ou a versão da assinatura fosse obrigatória, nenhuma passava', async () => {
    for (const [regras, codigo] of [[{ limiteDaAssinatura: 256 }, 'E02'], [{ exigeVersaoDaAssinatura: true }, 'E01']]) {
      const l = simulador({ regras });
      expect(await l.entregar(pedido([factura()], null, l))).toMatchObject({ tipo: 'recusado', erros: [{ codigo }] });
    }
  });

  it('os totais na assinatura, o código dela, e que preço conta quando há desconto', async () => {
    expect(await com({ totaisNaAssinatura: false })).toEqual(['E40']);
    expect(await com({ totaisNaAssinatura: false, codigoDaAssinatura: 'E99' })).toEqual(['E99']);
    const comDesconto = () => factura([linha({ desconto: 10 })]);
    expect(await com({}, [factura(), comDesconto()])).toEqual(['V', 'V']);
    expect(await com({ precoDaLinha: 'unitPriceBase' }, [factura(), comDesconto()])).toEqual(['V', 'E21']);
  });

  it('uma regra com o nome errado não passa despercebida', () => {
    expect(() => regrasCom({ limite: 1 })).toThrow(/limite/);
    expect(Object.isFrozen(REGRAS)).toBe(true);
  });
});

describe('A memória da AGT', () => {
  it('um pedido repetido traz a referência original', async () => {
    const corpo = pedido([factura()]);
    const r = await agt.entregar(corpo);
    expect(r.referencia.length).toBeLessThanOrEqual(15);
    expect(await agt.entregar(corpo)).toEqual(r);
  });

  it('uma factura aceite não entra duas vezes (E09), e o número de uma rejeitada fica gasto (E46)', async () => {
    const [boa, ma] = [factura(), factura([linha()], {}, { chave: outra })];
    const primeira = await agt.entregar(pedido([boa, ma]));
    const segunda = await agt.entregar(pedido([boa, { ...ma, assinatura: assinador.documento(ma, escola) }]));
    expect(await perguntar(segunda.referencia)).toMatchObject({ tipo: 'resultado', referenciaOriginal: primeira.referencia,
      documentos: [{ resultado: 'repetido' }, { resultado: 'rejeitado', erros: [{ codigo: 'E46' }] }] });
  });

  it('um pedido de outro contribuinte, um desconhecido e uma pergunta mal feita', async () => {
    const outroNif = '5000000002';
    agt = simulador({ chavesDoNif: async () => chaves });
    const { referencia } = await agt.entregar(pedido([factura()]));
    expect(await agt.consultar({ nif: outroNif, referencia, chave: escola })).toMatchObject({ tipo: 'consulta_recusada', erros: [{ codigo: 'E95' }] });
    expect(await perguntar('outra')).toEqual({ tipo: 'cancelado' });
    expect(await perguntar('um-pedido-comprido-de-mais')).toMatchObject({ tipo: 'consulta_recusada', erros: [{ codigo: 'E96' }] });
  });
});

describe('As ordens', () => {
  const enviar = async (documentos = [factura()]) => (await agt.entregar(pedido(documentos))).referencia;

  it('rejeitar e penalizar, a próxima ou a que se disser', async () => {
    const documentos = [factura(), factura(), factura(), factura()];
    agt.ordens.rejeitar('E11').penalizar('P01', { documento: documentos[2].numero });
    expect((await perguntar(await enviar(documentos))).documentos.map((d) => [d.resultado, d.erros[0]?.codigo])).toEqual([['rejeitado', 'E11'], ['valido', undefined], ['valido_com_aviso', 'P01'], ['valido', undefined]]);
  });

  it('recusar o pedido inteiro, a apontar para uma factura', async () => {
    const d = factura();
    agt.ordens.recusar('E28', { documento: d.numero });
    expect(await agt.entregar(pedido([d]))).toMatchObject({ tipo: 'recusado', erros: [{ codigo: 'E28', numero: d.numero }] });
    expect(await decisoes([d])).toEqual(['V']); // a ordem gastou-se
  });

  it.each(['em_curso', 'prematura', 'E96', 'E97'])('demorar (%s): só responde depois de se perguntar outra vez', async (como) => {
    agt.ordens.demorar(2, { como });
    const referencia = await enviar();
    expect([await perguntar(referencia), await perguntar(referencia), await perguntar(referencia)].map((r) => r.tipo)).toEqual(['espera', 'espera', 'resultado']);
  });

  it('cair antes, cair depois, calar-se e receber duas vezes: o mesmo pedido acaba com uma só referência', async () => {
    agt = simulador({ tempoMaximo: 50 });
    agt.ordens.cairAntes('registarFactura').cairDepois('registarFactura').calar('registarFactura').repetir('registarFactura');
    const corpo = pedido([factura()]);
    const respostas = [];
    for (let i = 0; i < 5; i++) respostas.push(await agt.entregar(corpo));
    expect(respostas.map((r) => r.tipo)).toEqual(['sem_resposta', 'sem_resposta', 'sem_resposta', 'aceite', 'aceite']);
    expect(respostas[4].referencia).toBe(respostas[3].referencia);
    expect(await perguntar(respostas[4].referencia)).toMatchObject({ documentos: [{ resultado: 'valido' }] });
  });

  it('pedir para esperar, e cancelar: o que se cancelou não ficou lá', async () => {
    const d = factura();
    agt.ordens.esperar('registarFactura').cancelar();
    expect((await agt.entregar(pedido([d]))).tipo).toBe('sem_resposta');
    expect(await perguntar(await enviar([d]))).toEqual({ tipo: 'cancelado' });
    expect(await decisoes([d])).toEqual(['V']);
  });

  it('uma ordem que não existe falha logo', () => {
    expect(() => agt.ordens.demorar(1, { como: 'devagar' })).toThrow(TypeError);
    expect(() => agt.ordens.cairAntes('outroServico')).toThrow(TypeError);
  });
});
