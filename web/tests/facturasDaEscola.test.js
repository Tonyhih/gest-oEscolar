import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils';

// Facturação electrónica, entrega 11: o ecrã do director, a janela que substitui um documento recusado e a que devolve parte de
// uma factura. NIF e nomes inventados.
enableAutoUnmount(afterEach);
const VAZIO = { totais: { rejeitados: 0, aEspera: 0, atrasados: 0, atrasadosGraves: 0, paragensDaEscola: 0, porFacturar: 0, valorPorFacturar: 0 },
  rejeitados: [], atrasados: [], paragens: [], comAviso: [], notasCredito: [], porFacturar: [] };
const DOC = { id: 'd1', numero: 'FR FRA1/1', tipo: 'FR', data: '2027-02-05', total: 1500, estado: 'rejeitado', factura: null, clienteNome: 'Maria Exemplo', clienteNif: '5000000077', alunoId: 'a1',
  alunoNome: 'João Exemplo', recibo: '7/2027', natureza: null, motivo: null };
const RECUSADA = { ...DOC, accao: 'nif', explicacao: 'A AGT não aceitou o NIF de quem compra.', erros: [{ codigo: 'E11', descricao: 'NIF desconhecido' }] };
const NOTA = { ...DOC, id: 'n1', numero: 'NC NCA1/1', tipo: 'NC', factura: 'FR FRA1/2', natureza: 'anulacao', motivo: 'Engano', estado: 'valido' };
const FACTURA = { id: 'd1', numero: 'FR FRA1/1', estado: 'valido', total: 1600, cliente: { nome: 'Maria Exemplo', nif: null },
  linhas: [{ ordem: 1, descricao: 'Propina', total: 1500, porDevolver: 1000 }, { ordem: 2, descricao: 'Cartão', total: 100, porDevolver: 0 }] };
let resposta;
const recurso = { acompanhamento: vi.fn(async () => structuredClone(resposta)), factura: vi.fn(async () => structuredClone(FACTURA)),
  passarNotaDeCredito: vi.fn(async () => ({ id: 'n9', numero: 'NC NCA1/9' })), substituir: vi.fn(async () => ({ id: 'd2', numero: 'FR FRA1/2' })) };
vi.mock('@/api/recursos/facturacao.js', () => ({ facturacao: recurso }));
const facturaPdf = vi.fn(async () => {});
vi.mock('@/api/recursos/financas.js', () => ({ financas: { facturaPdf } }));
const notificar = vi.fn();
vi.mock('@/util/notificacoes.js', () => ({ notificar }));

const FacturasDaEscola = (await import('@/components/facturas/FacturasDaEscola.vue')).default;
const JanelaNotaCredito = (await import('@/components/facturas/JanelaNotaCredito.vue')).default;
const abrir = async (dados = {}) => { resposta = { ...VAZIO, ...dados, totais: { ...VAZIO.totais, ...dados.totais } }; const w = mount(FacturasDaEscola, { attachTo: document.body }); await flushPromises(); return w; };
const naPagina = (s) => document.querySelector(s);
const escrever = async (s, v) => { const e = naPagina(s); e.value = v; e.dispatchEvent(new Event('input')); await flushPromises(); };
const carregar = async (s) => { naPagina(s).click(); await flushPromises(); };
const enviar = async (s) => { naPagina(s).dispatchEvent(new Event('submit')); await flushPromises(); };
beforeEach(() => vi.clearAllMocks());

