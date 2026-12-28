import { describe, it, expect } from 'vitest';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { Adiantamento, ClienteFiscal, DadosFiscais, DocumentoFiscal, ImpressaoFiscal, LinhaFiscal, PrazoDeFacturacao, RegrasFiscais, Serie } from '../../src/dominio/facturacao/index.js';
import { pedidoDeRegisto } from '../../src/infra/facturacao/agt/mensagensAgt.js';
import { dadosFiscais as esquemaDados, recusa as esquemaRecusa } from '../../src/validacao/facturacao.js';

// Facturação electrónica, regras das escolas (migração 071), sem base de dados: o que cada escola pode mudar, o prazo, os meses
// adiantados e as várias notas de crédito de uma factura. Os casos inteiros estão em tests/integracao/facturacao-regras.test.js.

const erro = (f) => { try { f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const kz = (v) => Dinheiro.kwanzas(v);
const HOJE = '2027-02-05';
const escola = new DadosFiscais({ nif: '5000000000', nomeFiscal: 'Colégio Exemplo, Lda', moradaFiscal: 'Rua A, Luanda', regimeIva: 'geral' });
const cliente = new ClienteFiscal({ nome: 'Maria Exemplo' });
const serie = (tipo, d = {}) => new Serie({ tipo, ano: 2027, estabelecimentoId: 'est1', codigo: `${tipo}X`, ultimo: 1000, ...d });
const mes = (cobrancaId, valor = 1000, taxada = true) => LinhaFiscal.daRubrica({ id: 'r1', nome: 'Transporte', tipo_operacao: 'STP', tratamento_iva: taxada ? 'taxa_normal' : 'isento_transporte' },
  { regimeIva: 'geral', preco: kz(valor), descricao: `Transporte ${cobrancaId}`, cobrancaId, dataServico: '2027-01-08' });
const valido = (d) => { d.assinar(); d.enviar(); d.validar(); return d; };
const factura = (linhas, tipo = 'FA', d = {}) => DocumentoFiscal.emitirFactura({ tipo, serie: serie(tipo), data: '2027-01-08', escola, cliente, linhas, ...d });
let notas = 0;
const nota = (original, d = {}) => DocumentoFiscal.emitirNotaCredito({ serie: serie('NC', { proximo: ++notas }), data: HOJE, escola, original, motivo: 'Teste', ...d });

describe('RegrasFiscais', () => {
  it('por omissão são as que a lei parece pedir, e o que já lá estava fica quando só se muda uma', () => {
    const p = RegrasFiscais.PADRAO;
    expect([p.multaIva, p.facturaDeAdiantamento, p.cabindaTaxaBens, p.cabindaReduzNosServicos, p.dataDoPapel, p.recusadaPodeManter, p.restauracaoReduzida])
      .toEqual(['segue_servico', true, 1, false, false, true, false]);
    const r = p.com({ cabindaTaxaBens: 2, papelData: 'papel', restauracaoCondicoes: ['declaracoes', 'imoveis'] }).com({ multaIva: 'taxa_normal', papelData: undefined });
    expect([r.multaIva, r.cabindaTaxaBens, r.dataDoPapel, r.restauracaoCondicoes]).toEqual(['taxa_normal', 2, true, ['imoveis', 'declaracoes']]);
    expect(RegrasFiscais.daLinha(r.paraLinha()).paraLinha()).toEqual(r.paraLinha());
    expect(Object.keys(p.paraLinha())).toHaveLength(7);
  });

  it('não aceita uma resposta que não exista', () => {
    for (const d of [{ multaIva: 'x' }, { cabindaTaxaBens: 5 }, { restauracaoCondicoes: ['x'] }]) expect(erro(() => new RegrasFiscais(d))).toBeInstanceOf(TypeError);
    const pedido = { nif: '5000000001', nomeFiscal: 'Colégio', moradaFiscal: 'Rua A, 1', regimeIva: 'geral' };
    expect(esquemaDados.safeParse(pedido).data).not.toHaveProperty('regras'); // um telemóvel com a versão antiga não apaga nada
    expect(esquemaDados.safeParse({ ...pedido, regras: { cabindaTaxaBens: 2 } }).data.regras).toEqual({ cabindaTaxaBens: 2 });
    expect(esquemaDados.safeParse({ ...pedido, regras: { cabindaTaxaBens: 3 } }).success).toBe(false);
    expect(esquemaRecusa.safeParse({ motivo: 'Valor errado', decisao: 'talvez' }).success).toBe(false);
  });
});

describe('PrazoDeFacturacao', () => {
  it.each([
    ['2027-02-01', '2027-02-08'], // segunda → segunda
    ['2027-02-05', '2027-02-12'], // sexta
    ['2027-02-06', '2027-02-12'], // sábado: o primeiro dia útil é a segunda
    ['2027-02-07', '2027-02-12'],
    ['2026-12-28', '2027-01-04'], // passa o ano; o feriado de 1 de Janeiro não se conta
  ])('de um pagamento de %s, o 5.º dia útil é %s', (dia, limite) => {
    const p = new PrazoDeFacturacao(dia);
    expect(p.limite).toBe(limite);
    expect([p.chegou(limite), p.passou(limite)]).toEqual([true, false]);
    expect([p.chegou(dia), p.passou('2027-12-31')]).toEqual([false, true]);
  });
  it('recusa uma data que não é', () => { expect(erro(() => new PrazoDeFacturacao('ontem'))).toBeInstanceOf(TypeError); });
});

describe('Os meses de uma factura de adiantamento', () => {
  const meses = new Map([['fev', '2027-02-01'], ['mar', '2027-03-01'], ['mar2', '2027-03-01'], ['abr', '2027-04-01']]);
  const fa = () => valido(factura([mes('fev', 100), mes('mar', 100), mes('mar2', 33.33, false), mes('abr', 100)]));
  const adiantamento = (f, anteriores = [], facturados = []) => new Adiantamento({ factura: f, notas: anteriores, meses, facturados });
  /** Factura um mês: a factura-recibo e a nota que o abate. */
  const facturar = (f, anteriores, qual) => {
    const { linhas, partes, motivo } = adiantamento(f, anteriores).doMes(qual);
    return [factura(linhas, 'FR', { adiantamento: f, mes: qual, data: '2027-04-02' }), nota(f, { partes, motivo, anteriores, mes: qual, data: '2027-04-02' })];
  };

  it('só os que já começaram, por ordem, e nenhum que já tenha tido factura', () => {
    const f = fa();
    expect(adiantamento(f).porFacturar('2027-01-31')).toEqual([]);
    expect(adiantamento(f).porFacturar('2027-03-01')).toEqual(['2027-02-01', '2027-03-01']);
    expect(adiantamento(f, [], ['2027-02-01']).porFacturar('2027-03-31')).toEqual(['2027-03-01']);
    expect(erro(() => new Adiantamento({ factura: f, notas: [], meses: new Map() }))).toBeInstanceOf(TypeError);
  });

  it('cada mês sai pelo mesmo valor e com o mesmo IVA com que se abate, e no fim não sobra nada', () => {
    const f = fa();
    const passadas = [];
    for (const qual of ['2027-02-01', '2027-03-01', '2027-04-01']) {
      const [doMes, abate] = facturar(f, [...passadas], qual);
      expect(JSON.stringify(doMes.totais)).toBe(JSON.stringify(abate.totais));
      expect([doMes.adiantamento, doMes.mes, doMes.linhas[0].dataServico]).toEqual([f.numero, qual, qual]);
      expect([abate.referencia, abate.natureza, abate.mes]).toEqual([f.numero, 'rectificacao', qual]);
      passadas.push(valido(abate));
    }
    expect(passadas[0].motivo).toBe('Regularização do adiantamento: Fevereiro de 2027');
    expect(passadas[1].linhas).toHaveLength(2); // Março tinha duas cobranças
    expect(f.resto(passadas)).toEqual([]);
    expect(adiantamento(f, passadas).porFacturar('2027-12-31')).toEqual([]);
    expect(erro(() => nota(f, { anteriores: passadas }))).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/já foi toda devolvida/) });
  });

  it('o que se devolveu antes de o mês começar já não se factura', () => {
    const f = fa();
    const devolvida = valido(nota(f, { partes: [{ ordem: 1, preco: kz(33.33) }, { ordem: 4 }] }));
    const [doMes, abate] = facturar(f, [devolvida], '2027-02-01');
    expect([doMes.totais.total.kwanzas, abate.totais.total.kwanzas]).toEqual([66.67, 66.67]);
    expect(adiantamento(f, [devolvida]).porFacturar('2027-12-31')).toEqual(['2027-02-01', '2027-03-01']); // Abril foi todo devolvido
  });

  it('só uma factura-recibo factura um mês, e só sobre uma factura de adiantamento', () => {
    const f = fa();
    const fr = valido(factura([mes('fev')], 'FR'));
    expect(erro(() => factura([mes('fev')], 'FR', { adiantamento: fr, mes: '2027-02-01' }))).toBeInstanceOf(TypeError);
    expect(erro(() => factura([mes('fev')], 'FR', { adiantamento: f }))).toBeInstanceOf(TypeError);
    expect(erro(() => factura([mes('fev')], 'FR', { mes: '2027-02-01' }))).toBeInstanceOf(TypeError);
    expect(erro(() => factura([mes('fev')], 'FR', { adiantamento: f, mes: '2027-02-05' }))).toBeInstanceOf(TypeError);
    expect(erro(() => nota(f, { mes: '2027-02-01' }))).toBeInstanceOf(TypeError); // uma anulação não é de um mês
  });
});

