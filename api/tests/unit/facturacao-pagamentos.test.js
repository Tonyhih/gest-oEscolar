import { describe, it, expect } from 'vitest';
import { Cobranca, Pagamento } from '../../src/dominio/financas/index.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, FacturaDoPagamento, Serie } from '../../src/dominio/facturacao/index.js';

// Facturação electrónica, entrega 5: o que um pagamento leva à factura-recibo, sem base de dados.

const erro = (f) => { try { f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const HOJE = '2027-02-05';
const cobranca = (id, d = {}) => new Cobranca({ id, descricao: `Cobrança ${id}`, valor: '45000.00', vencimento: '2027-02-10', estado: 'pendente', multa_percentagem: 0, ...d });
const rubrica = (cobrancaId, d = {}) => ({ cobranca_id: cobrancaId, mes_referencia: null, id: `r-${cobrancaId}`, nome: 'Propina', tipo_operacao: 'SE', tratamento_iva: 'isento_ensino', ...d });
const UNIFORME = { nome: 'Uniforme', tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' };
const pagamento = (cobrancas, data = HOJE) => Pagamento.registar(cobrancas, cobrancas.length, { data, hoje: HOJE, metodo: 'numerario' });
const linhas = (cobrancas, rubricas, { data, ...escola } = {}) => FacturaDoPagamento.linhas(pagamento(cobrancas, data), rubricas, { regimeIva: 'geral', provincia: 'Luanda', ...escola });
const escola = (d = {}) => new DadosFiscais({ nif: '5000000000', nomeFiscal: 'Colégio Exemplo, Lda', moradaFiscal: 'Rua A, Luanda', regimeIva: 'geral',
  codigoActividade: '85200', adesaoAgtEm: '2026-01-01', ...d });

describe('FacturaDoPagamento', () => {
  it('uma linha por cobrança, por ordem de vencimento, com o total igual ao que se recebeu', () => {
    const cs = [cobranca('b', { valor: '100.00', vencimento: '2027-03-01' }), cobranca('a')];
    const r = linhas(cs, [rubrica('a'), rubrica('b', UNIFORME)]);
    expect(r.map((l) => [l.cobrancaId, l.descricao, l.dataServico, l.imposto.taxa, l.totais.total.kwanzas]))
      .toEqual([['a', 'Cobrança a', HOJE, 0, 45000], ['b', 'Cobrança b', HOJE, 14, 100]]);
  });

  const motivos = (cobrancas, rubricas, data) => FacturaDoPagamento.motivosSemFactura(pagamento(cobrancas, data), rubricas);

  it('com multa por atraso não há factura; paga a tempo, a mesma cobrança factura-se', () => {
    const atrasada = () => cobranca('a', { multa_percentagem: 10, vencimento: '2027-01-10' });
    expect(motivos([atrasada()], [rubrica('a')])).toEqual(['multa']);
    expect(motivos([atrasada(), cobranca('b')], [rubrica('a'), rubrica('b')])).toEqual(['multa']); // basta uma
    expect(erro(() => linhas([atrasada()], [rubrica('a')]))).toBeInstanceOf(TypeError);
    expect(motivos([atrasada()], [rubrica('a')], '2027-01-10')).toEqual([]);
    expect(linhas([atrasada()], [rubrica('a')], { data: '2027-01-10' })).toHaveLength(1);
  });

  it('um mês é adiantado enquanto não começar, no dia do pagamento', () => {
    const mes = [rubrica('a', { mes_referencia: '2027-02-01' })];
    expect(motivos([cobranca('a')], mes, '2027-01-31')).toEqual(['adiantado']);
    expect(motivos([cobranca('a')], mes, '2027-02-01')).toEqual([]);
    expect(linhas([cobranca('a')], mes, { data: '2027-02-01' })).toHaveLength(1);
    const dois = [cobranca('a'), cobranca('b', { multa_percentagem: 10, vencimento: '2027-01-10' })];
    expect(motivos(dois, [...mes, rubrica('b')], '2027-01-31')).toEqual(['multa', 'adiantado']);
  });

  it('em Cabinda só passa o que não leva IVA', () => {
    const uniforme = [rubrica('a', UNIFORME)];
    expect(erro(() => linhas([cobranca('a')], uniforme, { provincia: 'cabinda' }))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/Cabinda/) });
    expect(linhas([cobranca('a')], [rubrica('a')], { provincia: 'Cabinda' })).toHaveLength(1);
    expect(linhas([cobranca('a')], uniforme, { provincia: 'Cabinda', regimeIva: 'exclusao' })).toHaveLength(1);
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
      cliente_nif: null, liquido: 87.71, imposto: 12.29, total: 100, estado: 'por_assinar' });
    expect(doc.linhas[0].paraLinha()).toEqual({ codigo: 'r-a', descricao: 'Cobrança a', tipo_operacao: 'TB', quantidade: 1, unidade: 'UN', preco_base: '87.719298',
      preco_unitario: '87.719298', desconto: 0, taxa: 14, codigo_isencao: null, mencao: null, liquido: 87.71, imposto: 12.29, data_servico: HOJE, cobranca_id: 'a',
      ordem_original: null });
  });
});
