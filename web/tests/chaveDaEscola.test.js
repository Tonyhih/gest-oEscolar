import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

// Configuração › Dados fiscais › Chave da escola (facturação electrónica, entrega 7). A chave aqui é só um texto qualquer.
const DADOS = { nif: '5000000001', nomeFiscal: 'Colégio Fictício, Lda', moradaFiscal: 'Rua Inventada, 1', regimeIva: 'geral', codigoActividade: '85200', adesaoAgtEm: '2027-01-02', modo: 'factura_recibo', ambiente: 'testes' };
const GUARDADA = { impressaoDigital: 'abcdef0123456789'.repeat(4), inicio: '2027-02-05T09:30:00Z', registadaPor: 'Ana Fictícia' };
let resposta;
const recurso = {
  dadosFiscais: vi.fn(async () => structuredClone(resposta)),
  rubricas: vi.fn(async () => ({ regimeIva: null, rubricas: [] })),
  guardarChave: vi.fn(async () => ({ ...structuredClone(resposta), emFalta: [], chave: { podeGuardar: true, emVigor: GUARDADA } })),
};
vi.mock('@/api/recursos/facturacao.js', () => ({ facturacao: recurso }));
vi.mock('@/util/notificacoes.js', () => ({ notificar: vi.fn() }));

const DadosFiscais = (await import('@/views/configuracao/DadosFiscais.vue')).default;
const abrir = async (chave) => {
  resposta = { dados: DADOS, estabelecimentos: [], emFalta: ['chave'], ...(chave ? { chave } : {}) };
  const w = mount(DadosFiscais);
  await flushPromises();
  return w;
};
const cartao = (w) => w.find('[data-chave]');
async function colar(w, texto) {
  await cartao(w).find('button').trigger('click');
  await w.find('#chave-texto').setValue(texto);
  await cartao(w).find('form').trigger('submit');
  await flushPromises();
}

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => vi.unstubAllGlobals());

describe('Chave da escola', () => {
  it('sem dados fiscais não aparece; em ensaio diz que não é precisa e não deixa colar nada', async () => {
    resposta = { dados: null, estabelecimentos: [], emFalta: ['dados_fiscais'] };
    const vazio = mount(DadosFiscais);
    await flushPromises();
    expect(cartao(vazio).exists()).toBe(false);
    const w = await abrir();
    expect(cartao(w).text()).toContain('em ensaio não é precisa');
    expect(cartao(w).findAll('button, textarea')).toHaveLength(0);
  });

  it('guarda-a sem a deixar no telemóvel nem no ecrã, e mostra só quem, quando e a identificação', async () => {
    const w = await abrir({ podeGuardar: true, emVigor: null });
    expect(w.find('[data-em-falta]').text()).toContain('Guardar a chave que a AGT deu à escola.');
    await w.find('#f-nome').setValue('Nome por gravar');
    await colar(w, 'TEXTO-DA-CHAVE');
    expect(confirm).not.toHaveBeenCalled();
    expect(recurso.guardarChave).toHaveBeenCalledWith({ chave: 'TEXTO-DA-CHAVE' }, undefined, { fila: false });
    expect(w.find('#chave-texto').exists()).toBe(false);
    expect(w.html()).not.toContain('TEXTO-DA-CHAVE');
    expect(w.find('[data-chave-guardada]').text()).toMatch(/Guardada.*05\/02\/2027.*por Ana Fictícia.*Identificação: abcdef01$/s);
    expect(w.find('[data-em-falta]').exists()).toBe(false);
    expect(w.find('#f-nome').element.value).toBe('Nome por gravar');
    await cartao(w).find('button').trigger('click');
    expect(w.find('#chave-texto').element.value).toBe('');
  });

  it('trocar pede confirmação, e cancelar apaga o que se colou', async () => {
    const w = await abrir({ podeGuardar: true, emVigor: GUARDADA });
    expect(cartao(w).find('button').text()).toBe('Trocar a chave');
    confirm.mockReturnValueOnce(false);
    await colar(w, 'NOVA');
    expect(confirm.mock.calls[0][0]).toContain('deixa de servir');
    expect(recurso.guardarChave).not.toHaveBeenCalled();
    await cartao(w).findAll('form button')[1].trigger('click');
    await colar(w, 'OUTRA');
    expect(recurso.guardarChave).toHaveBeenCalledWith({ chave: 'OUTRA' }, undefined, { fila: false });
  });

  it('se a API a recusar, diz porquê e deixa corrigir', async () => {
    const w = await abrir({ podeGuardar: true, emVigor: null });
    recurso.guardarChave.mockRejectedValueOnce(Object.assign(new Error('Colou a chave pública.'), { codigo: 'REGRA' }));
    await colar(w, 'PUBLICA');
    expect(cartao(w).find('[role=alert]').text()).toContain('Colou a chave pública.');
    expect(w.find('#chave-texto').element.value).toBe('PUBLICA');
  });

  it('sem o cofre preparado no servidor, avisa e não deixa colar', async () => {
    const w = await abrir({ podeGuardar: false, emVigor: null });
    expect(w.find('[data-chave-por-preparar]').text()).toContain('ainda não está preparado');
    expect(cartao(w).findAll('button, textarea')).toHaveLength(0);
  });

  it('a verificação diz quando a assinatura não corresponde', async () => {
    const { textoProblema } = await import('@/util/facturacao.js');
    expect(textoProblema({ tipo: 'assinatura', serie: 'FRA1', de: 3, ate: 3 })).toBe('FRA1/3: a assinatura não corresponde à factura.');
  });
});
