import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

// RF122: as páginas da ligação à PJ Facturação. O que elas mostram e pedem; as regras estão nos testes da API.
const falsos = vi.hoisted(() => ({ estado: vi.fn(), ligar: vi.fn(), escolherEstabelecimento: vi.fn(), desligar: vi.fn(), tentar: vi.fn(), aviso: vi.fn(), documentoPdf: vi.fn(), documentoPdfPortal: vi.fn(), interruptor: vi.fn() }));
const financas = vi.hoisted(() => ({ fichaDoAluno: vi.fn(), rubricas: vi.fn(async () => []), registarPagamento: vi.fn(), reciboPdf: vi.fn(async () => {}) }));
const plataforma = vi.hoisted(() => ({ escolas: vi.fn() }));
vi.mock('@/api/recursos/facturacao.js', () => ({ facturacao: falsos }));
vi.mock('@/api/recursos/financas.js', () => ({ financas }));
vi.mock('@/api/recursos/plataforma.js', () => ({ plataforma }));
vi.mock('@/util/notificacoes.js', () => ({ notificar: vi.fn() }));
vi.mock('@/offline/porEnviar.js', async () => { const { ref } = await import('vue'); return { usePorEnviar: () => ({ itens: ref([]), actualizar: async () => {} }) }; });

const { useAutenticacao } = await import('@/stores/autenticacao.js');
const FacturacaoView = (await import('@/views/FacturacaoView.vue')).default;
const EscolasView = (await import('@/views/EscolasView.vue')).default;
const AvisoFacturacao = (await import('@/components/AvisoFacturacao.vue')).default;
const FacturasDoPagamento = (await import('@/components/FacturasDoPagamento.vue')).default;
const FinancasAluno = (await import('@/components/FinancasAluno.vue')).default;
const { gruposMenu } = await import('@/util/menu.js');
const { painelDe } = await import('@/util/paineisAntigos.js');

const abrir = async (Componente, props = {}) => {
  const w = mount(Componente, { props, global: { stubs: { RouterLink: { props: ['to'], template: '<a :data-para="to.name"><slot /></a>' }, EscolherLocal: true, LogotipoEscola: true, ReciboProvisorio: true } } });
  await flushPromises();
  return w;
};
const pagina = (resto = {}) => ({ configurada: true, estado: 'ligada', ligadaEm: '2026-12-29T10:00:00Z', desligadaEm: null, empresa: { nome: 'Colégio de Ensaio', nif: '5000000009' },
  situacao: { podeFacturar: true, emFalta: [], rubricasSemIva: 0, ensaio: true }, falha: null, estabelecimento: { id: 'l1', nome: 'Sede' }, estabelecimentos: [{ id: 'l1', nome: 'Sede', pronto: true }],
  conferencia: { dia: '2026-12-28', documentos: 12, emFalta: [] }, espera: { porEnviar: 0, atrasados: 0, itens: [] }, ...resto });
const entrar = (perfil, { facturacao = true } = {}) => {
  const painel = painelDe({ perfil });
  useAutenticacao().$patch({ token: 't', utilizador: { perfil, escola: { id: 'e', nome: 'Escola', ...(facturacao ? { facturacao } : {}) },
    painel: facturacao && perfil === 'director' ? { ...painel, paginas: [...painel.paginas, 'facturacao'] } : painel } });
};

beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks(); vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Menu', () => {
  it('«Facturação» só aparece quando a sessão a traz', () => {
    const { paginas, vista } = painelDe({ perfil: 'director' });
    const itens = (painel) => gruposMenu('director', { painel }).flatMap((g) => g.itens.map((i) => i.texto));
    expect(itens({ vista, paginas })).not.toContain('Facturação');
    expect(itens({ vista, paginas: [...paginas, 'facturacao'] })).toContain('Facturação');
  });
});

