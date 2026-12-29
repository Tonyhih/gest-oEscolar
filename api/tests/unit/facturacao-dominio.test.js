import { describe, expect, it } from 'vitest';
import { EsperaDoPedido, PedidoDeFactura, SituacaoDaFactura } from '../../src/dominio/facturacao/index.js';

const RUBRICA = '0f7a1b2c-3d4e-4f50-8a61-728394a5b6c7';
const pagamento = (resto = {}) => ({ metodo: 'multicaixa', data: '2027-01-15', hoje: '2027-01-15', agora: new Date('2027-01-15T10:32:08Z'), registadoPor: 'Rosa da Secretaria',
  cliente: { nome: ' Joana Lukeny ', morada: null }, itens: [{ rubricaId: RUBRICA, mes: '2027-01-01', valor: '5000.00', multa: 0 }], ...resto });

describe('O pedido de factura de um pagamento (RF122)', () => {
  it('leva cada cobrança numa linha e a multa noutra, e o que se pagou soma as linhas ao cêntimo', () => {
    const c = PedidoDeFactura.conteudo(pagamento({ itens: [{ rubricaId: RUBRICA, mes: '2026-11-01', valor: 0.1, multa: 0.2 }, { rubricaId: RUBRICA, mes: null, valor: 1500.55, multa: '0.00' }] }));
    expect(c.linhas).toEqual([
      { rubrica: 'R-0F7A1B2C3D4E', quantidade: '1.000', mes: '2026-11', precoComIva: '0.10', multa: false },
      { rubrica: 'R-0F7A1B2C3D4E', quantidade: '1.000', mes: '2026-11', precoComIva: '0.20', multa: true },
      { rubrica: 'R-0F7A1B2C3D4E', quantidade: '1.000', mes: null, precoComIva: '1500.55', multa: false },
    ]);
    expect(c.pagamentos).toEqual([{ meio: 'multicaixa', valor: '1500.85' }]);
  });

  it('o de hoje leva a hora; o de um dia que já passou, o meio-dia desse dia', () => {
    expect(PedidoDeFactura.conteudo(pagamento()).pagoEm).toBe('2027-01-15T10:32:08.000Z');
    expect(PedidoDeFactura.conteudo(pagamento({ data: '2027-01-10' })).pagoEm).toBe('2027-01-10T11:00:00.000Z');
    // Entre a meia-noite de Angola e a de Londres, a data do pagamento ainda é a de ontem: nunca fica no futuro
    const c = PedidoDeFactura.conteudo(pagamento({ data: '2027-01-14', hoje: '2027-01-15', agora: new Date('2027-01-14T23:30:00Z') }));
    expect(Date.parse(c.pagoEm)).toBeLessThan(Date.parse('2027-01-14T23:30:00Z'));
  });

  it('o cliente vai limpo e sem NIF; um depósito vai como outro meio', () => {
    const c = PedidoDeFactura.conteudo(pagamento({ metodo: 'deposito', cliente: { nome: ' Joana Lukeny ', morada: '  ' } }));
    expect(c.cliente).toEqual({ nome: 'Joana Lukeny', morada: null, nif: null });
    expect(c.pagamentos[0].meio).toBe('outro');
  });

  it('o código volta a dar o pagamento, e o de outra coisa não dá nada', () => {
    expect(PedidoDeFactura.pagamentoDoCodigo(PedidoDeFactura.codigo(RUBRICA))).toBe(RUBRICA);
    for (const c of ['anular:x', `pagamento:${RUBRICA}1`, '', undefined]) expect(PedidoDeFactura.pagamentoDoCodigo(c)).toBeNull();
  });

  it('o motivo cabe na nota de crédito', () => {
    expect(PedidoDeFactura.motivo('  Erro   no valor ')).toBe('Erro no valor');
    const longo = PedidoDeFactura.motivo('O encarregado pagou duas vezes a mesma propina de Janeiro');
    expect(longo).toHaveLength(46);
    expect(longo.endsWith('…')).toBe(true);
    expect(PedidoDeFactura.motivo('')).toBe('Pagamento anulado');
  });
});

describe('Quando se repete', () => {
  it('de 5 segundos a meia hora; o que depende de alguém, nunca antes de 10 minutos', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 90, Infinity].map((n) => EsperaDoPedido.depoisDe(n) / 1000)).toEqual([5, 5, 15, 60, 300, 900, 1800, 1800, 1800]);
    expect(EsperaDoPedido.depoisDe(1, { porAlguem: true })).toBe(600_000);
    expect(EsperaDoPedido.depoisDe(6, { porAlguem: true })).toBe(1_800_000);
  });

  it('avisa ao fim de 3 dias', () => {
    const agora = new Date('2027-01-10T12:00:00Z');
    expect(EsperaDoPedido.atrasado('2027-01-07T12:00:01Z', agora)).toBe(false);
    expect(EsperaDoPedido.atrasado('2027-01-07T12:00:00Z', agora)).toBe(true);
  });
});

describe('Em que ponto está a factura', () => {
  const d = (tipo, estado) => ({ id: `${tipo}-${estado}`, numero: `${tipo} E/1`, tipo, estado });
  const p = (tipo, estado, falha = null) => ({ tipo, estado, falha });
  const de = (anulado, pedidos, documentos) => SituacaoDaFactura.de({ anulado, pedidos, documentos });

  it('sem nada, não há nada a dizer', () => { expect(de(false, [], [])).toBeNull(); expect(SituacaoDaFactura.paraFora(null)).toBeNull(); });

  it.each([
    ['a_espera', false, [p('factura', 'por_enviar')], []],
    ['facturado', false, [p('factura', 'feito')], [d('FR', 'por_enviar')]],
    ['facturado', false, [p('factura', 'feito')], [d('FA', 'anulado'), d('NC', 'aceite'), d('FR', 'aceite')]],
    ['recusado', false, [p('factura', 'feito')], [d('FR', 'recusado')]],
    ['facturado', false, [p('factura', 'feito')], [d('FR', 'recusado'), d('FR', 'enviado')]],
    ['por_anular', true, [p('factura', 'feito'), p('anulacao', 'por_enviar')], [d('FR', 'aceite')]],
    ['por_anular', true, [p('factura', 'retirado'), p('anulacao', 'por_enviar')], []],
    ['anulado', true, [p('factura', 'feito'), p('anulacao', 'feito')], [d('FR', 'anulado'), d('NC', 'aceite')]],
    ['anulado', true, [p('factura', 'feito'), p('anulacao', 'feito')], [d('FR', 'aceite'), { ...d('NC', 'enviado'), factura: 'FR-aceite' }]],
    ['por_anular', true, [p('factura', 'feito'), p('anulacao', 'feito')], [d('FR', 'aceite'), { ...d('NC', 'recusado'), factura: 'FR-aceite' }]],
    ['anulado', true, [p('factura', 'retirado')], []],
  ])('%s', (estado, anulado, pedidos, documentos) => { expect(de(anulado, pedidos, documentos).estado).toBe(estado); });

  it('o encarregado não vê as dificuldades da escola nem um documento recusado', () => {
    const s = de(false, [p('factura', 'por_enviar', 'Falta o IVA')], [d('FR', 'recusado'), d('FR', 'aceite')]);
    expect(s.falha).toBe('Falta o IVA');
    expect(SituacaoDaFactura.paraFora(s)).toEqual({ estado: 'facturado', documentos: [d('FR', 'aceite')] });
  });
});
