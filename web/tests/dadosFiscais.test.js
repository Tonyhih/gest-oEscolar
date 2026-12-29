import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

// Configuração › Dados fiscais (facturação electrónica, entrega 1): só o director de uma escola com o módulo ligado.
// Todos os NIF são inventados.
const DADOS = { nif: '5000000001', nomeFiscal: 'Colégio Fictício, Lda', moradaFiscal: 'Rua Inventada, 1', regimeIva: 'geral',
  codigoActividade: null, adesaoAgtEm: null, modo: 'factura_recibo', ambiente: 'simulado' };
const SEDE = { id: 's1', nome: 'Sede', morada: 'Rua Inventada, 1', codigoAgt: null, activo: true };
let resposta;
const recurso = {
  dadosFiscais: vi.fn(async () => structuredClone(resposta)),
  gravarDadosFiscais: vi.fn(async (d) => ({ ...structuredClone(resposta), dados: { ...DADOS, ...d } })),
  criarEstabelecimento: vi.fn(async (d) => ({ id: 's2', activo: true, ...d })),
  actualizarEstabelecimento: vi.fn(async (id, d) => ({ ...SEDE, id, ...d })),
  rubricas: vi.fn(async () => ({ regimeIva: null, rubricas: [] })),
};
vi.mock('@/api/recursos/facturacao.js', () => ({ facturacao: recurso }));
const obterEscola = vi.fn();
vi.mock('@/api/recursos/escola.js', () => ({ escola: { obter: obterEscola } }));
vi.mock('@/util/notificacoes.js', () => ({ notificar: vi.fn() }));
let perfil = 'director';
vi.mock('@/stores/autenticacao.js', () => ({ useAutenticacao: () => ({ perfil, pedagogica: perfil === 'director', administrativa: true }) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }), createRouter: vi.fn(), createWebHashHistory: vi.fn() }));

const DadosFiscais = (await import('@/views/configuracao/DadosFiscais.vue')).default;
const ConfiguracaoView = (await import('@/views/configuracao/ConfiguracaoView.vue')).default;
const abrir = async () => { const w = mount(DadosFiscais); await flushPromises(); return w; };

beforeEach(() => {
  vi.clearAllMocks();
  resposta = { dados: null, estabelecimentos: [], emFalta: ['dados_fiscais', 'estabelecimento'] };
});

