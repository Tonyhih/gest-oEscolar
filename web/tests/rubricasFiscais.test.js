import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

// Configuração › Dados fiscais › Rubricas e IVA (facturação electrónica, entrega 2)
const ENSINO = { tipoOperacao: 'SE', tratamentoIva: 'isento_ensino' };
const ISENTO = { taxa: 0, codigoIsencao: 'M21', mencao: 'Isento nos termos da alínea l) do n.º 1 do artigo 12.º do CIVA' };
const base = { valor: 1500, classe: null, anoLectivo: '2026/2027', fiscalidade: null, sugestao: null, naFactura: null };
const PROPINA = { ...base, id: 'p', nome: 'Propina', tipo: 'propina', sugestao: ENSINO };
const UNIFORME = { ...base, id: 'u', nome: 'Uniforme', tipo: 'outro' };
const MATRICULA = { ...base, id: 'm', nome: 'Matrícula', tipo: 'emolumento', fiscalidade: ENSINO, naFactura: ISENTO };
let resposta;
const recurso = {
  rubricas: vi.fn(async () => structuredClone(resposta)),
  gravarRubricas: vi.fn(async ({ rubricas }) => ({ regimeIva: 'geral', rubricas: resposta.rubricas.map((r) => {
    const g = rubricas.find((x) => x.id === r.id);
    return g ? { ...r, sugestao: null, fiscalidade: { tipoOperacao: g.tipoOperacao, tratamentoIva: g.tratamentoIva }, naFactura: { taxa: 14, codigoIsencao: null, mencao: null } } : r;
  }) })),
};
vi.mock('@/api/recursos/facturacao.js', () => ({ facturacao: recurso }));
vi.mock('@/util/notificacoes.js', () => ({ notificar: vi.fn() }));
const RubricasFiscais = (await import('@/views/configuracao/RubricasFiscais.vue')).default;
const abrir = async (props = { regime: 'geral' }) => { const w = mount(RubricasFiscais, { props }); await flushPromises(); return w; };
const linha = (w, nome) => w.find(`[data-rubrica="${nome}"]`);

beforeEach(() => {
  vi.clearAllMocks();
  resposta = { regimeIva: 'geral', rubricas: [MATRICULA, PROPINA, UNIFORME] };
});

describe('Rubricas e IVA', () => {
  it('mostra o que vai na factura, a sugestão por confirmar e o que falta escolher', async () => {
    const w = await abrir();
    expect(linha(w, 'Matrícula').text()).toContain('artigo 12.º do CIVA (M21)');
    expect(linha(w, 'Propina').text()).toContain('Sugestão por confirmar');
    expect(linha(w, 'Propina').find('select').element.value).toBe('SE|isento_ensino');
    expect(linha(w, 'Uniforme').text()).toContain('Por escolher');
    expect(linha(w, 'Uniforme').find('select').element.value).toBe('');
    expect(w.text()).toContain('1 rubrica por escolher.');
    expect(w.find('button[type=submit]').text()).toBe('Confirmar e gravar (1)');
  });

  it('grava só as sugestões e as escolhas novas, sem ficar na fila de quem está sem rede', async () => {
    const w = await abrir();
    await linha(w, 'Uniforme').find('select').setValue('TB|taxa_normal');
    expect(linha(w, 'Uniforme').text()).toContain('Por gravar');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(recurso.gravarRubricas).toHaveBeenCalledWith({ rubricas: [{ id: 'p', ...ENSINO },
      { id: 'u', tipoOperacao: 'TB', tratamentoIva: 'taxa_normal' }] }, undefined, { fila: false });
    expect(linha(w, 'Uniforme').text()).toContain('IVA de 14%');
    expect(w.emitted('gravado')).toHaveLength(1);
    expect(w.find('button[type=submit]').attributes('disabled')).toBeDefined();
  });

  it('se a API recusar, a escolha fica no ecrã e nada é dado como gravado', async () => {
    recurso.gravarRubricas.mockRejectedValueOnce(new Error('Esta isenção não serve.'));
    const w = await abrir();
    await linha(w, 'Uniforme').find('select').setValue('SG|taxa_normal');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(w.text()).toContain('Esta isenção não serve.');
    expect(linha(w, 'Uniforme').find('select').element.value).toBe('SG|taxa_normal');
    expect(w.emitted('gravado')).toBeUndefined();
  });

  it('mudar o regime volta a pedir as rubricas sem perder o que está por gravar', async () => {
    const w = await abrir();
    await linha(w, 'Uniforme').find('select').setValue('TB|taxa_normal');
    await w.setProps({ regime: 'exclusao' });
    await flushPromises();
    expect(recurso.rubricas).toHaveBeenCalledTimes(2);
    expect(linha(w, 'Uniforme').find('select').element.value).toBe('TB|taxa_normal');
  });

  it('sem rubricas, diz onde se criam', async () => {
    resposta = { regimeIva: null, rubricas: [] };
    expect((await abrir()).text()).toContain('Pagamentos › Preçário');
  });
});

describe('As escolhas do ecrã', () => {
  it('são as combinações que a API aceita', async () => {
    const { FISCALIDADES, chaveFiscalidade } = await import('@/util/facturacao.js');
    const { FiscalidadeRubrica } = await import('../../api/src/dominio/facturacao/FiscalidadeRubrica.js');
    const aceites = FiscalidadeRubrica.TIPOS_OPERACAO.flatMap((tipoOperacao) => FiscalidadeRubrica.TRATAMENTOS
      .map((tratamentoIva) => ({ tipoOperacao, tratamentoIva })).filter((f) => { try { return new FiscalidadeRubrica(f); } catch { return false; } }));
    expect(FISCALIDADES.map(chaveFiscalidade).sort()).toEqual(aceites.map(chaveFiscalidade).sort());
  });
});