describe('Várias notas de crédito da mesma factura', () => {
  it('depois de se devolver uma parte, anula-se pelo que falta, ao cêntimo', () => {
    // Todos os restos possíveis de um preço que não divide bem por 1,14
    for (let c = 1; c < 100; c += 7) {
      const f = valido(factura([mes('a', 100), mes('b', 45.55), mes('c', 10, false)], 'FR'));
      const primeira = valido(nota(f, { partes: [{ ordem: 1, preco: new Dinheiro(c) }, { ordem: 3 }] }));
      const resto = nota(f, { anteriores: [primeira] });
      expect(resto.natureza).toBe('anulacao');
      expect(primeira.totais.total.mais(resto.totais.total).igual(f.totais.total)).toBe(true);
      expect(primeira.totais.liquido.centimos + resto.totais.liquido.centimos).toBeLessThanOrEqual(f.totais.liquido.centimos);
      expect(resto.linhas.map((l) => l.ordemOriginal)).toEqual([1, 2]);
      expect(resto.linhas[1].precoBase.toString()).toBe(f.linhas[1].precoBase.toString()); // a linha intacta sai tal como estava
      expect(f.anular(valido(resto)).valor).toBe('anulado');
    }
  });
});

describe('O que a AGT recebe', () => {
  const enviado = (tipo, linhas) => JSON.parse(pedidoDeRegisto({}, { submissao: 's', nif: '5000000000', instante: 'i', documentos: [{ numero: `${tipo} X/1`, tipo, liquido: '1', imposto: '0', total: '1',
    linhas: linhas.map((l, i) => ({ ordem: String(i + 1), quantidade: '1', preco_base: '1', preco_unitario: '1', desconto: '0', liquido: '1', imposto: '0', codigo_isencao: null, ...l })) }] })).documents[0].lines;

  it('as taxas de Cabinda levam a região delas, e uma multa fora do IVA leva outro tipo de imposto', () => {
    const imposto = (d) => { const [{ taxes: [t] }] = enviado('FR', [d]); return [t.taxType, t.taxCountryRegion, t.taxCode, t.taxExemptionCode]; };
    expect(imposto({ taxa: '1' })).toEqual(['IVA', 'AO-CAB', 'RED', undefined]);
    expect(imposto({ taxa: '2' })).toEqual(['IVA', 'AO-CAB', 'NOR', undefined]);
    expect(imposto({ taxa: '14' })).toEqual(['IVA', 'AO', 'NOR', undefined]);
    expect(imposto({ taxa: '7' })).toEqual(['IVA', 'AO', 'INT', undefined]);
    expect(imposto({ taxa: '0', codigo_isencao: 'M21' })).toEqual(['IVA', 'AO', 'ISE', 'M21']);
    expect(imposto({ taxa: '0', codigo_isencao: 'M02' })).toEqual(['NS', 'AO', 'NS', 'M02']);
  });

  it('uma factura de adiantamento credita, como as outras', () => { expect(enviado('FA', [{ taxa: '14' }])[0]).toMatchObject({ creditAmount: 1 }); });
});