describe('O ecrã das facturas', () => {
  it('sem nada por resolver, diz que está tudo em dia e quantas esperam', async () => {
    const w = await abrir({ totais: { aEspera: 3 } });
    expect(w.find('[data-tudo-em-dia]').text()).toContain('3 esperam ainda pela resposta da AGT');
    for (const s of ['recusadas', 'atrasadas', 'penalizacao', 'por-facturar', 'paragem']) expect(w.find(`[data-${s}]`).exists(), s).toBe(false);
    expect(w.find('[data-notas-credito]').text()).toContain('Ainda não há nenhuma');
  });

  it('uma recusada explica-se em português, com a resposta da AGT à parte, e emite-se outra com o NIF certo', async () => {
    const w = await abrir({ totais: { rejeitados: 1 }, rejeitados: [RECUSADA] });
    expect(w.find('[data-tudo-em-dia]').exists()).toBe(false);
    expect(w.find('[data-recusadas]').text()).toMatch(/FR FRA1\/1.*João Exemplo.*não aceitou o NIF/s);
    expect(w.find('[data-recusadas] details').text()).toContain('E11: NIF desconhecido');
    await w.find('[data-recusadas] button.btn-primary').trigger('click');
    await flushPromises();
    // O erro era do NIF: a escolha já vem em «Outro NIF», e sem ele não se emite
    expect(naPagina('#sb-outro').checked).toBe(true);
    expect(naPagina('[data-substituir] button[type=submit]').disabled).toBe(true);
    await escrever('[data-substituir] input[aria-label="NIF certo"]', ' 5000000078 ');
    resposta = VAZIO;
    await enviar('[data-substituir]');
    expect(recurso.substituir.mock.calls).toEqual([['d1', { nif: '5000000078' }, undefined, { fila: false }]]);
    expect(naPagina('[data-substituir]')).toBeNull();
    expect(notificar.mock.calls.flat()).toContain('Saiu a FR FRA1/2 no lugar da FR FRA1/1.');
    expect(w.find('[data-tudo-em-dia]').exists()).toBe(true); // a lista foi pedida outra vez
  });

  it('pode sair com o mesmo NIF ou sem nenhum; se a API recusar, a janela fica aberta e diz porquê', async () => {
    const w = await abrir({ totais: { rejeitados: 1 }, rejeitados: [{ ...RECUSADA, accao: 'equipa' }] });
    await w.find('[aria-label^="Emitir outra"]').trigger('click');
    await flushPromises();
    recurso.substituir.mockRejectedValueOnce(new Error('A emissão está parada.'));
    await enviar('[data-substituir]');
    expect(naPagina('[data-substituir]').textContent).toContain('A emissão está parada.');
    await carregar('#sb-nenhum');
    await enviar('[data-substituir]');
    expect(recurso.substituir.mock.calls.map((c) => c[1])).toEqual([{}, { nif: null }]);
  });

  it('numa nota de crédito recusada muda-se o motivo, e não o NIF', async () => {
    const w = await abrir({ totais: { rejeitados: 1 }, rejeitados: [{ ...NOTA, estado: 'rejeitado', accao: 'equipa', explicacao: 'x', erros: [] }] });
    await w.find('[aria-label^="Emitir outra"]').trigger('click');
    await flushPromises();
    expect(naPagina('#sb-mesmo')).toBeNull();
    expect(naPagina('#sb-motivo').value).toBe('Engano');
    await escrever('#sb-motivo', 'Outro motivo');
    await enviar('[data-substituir]');
    expect(recurso.substituir.mock.calls[0].slice(0, 2)).toEqual(['n1', { motivo: 'Outro motivo' }]);
  });

  it('uma paragem diz a quem cabe, e enquanto durar não se emite outra que ia ter o mesmo fim', async () => {
    const w = await abrir({ paragens: [{ id: 'p1', motivo: 'chave', codigo: 'E40', inicio: '2027-02-05T08:00:00Z', resolve: 'escola', serie: null },
      { id: 'p2', motivo: 'serie', codigo: 'E33', inicio: '2027-02-05T08:00:00Z', resolve: 'equipa', serie: 'FRA1' }], rejeitados: [{ ...RECUSADA, accao: 'paragem' }], totais: { rejeitados: 1 } });
    const [chave, serie] = w.findAll('[data-paragem]');
    expect([chave.classes(), chave.text()]).toEqual([expect.arrayContaining(['alert-danger']), expect.stringContaining('guarde-a de novo em Configuração › Dados fiscais')]);
    expect([serie.classes(), serie.text()]).toEqual([expect.arrayContaining(['alert-warning']), expect.stringMatching(/equipa do PJschool.*Série FRA1/)]);
    expect(w.find('[aria-label^="Emitir outra"]').attributes('disabled')).toBeDefined();
  });

  it('mostra há quanto tempo esperam, as notas de crédito em PDF e os pagamentos sem factura', async () => {
    const espera = (id, horas, grave) => ({ ...DOC, id, numero: `FR FRA1/${id}`, estado: 'por_enviar', horas, grave });
    const w = await abrir({ totais: { atrasados: 60, porFacturar: 1, valorPorFacturar: 1650 }, atrasados: [espera('8', 13, true), espera('9', 3, false)], notasCredito: [NOTA, { ...NOTA, id: 'n2', estado: 'por_assinar' }],
      porFacturar: [{ pagamentoId: 'p1', recibo: '9/2027', data: '2027-02-01', total: 1650, motivos: ['multa'], alunoId: 'a7', alunoNome: 'Ana Exemplo' }] });
    expect(w.find('[data-atrasadas]').findAll('.badge').map((b) => [b.text(), b.classes('text-bg-danger')])).toEqual([['13 horas', true], ['3 horas', false]]);
    expect(w.find('[data-atrasadas]').text()).toContain('Mostram-se 2 de 60.');
    const pdf = w.findAll('[data-notas-credito] button');
    expect(pdf).toHaveLength(1); // a que está por assinar ainda não se imprime
    await pdf[0].trigger('click');
    expect(facturaPdf.mock.calls).toEqual([['n1', 'nota-credito-NC-NCA1-1.pdf', undefined, { formato: 'a4' }]]);
    expect(w.find('[data-por-facturar]').text()).toMatch(/Pagamentos sem factura \(1, 1\s650,00\sKz\).*tem multa por atraso/s);
    await w.find('[data-por-facturar] button').trigger('click');
    expect(w.emitted('aluno')).toEqual([['a7']]);
  });
});

