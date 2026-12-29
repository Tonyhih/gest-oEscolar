import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

// Pagamentos com factura-recibo (facturação electrónica, entrega 5): o que a secretaria vê, com o módulo ligado e desligado
const COBRANCA = { id: 'c1', descricao: 'Propina', tipo: 'propina', valor: 1500, vencimento: '2999-01-10', estado: 'pendente', emAtraso: false, multaPrevista: 0 };
const PAGO = { id: 'p1', numeroTexto: '1/2027', valorTotal: 1500, dataPagamento: '2027-02-05', metodo: 'numerario', estado: 'valido', itens: [{ descricao: 'Propina', valor: 1500, multa: 0 }] };
const FACTURA = { id: 'd1', numero: 'FR FRA1/1', estado: 'por_assinar', semValorFiscal: true };
let ficha;
const recurso = {
  fichaDoAluno: vi.fn(async () => structuredClone(ficha)), rubricas: vi.fn(async () => []),
  registarPagamento: vi.fn(async () => ({ ...PAGO, ...(ficha.facturacao ? { factura: FACTURA } : {}) })), reciboPdf: vi.fn(async () => {}), facturaPdf: vi.fn(async () => {}),
};
vi.mock('@/api/recursos/financas.js', () => ({ financas: recurso }));
const notificar = vi.fn();
let perfil = 'director';
const post = vi.fn(async () => ({ id: 'p1', estado: 'anulado' }));
vi.mock('@/api/cliente.js', () => ({ api: { post } }));
vi.mock('@/util/notificacoes.js', () => ({ notificar }));
vi.mock('@/stores/autenticacao.js', () => ({ useAutenticacao: () => ({ administrativa: true, perfil, utilizador: {} }) }));
const FinancasAluno = (await import('@/components/FinancasAluno.vue')).default;
const abrir = async () => { const w = mount(FinancasAluno, { props: { alunoId: 'a1' } }); await flushPromises(); return w; };
const pagar = async (w) => { await w.find('#cb-c1').setValue(true); await w.find('form').trigger('submit'); await flushPromises(); };
const corpo = () => JSON.parse(JSON.stringify(recurso.registarPagamento.mock.calls[0][1]));

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  ficha = { aluno: { id: 'a1', nome: 'Aluno' }, cobrancas: [COBRANCA], pagamentos: [PAGO], totais: { pendente: 1500, emAtraso: 0, pago: 1500 } };
});

