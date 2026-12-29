import { describe, it, expect } from 'vitest';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { LinhaFiscal, PrecoUnitario, TotaisFiscais } from '../../src/dominio/facturacao/index.js';

// Facturação electrónica, entrega 3: as contas de cada linha, com os arredondamentos da AGT (Registar Factura,
// esquema 2.0): o líquido corta-se ao cêntimo e o imposto arredonda sempre para cima.

const ENSINO = { taxa: 0, codigoIsencao: 'M21', mencao: 'Isento nos termos da alínea l) do n.º 1 do artigo 12.º do CIVA' };
const iva = (taxa) => ({ taxa, codigoIsencao: null, mencao: null });
const linha = (d = {}) => new LinhaFiscal({ codigo: 'r1', descricao: 'Uniforme', tipoOperacao: 'TB', precoBase: Dinheiro.kwanzas(1000), imposto: iva(14), ...d });
const contas = (preco, imposto, d = {}) => {
  const { totais: t } = linha({ precoBase: Dinheiro.kwanzas(preco), imposto, ...d });
  return [t.liquido.kwanzas, t.imposto.kwanzas, t.total.kwanzas];
};
const erro = (f) => { try { f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('LinhaFiscal: líquido e imposto', () => {
  it('isenta: sem imposto e o total é o líquido', () => {
    expect(contas(45000, ENSINO)).toEqual([45000, 0, 45000]);
    expect(contas('0.01', ENSINO, { quantidade: 3 })).toEqual([0.03, 0, 0.03]);
  });

  // As contas não dependem de que taxa se escolhe para cada rubrica (as refeições ainda estão por confirmar)
  it.each([
    [14, 1000, 1, [1000, 140, 1140]],
    [7, 1000, 1, [1000, 70, 1070]],
    [5, 1000, 3, [3000, 150, 3150]],
    [2.5, 0.4, 1, [0.4, 0.01, 0.41]],
  ])('taxa de %s%% sobre %s Kz × %i', (taxa, preco, quantidade, esperado) => {
    expect(contas(preco, iva(taxa), { quantidade })).toEqual(esperado);
  });

  it('o imposto arredonda para o cêntimo seguinte, nunca para o mais próximo', () => {
    expect(contas(10.01, iva(14))).toEqual([10.01, 1.41, 11.42]); // 1,4014
    expect(contas(0.01, iva(14))).toEqual([0.01, 0.01, 0.02]); // 0,0014
    expect(contas(165.35, iva(14))).toEqual([165.35, 23.15, 188.5]); // 23,149
  });

  it('um imposto exacto não ganha um cêntimo', () => {
    expect(0.14 * 50).toBeGreaterThan(7); // em vírgula flutuante daria 7,01
    expect(contas(50, iva(14))).toEqual([50, 7, 57]);
    expect(contas(1500, iva(14))).toEqual([1500, 210, 1710]);
  });

  it('arredonda-se a linha inteira, não cada unidade', () => {
    expect(contas(10.01, iva(14), { quantidade: 3 })).toEqual([30.03, 4.21, 34.24]); // 4,2042, e não 3 × 1,41
  });

  it('com desconto, corta o líquido e calcula o imposto antes do corte', () => {
    // 100,01 com 33% = 67,0067: líquido 67,00 e imposto 9,380938 → 9,39 (sobre 67,00 seriam 9,38)
    const l = linha({ precoBase: Dinheiro.kwanzas(100.01), desconto: 33 });
    expect(String(l.precoUnitario)).toBe('67.0067');
    expect([l.totais.liquido.kwanzas, l.totais.imposto.kwanzas]).toEqual([67, 9.39]);
    expect(l.valorDesconto.kwanzas).toBe(33.01);
    // 5,9999 corta para 5,99
    expect(contas(6, ENSINO, { desconto: 0.01 })).toEqual([5.99, 0, 5.99]);
  });

  it('o desconto fica entre 0 e 100%', () => {
    expect(contas(1000, iva(14), { desconto: 100 })).toEqual([0, 0, 0]);
    expect(linha({ desconto: 12.5 }).desconto).toBe(12.5);
    expect(linha().valorDesconto.kwanzas).toBe(0);
    for (const desconto of [-1, 100.01, 10.005, 'x', NaN]) expect(erro(() => linha({ desconto }))).toMatchObject({ codigo: 'REGRA' });
  });

  it('aguenta o maior valor que a base de dados guarda', () => {
    expect(contas(9999999999.99, iva(14))).toEqual([9999999999.99, 1400000000, 11399999999.99]);
    expect(String(linha({ precoBase: Dinheiro.kwanzas(9999999999.99) }).precoUnitario)).toBe('9999999999.99');
    expect(String(linha({ precoBase: Dinheiro.kwanzas(0.01), desconto: 50 }).precoUnitario)).toBe('0.005');
  });
});

describe('LinhaFiscal: o que recusa', () => {
  it('quantidades e preços que não estejam acima de zero', () => {
    for (const d of [{ quantidade: 0 }, { quantidade: -1 }, { precoBase: Dinheiro.ZERO }, { precoBase: Dinheiro.kwanzas(-5) }]) {
      expect(erro(() => linha(d))).toMatchObject({ codigo: 'REGRA' });
    }
    expect(erro(() => linha({ quantidade: 1.5 }))).toBeInstanceOf(TypeError);
  });

  it('textos em falta ou mais longos do que a AGT aceita', () => {
    expect(erro(() => linha({ descricao: ' ' }))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/sem descrição/) });
    expect(erro(() => linha({ descricao: 'x'.repeat(201) }))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/200/) });
    expect(linha({ descricao: 'x'.repeat(200) }).descricao).toHaveLength(200);
  });

  it('um imposto a zero sem o motivo, ou uma taxa com motivo de isenção', () => {
    for (const imposto of [iva(0), { ...ENSINO, taxa: 14 }, { ...ENSINO, mencao: null }, iva(101), iva(-1)]) {
      expect(erro(() => linha({ imposto }))).toBeInstanceOf(TypeError);
    }
  });
});