describe('Devolver parte de uma factura', () => {
  const janela = async () => { const w = mount(JanelaNotaCredito, { props: { facturaId: 'd1' }, attachTo: document.body }); await flushPromises(); return w; };
  const botao = () => naPagina('[data-nota-credito] button[type=submit]');

  it('só aceita o que falta devolver, com motivo, e manda só as linhas preenchidas', async () => {
    const w = await janela();
    expect(naPagina('#nc-ajuda-1').textContent).toMatch(/ainda se pode devolver 1\s000,00/);
    expect(naPagina('#nc-2').disabled).toBe(true);
    await escrever('#nc-motivo', 'Desistiu');
    expect(botao().disabled).toBe(true); // falta o valor
    await escrever('#nc-1', '1000,01');
    expect([botao().disabled, naPagina('#nc-ajuda-1').textContent]).toEqual([true, expect.stringMatching(/No máximo/)]);
    await escrever('#nc-1', 'abc');
    expect(botao().disabled).toBe(true);
    await escrever('#nc-1', '1 000,00');
    expect(botao().textContent).toMatch(/1\s000,00/);
    await enviar('[data-nota-credito]');
    expect(recurso.passarNotaDeCredito.mock.calls).toEqual([['d1', { motivo: 'Desistiu', linhas: [{ ordem: 1, valor: 1000 }] }, undefined, { fila: false }]]);
    expect(w.emitted('passada')).toEqual([[{ id: 'n9', numero: 'NC NCA1/9' }]]);
  });

  it('recusada pela API, fica aberta com o que se escreveu', async () => {
    const w = await janela();
    await escrever('#nc-1', '10');
    await escrever('#nc-motivo', 'Desistiu');
    recurso.passarNotaDeCredito.mockRejectedValueOnce(new Error('As notas de crédito não podem devolver mais.'));
    await enviar('[data-nota-credito]');
    expect(naPagina('[data-nota-credito]').textContent).toContain('não podem devolver mais');
    expect([naPagina('#nc-1').value, w.emitted('passada')]).toEqual(['10', undefined]);
  });
});

describe('Onde o director encontra as facturas', () => {
  const montarCom = async (perfil, facturacaoElectronica) => {
    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useAutenticacao } = await import('@/stores/autenticacao.js');
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil, nome: 'Xavier', turmasDirigidas: [] };
    const { api } = await import('@/api/cliente.js');
    vi.spyOn(api, 'get').mockImplementation(async (url) => (url === '/escola' ? { facturacaoElectronica } : url.includes('inicio') ? { anoLectivo: { designacao: '2026/2027' }, turmas: [], totais: {}, financas: null,
      pendencias: { pedidosDocumentos: { pendentes: 0, prontos: 0 }, facturas: { rejeitados: 2, atrasados: 1, paragens: 0 } } } : {}));
    const { createRouter, createMemoryHistory } = await import('vue-router');
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', name: 'inicio', component: { template: '<i/>' } }, { path: '/:nome', name: 'pagamentos', component: { template: '<i/>' } }] });
    return { router, global: { plugins: [router], stubs: { FinancasAluno: true, ResumoFinanceiro: true, Precario: true, InicioPedagogico: true, InicioAdministrativo: true, TransicaoClasses: true, QuadroHonra: true, RouterLink: RouterLinkStub } } };
  };
  afterEach(() => vi.restoreAllMocks());

  it('em Pagamentos há um separador «Facturas», só para o director e só com o módulo ligado', async () => {
    resposta = VAZIO;
    const FinancasView = (await import('@/views/FinancasView.vue')).default;
    for (const [perfil, ligada, esperado] of [['director', true, true], ['director', false, false], ['subdirector_administrativo', true, false]]) {
      const { router, global } = await montarCom(perfil, ligada);
      await router.push('/pagamentos?separador=facturas');
      const w = mount(FinancasView, { global });
      await flushPromises();
      expect([w.text().includes('Facturas'), w.find('[data-tudo-em-dia]').exists()], `${perfil} ${ligada}`).toEqual([esperado, esperado]);
      w.unmount();
    }
  });

  it('no início, «Precisa de atenção» leva ao mesmo sítio', async () => {
    const InicioEscola = (await import('@/components/InicioEscola.vue')).default;
    const { global } = await montarCom('director', true);
    const w = mount(InicioEscola, { global });
    await flushPromises();
    const item = w.findAllComponents(RouterLinkStub).find((l) => l.text().includes('Facturas por resolver na AGT'));
    expect(item.text()).toContain('2 recusadas · 1 há mais de 12 horas sem resposta.');
    expect(item.props('to')).toEqual({ name: 'pagamentos', query: { separador: 'facturas' } });
  });
});