describe('Pagamentos do aluno', () => {
  it('com o módulo desligado, o ecrã e o pedido são os de sempre', async () => {
    const w = await abrir();
    expect(w.find('[data-facturacao]').exists()).toBe(false);
    expect(w.find('[data-factura]').exists()).toBe(false);
    expect(w.text()).not.toMatch(/factura/i);
    expect(w.findAll('button').some((b) => b.text() === 'Anular' && b.classes('btn-outline-danger'))).toBe(true);
    await pagar(w);
    expect(Object.keys(corpo()).sort()).toEqual(['cobrancas', 'dataPagamento', 'metodo']);
    expect(notificar.mock.calls.flat()).toContain('Pagamento registado: recibo n.º 1/2027.');
    expect(recurso.reciboPdf).toHaveBeenCalledTimes(1); // o recibo sai logo, como sempre
    expect(w.find('[data-factura-a4]').exists()).toBe(false);
  });

  it('com factura, imprime-se em A4 ou em talão, e o recibo passa a interno e só sai se o pedirem (entrega 10)', async () => {
    ficha.facturacao = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: null, aceitaNif: true }, semValorFiscal: true };
    ficha.pagamentos = [{ ...PAGO, factura: FACTURA }];
    const w = await abrir();
    await pagar(w);
    expect(recurso.reciboPdf).not.toHaveBeenCalled();
    await w.find('[data-factura-a4]').trigger('click');
    await flushPromises();
    await w.find('[data-factura-talao]').trigger('click');
    await flushPromises();
    expect(recurso.facturaPdf.mock.calls).toEqual([['d1', 'factura-FR-FRA1-1.pdf', undefined, { formato: 'a4' }], ['d1', 'factura-FR-FRA1-1-talao.pdf', undefined, { formato: 'talao' }]]);
    // Ainda por assinar: a API recusa e o ecrã diz porquê
    recurso.facturaPdf.mockRejectedValueOnce(new Error('A factura FR FRA1/1 ainda está a ser assinada. Tente de novo dentro de instantes.'));
    await w.find('[data-factura-a4]').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('ainda está a ser assinada');
    expect(w.findAll('button').some((b) => b.text() === 'Recibo interno')).toBe(true);
  });

  it('com o módulo ligado, aceita o NIF e mostra a factura como ensaio; esse pagamento não se anula antes de a AGT responder', async () => {
    ficha.facturacao = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: null, aceitaNif: true }, semValorFiscal: true };
    ficha.pagamentos = [{ ...PAGO, factura: FACTURA }];
    const w = await abrir();
    expect(w.find('#pg-estabelecimento').exists()).toBe(false);
    expect(w.find('[data-factura]').text()).toBe('Factura-recibo FR FRA1/1 (ensaio, sem valor fiscal)');
    expect(w.findAll('button').some((b) => b.text() === 'Anular' && b.classes('btn-outline-danger'))).toBe(false);
    await w.find('#pg-nif').setValue(' 5000000077 ');
    await pagar(w);
    expect(corpo()).toMatchObject({ cobrancas: ['c1'], nifCliente: '5000000077' });
    expect(corpo()).not.toHaveProperty('estabelecimento');
    expect(notificar.mock.calls.flat()).toContain('Pagamento registado: recibo n.º 1/2027. Factura-recibo FR FRA1/1 (ensaio, sem valor fiscal).');
    expect(w.find('#pg-nif').element.value).toBe('');
  });

  it('com um mês adiantado, mostra a factura de adiantamento, a de cada mês que já começou e as notas que o abatem', async () => {
    ficha.facturacao = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: null, aceitaNif: true }, semValorFiscal: false };
    const outrasFacturas = [{ id: 'd2', numero: 'FA FAA1/1', estado: 'valido', total: 3000, notasCredito: [{ id: 'n1', numero: 'NC NCA1/1', estado: 'valido', total: 1500, mes: '2027-04' }] },
      { id: 'd3', numero: 'FR FRA1/2', estado: 'por_enviar', total: 1500, mes: '2027-04' }];
    const factura = { id: 'd1', numero: 'FR FRA1/1', estado: 'valido' };
    ficha.pagamentos = [{ ...PAGO, factura, outrasFacturas }];
    recurso.registarPagamento.mockResolvedValueOnce({ ...PAGO, factura, outrasFacturas: [outrasFacturas[0]] });
    let w = await abrir();
    const anular = () => w.findAll('button').find((b) => b.text() === 'Anular' && b.classes('btn-outline-danger'));
    expect(anular()).toBeUndefined(); // a do mês ainda espera pela AGT
    const [fa, mes] = w.findAll('[data-outra-factura]').map((x) => x.text());
    expect(fa).toMatch(/^Factura de adiantamento FA FAA1\/1 · 3\s000,00.*Devolver parte.*Nota de crédito NC NCA1\/1.*abate Abril/s);
    expect(mes).toMatch(/^Factura-recibo FR FRA1\/2 · Abril/);
    await w.find('[aria-label="Factura FA FAA1/1 em A4"]').trigger('click');
    await flushPromises();
    expect(recurso.facturaPdf.mock.calls).toEqual([['d2', 'factura-FA-FAA1-1.pdf', undefined, { formato: 'a4' }]]);
    await pagar(w);
    expect(notificar.mock.calls.flat()).toContain('Pagamento registado: recibo n.º 1/2027. Factura-recibo FR FRA1/1. Factura de adiantamento FA FAA1/1.');

    ficha.pagamentos[0].outrasFacturas[1].estado = 'valido';
    post.mockResolvedValueOnce({ id: 'p1', estado: 'anulado', notaCredito: { id: 'n2', numero: 'NC NCA1/2' }, notasCredito: [{ id: 'n2', numero: 'NC NCA1/2' }, { id: 'n3', numero: 'NC NCA1/3' }] });
    const perguntar = vi.spyOn(window, 'prompt').mockReturnValue('Mudou de escola');
    w = await abrir();
    await anular().trigger('click');
    await flushPromises();
    expect(perguntar.mock.calls[0][0]).toContain('uma nota de crédito por cada uma das 3 facturas');
    expect(notificar.mock.calls.flat()).toContain('Recibo anulado. Saíram as notas de crédito NC NCA1/2, NC NCA1/3.');
    perguntar.mockRestore();
  });

  it('por facturar, diz porquê, e esse pagamento continua a poder anular-se', async () => {
    ficha.facturacao = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: null, aceitaNif: true }, semValorFiscal: true };
    const semFactura = { motivos: ['emissao_parada'] };
    ficha.pagamentos = [{ ...PAGO, semFactura }];
    recurso.registarPagamento.mockResolvedValueOnce({ ...PAGO, semFactura });
    const w = await abrir();
    const texto = 'Por facturar: a emissão de facturas está parada';
    expect(w.find('[data-sem-factura]').text()).toBe(texto);
    expect(w.find('[data-factura]').exists()).toBe(false);
    expect(w.findAll('button').some((b) => b.text() === 'Anular' && b.classes('btn-outline-danger'))).toBe(true);
    await pagar(w);
    expect(notificar.mock.calls.flat()).toContain(`Pagamento registado: recibo n.º 1/2027. ${texto}.`);
  });

  it('com a emissão parada, avisa antes de pagar e diz que ficou sem factura', async () => {
    ficha.facturacao = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: null, aceitaNif: true }, semValorFiscal: true };
    expect((await abrir()).find('[data-emissao-parada]').exists()).toBe(false);
    ficha.facturacao.emissaoParada = true;
    recurso.registarPagamento.mockResolvedValueOnce({ ...PAGO, semFactura: { motivos: ['emissao_parada'] } });
    const w = await abrir();
    expect(w.find('[data-emissao-parada]').text()).toContain('O pagamento fica registado e factura-se quando ela voltar.');
    await pagar(w);
    expect(notificar.mock.calls.flat()).toContain('Pagamento registado: recibo n.º 1/2027. Por facturar: a emissão de facturas está parada.');
  });

  it('com dois estabelecimentos escolhe-se onde foi, e um NIF já facturado só se lê', async () => {
    ficha.facturacao = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }, { id: 'e2', nome: 'Anexo' }], semValorFiscal: true,
      cliente: { nome: 'Maria Exemplo', nif: '5000000077', aceitaNif: true } };
    const w = await abrir();
    expect(w.find('#pg-nif').exists()).toBe(false);
    expect(w.find('[data-facturacao]').text()).toContain('Factura em nome de Maria Exemplo, NIF 5000000077.');
    expect(w.find('#pg-estabelecimento').attributes('required')).toBeDefined();
    await w.find('#pg-estabelecimento').setValue('e2');
    await pagar(w);
    expect(corpo().estabelecimento).toBe('e2');
  });

  describe('anular e corrigir (entrega 11)', () => {
    const LIGADA = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: null, aceitaNif: true }, semValorFiscal: true };
    const com = async (factura, d = {}) => { ficha.facturacao = LIGADA; ficha.pagamentos = [{ ...PAGO, ...d, factura: { ...FACTURA, ...factura } }]; return abrir(); };
    const botaoAnular = (w) => w.findAll('button').find((b) => b.text() === 'Anular' && b.classes('btn-outline-danger'));
    beforeEach(() => { perfil = 'director'; vi.stubGlobal('prompt', vi.fn(() => 'Pagou duas vezes')); });

    it('com a factura válida, avisa que sai uma nota de crédito e diz qual saiu', async () => {
      post.mockResolvedValueOnce({ id: 'p1', estado: 'anulado', notaCredito: { id: 'n1', numero: 'NC NCA1/1' } });
      const w = await com({ estado: 'valido' });
      await botaoAnular(w).trigger('click');
      await flushPromises();
      expect(prompt.mock.calls[0][0]).toMatch(/sai uma nota de crédito que anula a factura FR FRA1\/1.*até 46 caracteres/);
      expect(post).toHaveBeenCalledWith('/pagamentos/p1/anular', { motivo: 'Pagou duas vezes' });
      expect(notificar.mock.calls.flat()).toContain('Recibo anulado. Saiu a nota de crédito NC NCA1/1.');
    });

    it('só se anula com a resposta da AGT; com o módulo desligado, uma factura antiga não o impede', async () => {
      for (const estado of ['por_assinar', 'por_enviar', 'parado', 'enviado']) expect(botaoAnular(await com({ estado })), estado).toBeUndefined();
      expect(botaoAnular(await com({ estado: 'rejeitado' }))).toBeDefined();
      delete ficha.facturacao;
      ficha.pagamentos = [{ ...PAGO, factura: FACTURA }];
      expect(botaoAnular(await abrir())).toBeDefined();
    });

    it('devolver uma parte é só do director, e só de uma factura válida', async () => {
      expect((await com({ estado: 'valido' })).find('[data-devolver]').exists()).toBe(true);
      expect((await com({ estado: 'enviado' })).find('[data-devolver]').exists()).toBe(false);
      expect((await com({ estado: 'anulado' }, { estado: 'anulado' })).find('[data-devolver]').exists()).toBe(false);
      perfil = 'subdirector_administrativo';
      const w = await com({ estado: 'valido' });
      expect([w.find('[data-devolver]').exists(), Boolean(botaoAnular(w))]).toEqual([false, true]);
    });

    it('a ficha diz o que aconteceu à factura e dá a nota de crédito em PDF; uma recusada não se imprime', async () => {
      const w = await com({ estado: 'anulado', notasCredito: [{ id: 'n1', numero: 'NC NCA1/1', natureza: 'anulacao', estado: 'valido', total: 1500 }] }, { estado: 'anulado' });
      expect(w.find('[data-situacao-factura]').text()).toBe('Anulada por uma nota de crédito.');
      await w.find('[data-nota] button').trigger('click');
      expect(recurso.facturaPdf.mock.calls).toEqual([['n1', 'nota-credito-NC-NCA1-1.pdf', undefined, { formato: 'a4' }]]);
      const recusada = await com({ estado: 'rejeitado' });
      expect(recusada.find('[data-situacao-factura]').text()).toMatch(/A AGT não a aceitou/);
      expect(recusada.find('[data-factura-a4]').exists()).toBe(false);
      expect((await com({ estado: 'valido', substitui: 'FR FRA1/0' })).find('[data-situacao-factura]').text()).toBe('Substitui a FR FRA1/0, que a AGT não aceitou.');
      expect((await com({ estado: 'valido' })).find('[data-situacao-factura]').exists()).toBe(false);
    });
  });
});

