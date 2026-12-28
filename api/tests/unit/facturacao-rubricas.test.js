import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { DadosFiscais, FiscalidadeRubrica, RegrasFiscais } from '../../src/dominio/facturacao/index.js';
import { ListarRubricasFiscais, GravarRubricasFiscais } from '../../src/aplicacao/facturacao/index.js';
import { rubricas as esquema } from '../../src/validacao/facturacao.js';

// Facturação electrónica, entrega 2: o que cada rubrica é para a AGT e o IVA que leva. O isolamento entre escolas
// prova-se com a base de dados em tests/integracao/facturacao-rubricas.test.js.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1' };
const erro = async (f) => { try { await f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const de = (tipoOperacao, tratamentoIva) => new FiscalidadeRubrica({ tipoOperacao, tratamentoIva });

describe('FiscalidadeRubrica', () => {
  it.each([
    ['SE', 'isento_ensino', 0, 'M21', 'Isento nos termos da alínea l) do n.º 1 do artigo 12.º do CIVA'],
    ['TB', 'isento_livros', 0, 'M13', 'Isento nos termos da alínea d) do n.º 1 do artigo 12.º do CIVA'],
    ['STP', 'isento_transporte', 0, 'M17', 'Isento nos termos da alínea h) do n.º 1 do artigo 12.º do CIVA'],
    ['TB', 'taxa_normal', 14, null, null],
    ['SHS', 'taxa_normal', 14, null, null],
    ['SG', 'taxa_normal', 14, null, null],
  ])('no Regime Geral, %s com %s', (operacao, tratamento, taxa, codigoIsencao, mencao) => {
    expect(de(operacao, tratamento).impostoNo('geral')).toEqual({ taxa, codigoIsencao, mencao });
  });

  it('nos outros regimes, todas as linhas levam a menção do regime, sem taxa', () => {
    for (const f of [de('SE', 'isento_ensino'), de('TB', 'taxa_normal')]) {
      expect(f.impostoNo('simplificado')).toEqual({ taxa: 0, codigoIsencao: 'M00', mencao: 'IVA - Regime Simplificado' });
      expect(f.impostoNo('exclusao')).toEqual({ taxa: 0, codigoIsencao: 'M04', mencao: 'IVA - Regime de Exclusão' });
    }
    // Um regime novo em DadosFiscais tem de ser tratado aqui
    expect(DadosFiscais.REGIMES).toEqual(['geral', 'simplificado', 'exclusao']);
  });

  it('cada isenção só serve à sua operação; a taxa normal serve a todas', async () => {
    const aceites = FiscalidadeRubrica.TIPOS_OPERACAO.flatMap((o) => FiscalidadeRubrica.TRATAMENTOS.filter((t) => {
      try { return de(o, t); } catch (e) { expect(e.codigo).toBe('REGRA'); return false; }
    }).map((t) => `${o} ${t}`));
    expect(aceites).toEqual(['SE isento_ensino', 'SE taxa_normal', 'TB isento_livros', 'TB taxa_normal',
      'STP isento_transporte', 'STP taxa_normal', 'SHS taxa_normal', 'SHS taxa_restauracao', 'SG taxa_normal']);
    expect(await erro(() => de('XX', 'taxa_normal'))).toBeInstanceOf(TypeError);
    expect(await erro(() => de('SE', 'toString'))).toBeInstanceOf(TypeError);
  });

  it('as refeições só levam 7% com as quatro condições da lei confirmadas', () => {
    const f = de('SHS', 'taxa_restauracao');
    const com = (restauracaoCondicoes) => f.impostoNo('geral', { regras: new RegrasFiscais({ restauracaoCondicoes }) }).taxa;
    expect([f.impostoNo('geral').taxa, com(RegrasFiscais.CONDICOES.slice(1)), com(RegrasFiscais.CONDICOES)]).toEqual([14, 14, 7]);
    expect(f.impostoNo('simplificado', { regras: new RegrasFiscais({ restauracaoCondicoes: RegrasFiscais.CONDICOES }) }).codigoIsencao).toBe('M00');
  });

  it('sugere a taxa normal para o transporte e as refeições, pelo nome', () => {
    for (const nome of ['Transporte escolar', 'Carrinha da manhã', 'AUTOCARRO']) expect(FiscalidadeRubrica.sugerida('outro', nome).igual(de('STP', 'taxa_normal')), nome).toBe(true);
    for (const nome of ['Refeições', 'Almoço', 'Lanche', 'Cantina', 'Alimentação']) expect(FiscalidadeRubrica.sugerida('outro', nome).igual(de('SHS', 'taxa_normal')), nome).toBe(true);
    expect(FiscalidadeRubrica.sugerida('outro', 'Uniforme')).toBeNull();
  });

  it('sugere o ensino para propinas e emolumentos e nada para o resto', () => {
    expect(FiscalidadeRubrica.sugerida('propina').igual(de('SE', 'isento_ensino'))).toBe(true);
    expect(FiscalidadeRubrica.sugerida('emolumento').tratamentoIva).toBe('isento_ensino');
    expect(FiscalidadeRubrica.sugerida('outro')).toBeNull();
  });

  it('uma rubrica sem estes dados não pode ser facturada, mesmo que tenha sugestão', async () => {
    const linha = { nome: 'Propina 7.ª classe', tipo: 'propina', tipo_operacao: null, tratamento_iva: null };
    expect(await erro(() => FiscalidadeRubrica.paraFacturar(linha))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/«Propina 7\.ª classe» ainda não tem/) });
    expect(FiscalidadeRubrica.paraFacturar({ ...linha, tipo_operacao: 'SE', tratamento_iva: 'isento_ensino' }).tipoOperacao).toBe('SE');
  });

  it('depois de facturada, a rubrica mantém o nome', async () => {
    const mudar = (facturadaEm, nome) => () => FiscalidadeRubrica.exigirNomeLivre({ nome: 'Uniforme', facturada_em: facturadaEm }, nome);
    expect(await erro(mudar('2027-02-01', 'Bata'))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/crie outra/) });
    expect(mudar('2027-02-01', 'Uniforme')).not.toThrow();
    expect(mudar('2027-02-01', undefined)).not.toThrow();
    expect(mudar(null, 'Bata')).not.toThrow();
  });
});