describe('A página do director', () => {
  it('por ligar, explica os três passos e liga com o código', async () => {
    falsos.estado.mockResolvedValue(pagina({ estado: 'por_ligar', empresa: null, situacao: null, estabelecimento: null, estabelecimentos: [], conferencia: null }));
    falsos.ligar.mockResolvedValue(pagina());
    const w = await abrir(FacturacaoView);
    expect(w.findAll('ol li')).toHaveLength(3);
    await w.find('#fc-codigo').setValue(' k7qf-2mxa ');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(falsos.ligar).toHaveBeenCalledWith({ codigo: 'k7qf-2mxa' }, undefined, { fila: false });
    expect(w.text()).toContain('Colégio de Ensaio');
    expect(w.text()).toContain('Facturas passadas em: Sede');
    expect(w.text()).toContain('não têm valor fiscal');
    expect(w.find('[data-conferencia]').text()).toContain('os 12 documentos dos dois programas são iguais');
  });

  it('um código que não serve mostra a mensagem e deixa tentar outra vez', async () => {
    falsos.estado.mockResolvedValue(pagina({ estado: 'por_ligar' }));
    falsos.ligar.mockRejectedValue(new Error('Este código não serve.'));
    const w = await abrir(FacturacaoView);
    await w.find('#fc-codigo').setValue('ZZZZ-9999');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(w.find('[role=alert]').text()).toContain('Este código não serve.');
    expect(w.find('#fc-codigo').element.value).toBe('ZZZZ-9999');
  });

  it('com várias lojas pede para escolher; sem configuração não deixa ligar', async () => {
    falsos.estado.mockResolvedValue(pagina({ estabelecimento: null, estabelecimentos: [{ id: 'l1', nome: 'Sede', pronto: true }, { id: 'l2', nome: 'Viana', pronto: false }] }));
    falsos.escolherEstabelecimento.mockResolvedValue(pagina());
    const w = await abrir(FacturacaoView);
    expect(w.text()).toContain('Viana (por preparar)');
    await w.find('#fc-loja').setValue('l2');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(falsos.escolherEstabelecimento).toHaveBeenCalledWith({ estabelecimento: 'l2' }, { fila: false });
    falsos.estado.mockResolvedValue(pagina({ configurada: false, estado: 'por_ligar' }));
    const outra = await abrir(FacturacaoView);
    expect(outra.find('form button').attributes('disabled')).toBeDefined();
  });

  it('mostra o que espera, há quanto tempo e porquê, e repete', async () => {
    falsos.estado.mockResolvedValue(pagina({ situacao: { podeFacturar: false, emFalta: ['a série da AGT'], rubricasSemIva: 2, ensaio: false }, espera: { porEnviar: 3, atrasados: 1, itens: [
      { id: 'p1', tipo: 'factura', recibo: '7/2026', valor: 5000, alunoId: 'a1', aluno: 'Graça Lukeny', desde: '2026-12-20T10:00:00Z', falha: 'Falta escolher o IVA de «Cartão».', atrasado: true },
      { id: 'p2', tipo: 'anulacao', recibo: '8/2026', valor: 100, alunoId: 'a2', aluno: 'Isabel Ndala', desde: '2026-12-29T10:00:00Z', falha: null, atrasado: false }] } }));
    falsos.tentar.mockResolvedValue(pagina());
    const w = await abrir(FacturacaoView);
    const linhas = w.findAll('tbody tr');
    expect(linhas[0].text()).toContain('Falta escolher o IVA de «Cartão».');
    expect(linhas[0].classes()).toContain('table-warning');
    expect(linhas[1].text()).toContain('Nota de crédito');
    for (const t of ['a série da AGT', '2 rubricas', '1 espera há mais de 3 dias', 'E mais 1.']) expect(w.text().replace(/\s+/g, ' ')).toContain(t);
    await w.findAll('button').find((b) => b.text() === 'Tentar agora').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('Nada à espera');
  });

  it('desligar pede confirmação', async () => {
    falsos.estado.mockResolvedValue(pagina());
    falsos.desligar.mockResolvedValue(pagina({ estado: 'desligada' }));
    const w = await abrir(FacturacaoView);
    confirm.mockReturnValueOnce(false);
    const botao = () => w.findAll('button').find((b) => b.text() === 'Desligar');
    await botao().trigger('click');
    expect(falsos.desligar).not.toHaveBeenCalled();
    await botao().trigger('click');
    await flushPromises();
    expect(w.text()).toContain('Os pagamentos registam-se sem factura');
  });
});

describe('O aviso a quem trata dos pagamentos', () => {
  it('só aparece se houver atrasos ou se a escola foi desligada lá', async () => {
    entrar('secretaria');
    falsos.aviso.mockResolvedValueOnce({ estado: 'ligada', porEnviar: 4, atrasados: 0 });
    expect((await abrir(AvisoFacturacao)).find('[data-aviso-facturacao]').exists()).toBe(false);
    falsos.aviso.mockRejectedValueOnce(new Error('sem rede'));
    expect((await abrir(AvisoFacturacao)).text()).toBe('');
    falsos.aviso.mockResolvedValueOnce({ estado: 'ligada', porEnviar: 4, atrasados: 2 });
    const w = await abrir(AvisoFacturacao);
    expect(w.text()).toContain('Há 2 pagamentos sem factura há mais de 3 dias');
    expect(w.text()).toContain('Fale com o director.');
    entrar('director');
    falsos.aviso.mockResolvedValueOnce({ estado: 'cortada', porEnviar: 1, atrasados: 0 });
    const d = await abrir(AvisoFacturacao);
    expect(d.text()).toContain('foi desligada na PJ Facturação');
    expect(d.find('a').attributes('data-para')).toBe('facturacao');
  });
});

