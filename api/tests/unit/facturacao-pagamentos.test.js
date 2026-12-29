import { describe, it, expect } from 'vitest';
import { Cobranca, Pagamento } from '../../src/dominio/financas/index.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, FacturaDoPagamento, RegrasFiscais, Serie } from '../../src/dominio/facturacao/index.js';

// Facturação electrónica, entrega 5: o que um pagamento leva à factura-recibo, sem base de dados.

const erro = (f) => { try { f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const HOJE = '2027-02-05';
const cobranca = (id, d = {}) => new Cobranca({ id, descricao: `Cobrança ${id}`, valor: '45000.00', vencimento: '2027-02-10', estado: 'pendente', multa_percentagem: 0, ...d });
const rubrica = (cobrancaId, d = {}) => ({ cobranca_id: cobrancaId, mes_referencia: null, id: `r-${cobrancaId}`, nome: 'Propina', tipo_operacao: 'SE', tratamento_iva: 'isento_ensino', ...d });
const UNIFORME = { nome: 'Uniforme', tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' };
const pagamento = (cobrancas, data = HOJE) => Pagamento.registar(cobrancas, cobrancas.length, { data, hoje: HOJE, metodo: 'numerario' });
const escola = (d = {}) => new DadosFiscais({ nif: '5000000000', nomeFiscal: 'Colégio Exemplo, Lda', moradaFiscal: 'Rua A, Luanda', regimeIva: 'geral',
  codigoActividade: '85200', adesaoAgtEm: '2026-01-01', ...d });
/** As facturas de um pagamento feito e facturado no mesmo dia, em Luanda e com as regras por omissão. */
const dividir = (cobrancas, rubricas, { data = HOJE, hoje = data, provincia = 'Luanda', regras = {}, umaSo, ...fiscais } = {}) => FacturaDoPagamento.dividir(pagamento(cobrancas, data), rubricas,
  { fiscais: escola({ ...fiscais, regras: new RegrasFiscais(regras) }), provincia, hoje, umaSo });
const linhas = (...a) => { const facturas = dividir(...a); expect(facturas.map((f) => f.tipo)).toEqual(['FR']); return facturas[0].linhas; };
const resumo = (facturas) => facturas.map((f) => [f.tipo, ...f.linhas.map((l) => [l.descricao, l.imposto.codigoIsencao ?? l.imposto.taxa, l.totais.total.kwanzas])]);

describe('FacturaDoPagamento', () => {
  it('uma linha por cobrança, por ordem de vencimento, com o total igual ao que se recebeu', () => {
    const cs = [cobranca('b', { valor: '100.00', vencimento: '2027-03-01' }), cobranca('a')];
    const r = linhas(cs, [rubrica('a'), rubrica('b', UNIFORME)]);
    expect(r.map((l) => [l.cobrancaId, l.descricao, l.dataServico, l.imposto.taxa, l.totais.total.kwanzas]))
      .toEqual([['a', 'Cobrança a', HOJE, 0, 45000], ['b', 'Cobrança b', HOJE, 14, 100]]);
  });

  it('a multa por atraso é uma linha à parte, com o IVA que a escola lhe dá', () => {
    const atrasada = (d = {}) => cobranca('a', { multa_percentagem: 10, vencimento: '2027-01-10', ...d });
    const multa = (rub, opcoes) => linhas([atrasada({ valor: '1000.00' })], [rubrica('a', rub)], opcoes)[1];
    expect(resumo(dividir([atrasada()], [rubrica('a')]))).toEqual([['FR', ['Cobrança a', 'M21', 45000], ['Multa por atraso: Cobrança a', 'M21', 4500]]]);
    expect(linhas([atrasada()], [rubrica('a')], { data: '2027-01-10' })).toHaveLength(1); // paga a tempo
    expect([multa().codigo, multa().multa, multa().cobrancaId]).toEqual(['r-a-MULTA', true, 'a']);
    expect(multa({}, { regras: { multaIva: 'taxa_normal' } }).imposto).toEqual({ taxa: 14, codigoIsencao: null, mencao: null });
    expect(multa(UNIFORME, { regras: { multaIva: 'nao_sujeita' } }).imposto).toMatchObject({ taxa: 0, codigoIsencao: 'M02' });
    expect(multa(UNIFORME).imposto.taxa).toBe(14); // segue o serviço
    expect(multa({}, { regras: { multaIva: 'taxa_normal' }, regimeIva: 'simplificado' }).imposto.codigoIsencao).toBe('M00'); // fora do Regime Geral nunca se separa
    expect(linhas([atrasada({ descricao: 'x'.repeat(195) })], [rubrica('a')])[1].descricao).toHaveLength(200);
  });

  it('um mês por começar sai numa factura de adiantamento, e o resto na factura-recibo', () => {
    const mes = [rubrica('a', { mes_referencia: '2027-02-01' })];
    expect(resumo(dividir([cobranca('a')], mes, { data: '2027-01-31' }))).toEqual([['FA', ['Cobrança a', 'M21', 45000]]]);
    expect(resumo(dividir([cobranca('a')], mes, { data: '2027-02-01' }))).toEqual([['FR', ['Cobrança a', 'M21', 45000]]]);
    // Conta o dia em que se emite, e não o do pagamento
    expect(dividir([cobranca('a')], mes, { data: '2027-01-31', hoje: '2027-02-02' })[0].tipo).toBe('FR');
    const dois = [cobranca('a'), cobranca('b', { multa_percentagem: 10, vencimento: '2027-01-10' })];
    const facturas = dividir(dois, [...mes, rubrica('b')], { data: '2027-01-31' });
    expect(resumo(facturas)).toEqual([['FR', ['Cobrança b', 'M21', 45000], ['Multa por atraso: Cobrança b', 'M21', 4500]], ['FA', ['Cobrança a', 'M21', 45000]]]);
    FacturaDoPagamento.conferir(facturas, pagamento([cobranca('a'), cobranca('b', { multa_percentagem: 10, vencimento: '2027-01-10' })], '2027-01-31').total);
    expect(erro(() => FacturaDoPagamento.conferir(facturas.slice(1), pagamento([cobranca('a', { valor: '1.00' })]).total)).message).toMatch(/dão 45000 Kz e recebeu-se 1 Kz/);
  });

  it('a escola pode escolher uma só factura-recibo, e um papel é sempre um só', () => {
    const adiantada = () => [[cobranca('a'), cobranca('b')], [rubrica('a', { mes_referencia: '2027-06-01' }), rubrica('b')]];
    expect(linhas(...adiantada(), { regras: { adiantados: 'factura_recibo' } })).toHaveLength(2);
    expect(linhas(...adiantada(), { umaSo: true })).toHaveLength(2);
  });

  it('em Cabinda os bens levam 1%, e os serviços a taxa do resto do país; as duas mudam-se por regra', () => {
    const taxa = (rub, opcoes = {}) => linhas([cobranca('a')], [rubrica('a', rub)], { provincia: 'cabinda', ...opcoes })[0].imposto;
    const transporte = { tipo_operacao: 'STP', tratamento_iva: 'taxa_normal' };
    expect([taxa(UNIFORME).taxa, taxa(transporte).taxa, taxa({}).codigoIsencao]).toEqual([1, 14, 'M21']);
    expect(taxa(UNIFORME, { regras: { cabindaTaxaBens: 2 } }).taxa).toBe(2);
    expect(taxa(transporte, { regras: { cabindaServicos: 'reduzida' } }).taxa).toBe(1);
    expect(taxa(UNIFORME, { regimeIva: 'exclusao' }).codigoIsencao).toBe('M04');
    expect(taxa(UNIFORME, { provincia: 'Luanda' }).taxa).toBe(14);
  });

  it('recusa uma rubrica por confirmar', () => {
    expect(erro(() => linhas([cobranca('a')], [rubrica('a', { tipo_operacao: null, tratamento_iva: null })]))).toMatchObject({ codigo: 'REGRA' });
  });
});

describe('A escola pronta para facturar', () => {
  it('precisa da adesão à AGT e do código de actividade', () => {
    escola().exigirProntos();
    expect(erro(() => escola({ adesaoAgtEm: null }).exigirProntos()).message).toMatch(/adesão à AGT/);
    expect(erro(() => escola({ codigoActividade: null }).exigirProntos()).message).toMatch(/código de actividade/);
    escola().exigirProntos('2026-01-01');
    expect(erro(() => escola().exigirProntos('2025-12-31')).message).toMatch(/anterior à adesão/);
  });
});

describe('O documento em colunas', () => {
  it('leva a marca de formação da série, as cópias e os preços com as casas todas', () => {
    const serie = new Serie({ tipo: 'FR', ano: 2027, estabelecimentoId: 'est1', codigo: 'FRX1', ultimo: 10, formacao: true });
    const doc = DocumentoFiscal.emitirFactura({ tipo: 'FR', serie, data: HOJE, escola: escola(), cliente: new ClienteFiscal({ nome: 'Maria Exemplo' }),
      linhas: linhas([cobranca('a', { valor: '100.00' })], [rubrica('a', UNIFORME)]) });
    expect(doc.formacao).toBe(true);
    expect(doc.paraLinha()).toEqual({ numero: 'FR FRX1/1', tipo: 'FR', data: HOJE, estabelecimento_id: 'est1', contingencia: false, formacao: true,
      emissor_nif: '5000000000', emissor_nome: 'Colégio Exemplo, Lda', emissor_morada: 'Rua A, Luanda', cliente_nome: 'Maria Exemplo', cliente_morada: null,
      cliente_nif: null, liquido: 87.71, imposto: 12.29, total: 100, estado: 'por_assinar', mes: null });
    expect(doc.linhas[0].paraLinha()).toEqual({ codigo: 'r-a', descricao: 'Cobrança a', tipo_operacao: 'TB', quantidade: 1, unidade: 'UN', preco_base: '87.719298',
      preco_unitario: '87.719298', desconto: 0, taxa: 14, codigo_isencao: null, mencao: null, liquido: 87.71, imposto: 12.29, data_servico: HOJE, cobranca_id: 'a',
      ordem_original: null });
  });
});