describe('Dados fiscais', () => {
  it('avisa que ainda não emite facturas e mostra o que falta', async () => {
    const w = await abrir();
    expect(w.text()).toContain('ainda não emite facturas');
    expect(w.find('[data-em-falta]').text()).toContain('Registar pelo menos um estabelecimento activo.');
    expect(w.find('#f-regime').element.value).toBe('');
  });

  it('mostra a última verificação das facturas e, com alterações, o que foi e que a emissão está parada', async () => {
    expect((await abrir()).find('[data-verificacao]').exists()).toBe(false);
    resposta.verificacao = { verificadaEm: '2027-02-05T02:00:00Z', documentos: 12, integra: true, totalProblemas: 0, problemas: [] };
    expect((await abrir()).find('[data-verificacao]').text()).toMatch(/^Facturas verificadas a .*2027.*: 12, sem alterações\.$/);
    const p = (tipo, de, ate = de) => ({ tipo, serie: 'FRA1', de, ate });
    resposta.verificacao = { ...resposta.verificacao, integra: false, totalProblemas: 5, problemas: [p('alterado', 3), p('ligacao', 4), p('em_falta', 6, 8), p('refeito', 9), p('a_mais', 20)] };
    const aviso = (await abrir()).find('[data-verificacao]');
    expect(aviso.attributes('role')).toBe('alert');
    expect(aviso.text()).toContain('a emissão está parada');
    expect(aviso.text()).toContain('encontrou 5 problemas');
    expect(aviso.findAll('li').map((l) => l.text())).toEqual(['FRA1/3: o conteúdo foi alterado depois de emitida.', 'FRA1/4: a factura que vem antes desta foi trocada.',
      'FRA1/6 a 8: faltam estas facturas.', 'FRA1/9: não é a mesma factura que a verificação anterior viu.', 'FRA1/20: a série não deu este número.']);
  });

  it('grava o que o director escreveu, sem ficar na fila de quem está sem rede', async () => {
    const w = await abrir();
    await w.find('#f-nif').setValue('5000000001');
    await w.find('#f-nome').setValue(DADOS.nomeFiscal);
    await w.find('#f-morada').setValue(DADOS.moradaFiscal);
    await w.find('#f-regime').setValue('exclusao');
    await w.find('[data-dados-fiscais]').trigger('submit');
    await flushPromises();
    expect(recurso.gravarDadosFiscais).toHaveBeenCalledWith({ nif: '5000000001', nomeFiscal: DADOS.nomeFiscal, moradaFiscal: DADOS.moradaFiscal,
      regimeIva: 'exclusao', codigoActividade: '', adesaoAgtEm: '', modo: 'factura_recibo',
      regras: { multaIva: 'segue_servico', adiantados: 'factura_adiantamento', papelData: 'registo', recusaComprador: 'mantem', cabindaTaxaBens: 1, cabindaServicos: 'nacional', restauracaoCondicoes: [] } },
    undefined, { fila: false });
  });

  it('as regras por confirmar mudam-se com as que a escola já tinha; as de Cabinda só aparecem lá, e as das refeições só no regime geral', async () => {
    resposta = { dados: { ...DADOS, regras: { multaIva: 'taxa_normal', adiantados: 'factura_adiantamento', papelData: 'registo', recusaComprador: 'mantem', cabindaTaxaBens: 2, cabindaServicos: 'nacional', restauracaoCondicoes: ['imoveis'] } },
      estabelecimentos: [], emFalta: [] };
    let w = await abrir();
    expect(w.find('#f-regra-multaIva').element.value).toBe('taxa_normal');
    expect(w.find('#f-regra-cabindaTaxaBens').exists()).toBe(false);
    expect(w.findAll('[data-condicoes] input').map((i) => i.element.checked)).toEqual([true, false, false, false]);
    await w.find('#f-regime').setValue('simplificado');
    expect(w.find('[data-condicoes]').exists()).toBe(false);
    resposta.emCabinda = true;
    w = await abrir();
    expect(w.find('#f-regra-cabindaTaxaBens').element.value).toBe('2');
    await w.find('#f-regra-cabindaTaxaBens').setValue('1');
    await w.find('#f-condicao-veiculos').setValue(true);
    await w.find('[data-dados-fiscais]').trigger('submit');
    await flushPromises();
    expect(recurso.gravarDadosFiscais.mock.calls[0][0].regras).toMatchObject({ multaIva: 'taxa_normal', cabindaTaxaBens: 1, restauracaoCondicoes: ['imoveis', 'veiculos'] });
  });

  it('gravar um estabelecimento não apaga o que está por gravar nos dados fiscais', async () => {
    resposta = { dados: DADOS, estabelecimentos: [SEDE], emFalta: ['codigo_estabelecimento'] };
    const w = await abrir();
    await w.find('#f-nome').setValue('Nome por gravar');
    await w.findAll('[data-estabelecimentos] tbody button')[0].trigger('click');
    expect(w.find('#est-nome').element.value).toBe('Sede');
    await w.find('#est-codigo').setValue('1');
    resposta = { dados: DADOS, estabelecimentos: [{ ...SEDE, codigoAgt: '1' }], emFalta: [] };
    await w.find('[data-estabelecimentos] form').trigger('submit');
    await flushPromises();
    expect(recurso.actualizarEstabelecimento).toHaveBeenCalledWith('s1', { nome: 'Sede', morada: SEDE.morada, codigoAgt: '1' }, { fila: false });
    expect(w.find('#f-nome').element.value).toBe('Nome por gravar');
    expect(w.find('[data-em-falta]').exists()).toBe(false);
  });

  it('deixa de usar um estabelecimento', async () => {
    resposta = { dados: DADOS, estabelecimentos: [SEDE], emFalta: [] };
    const w = await abrir();
    await w.findAll('[data-estabelecimentos] tbody button')[1].trigger('click');
    await flushPromises();
    expect(recurso.actualizarEstabelecimento).toHaveBeenCalledWith('s1', { activo: false }, { fila: false });
  });
});

describe('O separador na Configuração', () => {
  const separadores = async (quem, facturacaoElectronica) => {
    perfil = quem;
    obterEscola.mockResolvedValue({ facturacaoElectronica });
    const nomes = ['AnosLectivos', 'ClassesEscola', 'CursosDisciplinas', 'PlanosCurriculares', 'DadosEscola', 'CargaHoraria', 'AutorizacaoTurmas', 'TurmasView', 'DadosFiscais'];
    const w = mount(ConfiguracaoView, { global: { stubs: Object.fromEntries(nomes.map((n) => [n, true])) } });
    await flushPromises();
    return w.findAll('[role=tab]').map((t) => t.text());
  };

  it('só aparece ao director e com o módulo ligado', async () => {
    expect(await separadores('director', true)).toContain('Dados fiscais');
    expect(await separadores('director', false)).not.toContain('Dados fiscais');
    expect(await separadores('subdirector_administrativo', true)).not.toContain('Dados fiscais');
  });
});