describe('LinhaFiscal.daRubrica', () => {
  const propina = { id: 'r-propina', nome: 'Propina 7.ª classe', tipo_operacao: 'SE', tratamento_iva: 'isento_ensino' };
  const uniforme = { id: 'r-uniforme', nome: 'Uniforme', tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' };
  const dados = { regimeIva: 'geral', preco: Dinheiro.kwanzas(1140) };

  it('leva a operação e o imposto que o director confirmou', () => {
    const l = LinhaFiscal.daRubrica(propina, { ...dados, descricao: 'Propina de Fevereiro, Ana', cobrancaId: 'c1', dataServico: '2027-02-05' });
    expect([l.codigo, l.descricao, l.tipoOperacao, l.imposto.codigoIsencao, l.cobrancaId, l.dataServico])
      .toEqual(['r-propina', 'Propina de Fevereiro, Ana', 'SE', 'M21', 'c1', '2027-02-05']);
  });

  it('o preço do preçário já inclui o IVA: o total é o que o encarregado paga', () => {
    const { totais: t } = LinhaFiscal.daRubrica(uniforme, dados);
    expect([t.liquido.kwanzas, t.imposto.kwanzas, t.total.kwanzas]).toEqual([1000, 140, 1140]);
    const cem = LinhaFiscal.daRubrica(uniforme, { ...dados, preco: Dinheiro.kwanzas(100) });
    expect(String(cem.precoBase)).toBe('87.719298');
    expect([cem.totais.liquido.kwanzas, cem.totais.imposto.kwanzas, cem.valorDesconto.kwanzas]).toEqual([87.71, 12.29, 0]);
    expect(LinhaFiscal.daRubrica(propina, dados).totais.total.kwanzas).toBe(1140);
  });

  it('fora do Regime Geral, nada leva IVA e a menção é a do regime', () => {
    for (const [regimeIva, codigo] of [['simplificado', 'M00'], ['exclusao', 'M04']]) {
      const l = LinhaFiscal.daRubrica(uniforme, { ...dados, regimeIva });
      expect([l.totais.liquido.kwanzas, l.totais.imposto.kwanzas, l.imposto.codigoIsencao]).toEqual([1140, 0, codigo]);
    }
  });

  it('uma rubrica por confirmar não se factura, e sem regime de IVA também não', () => {
    expect(erro(() => LinhaFiscal.daRubrica({ ...propina, tipo_operacao: null, tratamento_iva: null }, dados)))
      .toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/ainda não tem/) });
    for (const regimeIva of [undefined, null, 'caixa']) expect(erro(() => LinhaFiscal.daRubrica(uniforme, { ...dados, regimeIva }))).toBeInstanceOf(TypeError);
  });
});

describe('PrecoUnitario', () => {
  it('tirado o IVA de dentro do preço, líquido mais imposto voltam a dar esse preço, ao cêntimo', () => {
    const falhas = [];
    const confirmar = (centimos, taxa) => {
      const p = PrecoUnitario.semIva(new Dinheiro(centimos), taxa);
      if (p.vezes(1).centimos + p.impostoDe(1, taxa).centimos !== centimos) falhas.push([centimos, taxa]);
    };
    for (const taxa of [0, 100, 200, 250, 500, 700, 1400]) {
      for (let c = 1; c <= 20000; c += 1) confirmar(c, taxa);
      for (const c of [4500000, 99999999, 123456789, 999999999999]) confirmar(c, taxa);
    }
    expect(falhas).toEqual([]);
  });

  it('lê-se do texto da base de dados e escreve-se igual, sem perder casas', () => {
    for (const t of ['87.719298', '1000.00', '0.01', '9999999999.999999']) expect(String(PrecoUnitario.de(t))).toBe(t);
    expect(String(PrecoUnitario.de('87.7192980000'))).toBe('87.719298');
    expect(PrecoUnitario.de('10.02').maiorQue(PrecoUnitario.de(Dinheiro.kwanzas(10.01)))).toBe(true);
    for (const t of ['-1', '1,5', '', 'x', '1.12345678901', null]) expect(erro(() => PrecoUnitario.de(t))).toBeInstanceOf(TypeError);
  });
});

describe('TotaisFiscais', () => {
  it('soma linhas isentas e com taxas diferentes, já arredondadas', () => {
    const t = TotaisFiscais.somar([
      linha({ precoBase: Dinheiro.kwanzas(45000), imposto: ENSINO }),
      linha({ precoBase: Dinheiro.kwanzas(10.01) }),
      linha({ precoBase: Dinheiro.kwanzas(10.01) }),
      linha({ precoBase: Dinheiro.kwanzas(100.01), imposto: iva(7) }),
    ].map((l) => l.totais));
    // Imposto: 1,41 + 1,41 + 7,01 (7,0007), e não o arredondamento da soma
    expect(JSON.parse(JSON.stringify(t))).toEqual({ liquido: 45120.03, imposto: 9.83, total: 45129.86 });
  });

  it('é zero sem linhas e abate com o sinal trocado', () => {
    const t = linha().totais;
    expect(TotaisFiscais.somar([]).total.centimos).toBe(0);
    expect(TotaisFiscais.somar([t, t.simetrico()]).total.centimos).toBe(0);
  });
});