describe('Durante uma falha da AGT e depois dela (entrega 12)', () => {
  const BASE = { estabelecimentos: [{ id: 'e1', nome: 'Sede' }], cliente: { nome: 'Maria Exemplo', nif: '5000000077', aceitaNif: false }, semValorFiscal: true };

  it('avisa que a factura sai em contingência, ou porque é que não sai', async () => {
    ficha.facturacao = { ...BASE, contingencia: true };
    expect((await abrir()).find('[data-contingencia]').text()).toContain('sai em contingência');
    for (const [impedimento, texto] of [['reposicao', /fechada enquanto a AGT não confirma/], ['sem_comunicacao', /mais de 60 dias/], ['emissao_parada', /está parada/]]) {
      ficha.facturacao = { ...BASE, emissaoParada: true, impedimento };
      const w = await abrir();
      expect(w.find('[data-emissao-parada]').text(), impedimento).toMatch(texto);
      expect(w.find('[data-emissao-parada]').text()).toContain('factura-se quando ela voltar');
    }
  });

  it('só pergunta pela factura em papel quando a escola tem a série para isso, e manda a série, o número, a data e a autorização dela', async () => {
    ficha.facturacao = { ...BASE };
    expect((await abrir()).find('[data-factura-anterior]').exists()).toBe(false);
    ficha.facturacao = { ...BASE, aceitaPapel: true };
    const w = await abrir();
    expect(w.find('#pg-anterior option[value=D]').exists()).toBe(false);
    await w.find('#pg-anterior').setValue('M');
    await w.find('#pg-ant-serie').setValue(' A ');
    await w.find('#pg-ant-numero').setValue('17');
    await w.find('#pg-ant-data').setValue('2027-02-04');
    await w.find('#pg-ant-autorizacao').setValue(' 123/2027 ');
    await pagar(w);
    expect(corpo().facturaAnterior).toEqual({ origem: 'M', serie: 'A', numero: '17', data: '2027-02-04', autorizacao: '123/2027' });
    expect(w.find('#pg-anterior').element.value).toBe(''); // o pagamento seguinte não leva o mesmo papel
  });

  it('depois de repor uma cópia, aceita o duplicado, e diz quando a AGT já tinha a factura', async () => {
    ficha.facturacao = { ...BASE, aceitaDuplicado: true };
    ficha.pagamentos = [{ ...PAGO, facturaRecuperada: 'FR FRA1/3' }, { ...PAGO, id: 'p2', factura: { ...FACTURA, contingencia: true, regista: 'factura em papel, série A n.º 17, de 04/02/2027' } }];
    recurso.registarPagamento.mockResolvedValueOnce({ ...PAGO, facturaRecuperada: 'FR FRA1/3' });
    const w = await abrir();
    expect(w.find('[data-recuperada]').text()).toBe('Factura-recibo FR FRA1/3, a do duplicado: a AGT já a tinha');
    expect(w.find('[data-regista]').text()).toBe('Regista a factura em papel, série A n.º 17, de 04/02/2027');
    await w.find('#pg-anterior').setValue('D');
    expect(w.find('#pg-ant-serie').exists()).toBe(false);
    expect(w.find('#pg-ant-autorizacao').exists()).toBe(false);
    await w.find('#pg-ant-numero').setValue('FR FRA1/3');
    await w.find('#pg-ant-data').setValue('2027-02-04');
    await pagar(w);
    expect(corpo().facturaAnterior).toEqual({ origem: 'D', numero: 'FR FRA1/3', data: '2027-02-04' });
    expect(notificar.mock.calls.flat().join(' ')).toContain('Factura-recibo FR FRA1/3, a do duplicado: a AGT já a tinha.');
  });
});