describe('No papel', () => {
  const base = { ambiente: 'producao', formacao: 'false', contingencia: 'false', assinatura: `a.b.${'x'.repeat(40)}`, versao_programa: '1.0', liquido: '100', imposto: '1', total: '101', linhas: [] };
  const complementos = { aluno: {}, recibo: '1/2027', pagamento: {}, estabelecimento: {}, programa: { nome: 'P', validacao: '1' } };
  const papel = (d) => new ImpressaoFiscal({ documento: { ...base, ...d }, estado: 'valido', ordem: 1, complementos }).paraPdf({ formato: 'a4', enderecoConsulta: 'x' });

  it('cada documento diz de que mês trata, e o papel do bloco a sua autorização', () => {
    expect(papel({ tipo: 'FA', numero: 'FA X/1' })).toMatchObject({ titulo: 'Factura de adiantamento', porConta: true, adiantamento: null });
    expect(papel({ tipo: 'FR', numero: 'FR X/1', adiantamento_numero: 'FA X/1', mes: '2027-02-01' }).adiantamento).toEqual({ factura: 'FA X/1', mes: 'Fevereiro de 2027' });
    expect(papel({ tipo: 'NC', numero: 'NC X/1', referencia_numero: 'FA X/1', natureza: 'rectificacao', motivo: 'm', mes: '2027-02-01' }).credito).toMatchObject({ anula: false, mes: 'Fevereiro de 2027' });
    expect(papel({ tipo: 'FR', numero: 'FR X/2', origem: 'M', origem_serie: 'A', origem_numero: '7', origem_data: '2027-01-04', origem_autorizacao: 'AGT/12/2027' }).origem)
      .toEqual({ texto: 'Regista a factura em papel, série A n.º 7', data: '2027-01-04', autorizacao: 'AGT/12/2027' });
  });

  it('a taxa de Cabinda vem identificada', () => {
    const l = { taxa: '1', codigo_isencao: null, mencao: null, liquido: '100', imposto: '1', quantidade: '1', preco_base: '100', desconto: '0' };
    expect(papel({ tipo: 'FR', numero: 'FR X/3', linhas: [l] }).impostos).toEqual([{ nome: 'IVA 1% (Cabinda)', mencao: null, base: 100, imposto: 1 }]);
  });
});
