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

  it('grava o que o director escreveu, sem ficar na fila de quem está sem rede', async () => {
    const w = await abrir();
    await w.find('#f-nif').setValue('5000000001');
    await w.find('#f-nome').setValue(DADOS.nomeFiscal);
    await w.find('#f-morada').setValue(DADOS.moradaFiscal);
    await w.find('#f-regime').setValue('exclusao');
    await w.find('[data-dados-fiscais]').trigger('submit');
    await flushPromises();
    expect(recurso.gravarDadosFiscais).toHaveBeenCalledWith({ nif: '5000000001', nomeFiscal: DADOS.nomeFiscal, moradaFiscal: DADOS.moradaFiscal,
      regimeIva: 'exclusao', codigoActividade: '', adesaoAgtEm: '', modo: 'factura_recibo' }, undefined, { fila: false });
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