describe('As facturas de um pagamento', () => {
  it('mostra o número, o tipo e o estado, e descarrega o PDF pelo caminho de quem vê', async () => {
    const pdf = vi.fn(async () => {});
    const w = await abrir(FacturasDoPagamento, { pdf, facturacao: { estado: 'anulado', falha: null, documentos: [{ id: 'd1', numero: 'FR ENSAIO27/126', tipo: 'FR', estado: 'anulado' }, { id: 'd2', numero: 'NC ENSAIO27/3', tipo: 'NC', estado: 'aceite' }] } });
    expect(w.text()).toContain('factura anulada');
    expect(w.text()).toContain('Factura-recibo · anulada');
    await w.findAll('button')[1].trigger('click');
    expect(pdf).toHaveBeenCalledWith('d2', 'NC-ENSAIO27-3.pdf');
  });

  it('um pagamento anulado antes de sair a factura não mostra nada', async () => {
    expect((await abrir(FacturasDoPagamento, { pdf: vi.fn(), facturacao: { estado: 'anulado', documentos: [] } })).find('[data-facturas]').exists()).toBe(false);
  });
});

describe('Receber um pagamento', () => {
  const recibo = (facturacao) => ({ id: 'p1', numeroTexto: '7/2026', valorTotal: 5000, dataPagamento: '2026-12-29', metodo: 'numerario', estado: 'valido', itens: [{ descricao: 'Propina', valor: 5000, multa: 0 }], ...(facturacao ? { facturacao } : {}) });
  const ficha = (pagamentos, cobrancas = []) => ({ aluno: { id: 'a1', nome: 'Graça' }, cobrancas, pagamentos, totais: { pendente: 0, emAtraso: 0, pago: 0 } });
  const devida = { id: 'c1', descricao: 'Propina', valor: 5000, vencimento: '2027-01-10', estado: 'pendente', emAtraso: false, multaPrevista: 0 };

  async function receber(depois) {
    vi.useFakeTimers();
    financas.fichaDoAluno.mockReset().mockResolvedValueOnce(ficha([], [devida]));
    for (const f of depois) financas.fichaDoAluno.mockResolvedValueOnce(f);
    financas.registarPagamento.mockResolvedValue(recibo());
    const w = await abrir(FinancasAluno, { alunoId: 'a1' });
    await w.find('#cb-c1').setValue(true);
    await w.find('form').trigger('submit');
    await flushPromises();
    return w;
  }

  it('a factura que vem a caminho aparece sozinha, sem se carregar em nada', async () => {
    entrar('secretaria');
    const w = await receber([ficha([recibo({ estado: 'a_espera', falha: null, documentos: [] })]),
      ficha([recibo({ estado: 'facturado', falha: null, documentos: [{ id: 'd1', numero: 'FR ENSAIO27/1', tipo: 'FR', estado: 'por_enviar' }] })])]);
    expect(w.text()).toContain('factura a caminho');
    await vi.advanceTimersByTimeAsync(2000);
    expect(w.text()).toContain('FR ENSAIO27/1');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(financas.fichaDoAluno).toHaveBeenCalledTimes(3);
  });

  it('numa escola sem facturação não muda nada: nem uma pergunta a mais', async () => {
    entrar('secretaria', { facturacao: false });
    const w = await receber([ficha([recibo()])]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(financas.fichaDoAluno).toHaveBeenCalledTimes(2);
    expect(w.find('[data-facturas]').exists()).toBe(false);
  });
});

describe('O interruptor, na administração da plataforma', () => {
  const escola = (resto = {}) => ({ id: 'e1', codigo: 'LDA-01', nome: 'Escola Um', provincia: 'Luanda', municipio: 'Luanda', ciclos: ['primario'], estado: 'activo', totalAlunos: 1, totalTurmas: 1, directorNome: 'D', ...resto });
  const editar = async (w) => { await w.findAll('button').find((b) => b.text() === 'Editar').trigger('click'); };

  it('só se vê quando o servidor tem a PJ Facturação, e pede confirmação', async () => {
    plataforma.escolas.mockResolvedValue({ dados: [escola()] });
    const sem = await abrir(EscolasView);
    await editar(sem);
    expect(sem.find('#ed-facturacao').exists()).toBe(false);
    plataforma.escolas.mockResolvedValueOnce({ dados: [escola({ facturacao: false })] }).mockResolvedValue({ dados: [escola({ facturacao: true })] });
    falsos.interruptor.mockResolvedValue({ id: 'e1', facturacao: true });
    const w = await abrir(EscolasView);
    await editar(w);
    await w.find('#ed-facturacao').trigger('click');
    await flushPromises();
    expect(confirm).toHaveBeenCalledOnce();
    expect(falsos.interruptor).toHaveBeenCalledWith('e1', { activa: true }, { fila: false });
    expect(w.find('#ed-facturacao').element.checked).toBe(true);
  });
});