describe('Validação do pedido', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const r = { id, tipoOperacao: 'SE', tratamentoIva: 'isento_ensino' };
  it('recusa listas vazias, códigos fora da lista e rubricas repetidas', () => {
    expect(esquema.safeParse({ rubricas: [r] }).success).toBe(true);
    for (const rubricas of [[], [{ ...r, tipoOperacao: 'SS' }], [{ ...r, tratamentoIva: 'M11' }], [{ id }], [r, { ...r, tratamentoIva: 'taxa_normal' }]]) {
      expect(esquema.safeParse({ rubricas }).success).toBe(false);
    }
  });
});

function facturacaoFalsa({ ligada = true, regime = 'geral', rubricas = [] } = {}) {
  const registo = { gravadas: [], auditoria: [] };
  const uow = {
    ligada: async () => ligada,
    dadosFiscais: async () => (regime ? { regime_iva: regime, nif: '5000000001', nome_fiscal: 'Colégio Fictício', morada_fiscal: 'Rua Inventada, 1' , modo: 'factura_recibo' } : null),
    emCabinda: async () => false,
    rubricasEmUso: async () => rubricas,
    rubricasParaAlterar: async (ids) => rubricas.filter((r) => ids.includes(r.id)),
    gravarFiscalidadeRubrica: async (id, escolaId, linha) => {
      registo.gravadas.push({ id, escolaId, ...linha });
      Object.assign(rubricas.find((r) => r.id === id), linha);
    },
  };
  const repositorio = {
    consultas: uow,
    emTransaccao: async (fn) => {
      const eventos = new EventosDaOperacao();
      await fn(uow, eventos);
      registo.auditoria.push(...eventos.pendentes.map((e) => e.registoAuditoria()));
    },
  };
  return { deps: { repositorio }, registo };
}
const rubrica = (id, d = {}) => ({ id, nome: `Rubrica ${id}`, tipo: 'outro', valor: '1500.00', tipo_operacao: null, tratamento_iva: null,
  ano_lectivo: '2026/2027', classe: null, ...d });

describe('Casos de uso das rubricas', () => {
  it('com o módulo desligado, recusam ler e gravar', async () => {
    const { deps, registo } = facturacaoFalsa({ ligada: false, rubricas: [rubrica('a')] });
    for (const f of [() => new ListarRubricasFiscais(deps).executar(director),
      () => new GravarRubricasFiscais(deps).executar(director, [{ id: 'a', tipoOperacao: 'SG', tratamentoIva: 'taxa_normal' }])]) {
      expect(await erro(f)).toMatchObject({ codigo: 'PROIBIDO' });
    }
    expect(registo).toEqual({ gravadas: [], auditoria: [] });
  });

  it('a sugestão só aparece por confirmar e o imposto só depois de confirmado e com regime', async () => {
    const rubricas = () => [rubrica('p', { tipo: 'propina' }), rubrica('u', { tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' }), rubrica('x')];
    const r = await new ListarRubricasFiscais(facturacaoFalsa({ rubricas: rubricas() }).deps).executar(director);
    expect(r.regimeIva).toBe('geral');
    expect(r.rubricas.map((x) => [x.id, x.fiscalidade?.tipoOperacao, x.sugestao?.tipoOperacao, x.naFactura?.taxa])).toEqual([
      ['p', undefined, 'SE', undefined], ['u', 'TB', undefined, 14], ['x', undefined, undefined, undefined]]);
    const semRegime = await new ListarRubricasFiscais(facturacaoFalsa({ regime: null, rubricas: rubricas() }).deps).executar(director);
    expect(semRegime.rubricas[1].naFactura).toBeNull();
  });

  it('grava só o que mudou, com um registo de auditoria para o conjunto', async () => {
    const { deps, registo } = facturacaoFalsa({ rubricas: [rubrica('a'), rubrica('b', { tipo_operacao: 'SG', tratamento_iva: 'taxa_normal' })] });
    const pedido = [{ id: 'a', tipoOperacao: 'TB', tratamentoIva: 'isento_livros' }, { id: 'b', tipoOperacao: 'SG', tratamentoIva: 'taxa_normal' }];
    await new GravarRubricasFiscais(deps).executar(director, pedido);
    expect(registo.gravadas).toEqual([{ id: 'a', escolaId: 'e1', tipo_operacao: 'TB', tratamento_iva: 'isento_livros' }]);
    expect(registo.auditoria).toHaveLength(1);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'gravar_iva_rubricas', entidadeId: 'e1',
      antes: { rubricas: [{ id: 'a', tipo_operacao: null }] }, depois: { rubricas: [{ id: 'a', nome: 'Rubrica a', tipo_operacao: 'TB' }] } });
    await new GravarRubricasFiscais(deps).executar(director, pedido);
    expect(registo.auditoria).toHaveLength(1);
  });

  it('uma rubrica que não é da escola não existe', async () => {
    const { deps } = facturacaoFalsa({ rubricas: [rubrica('a')] });
    expect(await erro(() => new GravarRubricasFiscais(deps).executar(director, [{ id: 'z', tipoOperacao: 'SG', tratamentoIva: 'taxa_normal' }])))
      .toMatchObject({ codigo: 'NAO_ENCONTRADO' });
  });
});
