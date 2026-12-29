import { describe, it, expect } from 'vitest';
import { recibo } from '../../src/pdf/documentos/recibo.js';
import { kwanzas } from '../../src/util/extenso.js';
import { linhasPdf, semEspacos, textoPdf } from './apoio/textoPdf.js';

const RETICENCIAS = '\x85'; // «…» em WinAnsi: a marca de um texto cortado pela tabela

const dados = (itens) => ({
  escola: { nome: 'Escola Fictícia', provincia: 'Huíla', municipio: 'Lubango', director: 'Ana Fictícia' },
  numeroTexto: '7/2026', data: '2026-12-29', metodo: 'multicaixa', referencia: null, anulado: false,
  pagador: 'Beto Fictício', registadoPor: 'Carla Fictícia', aluno: { nome: 'Dina Fictícia', numeroProcesso: '12', turma: '8.ª A' },
  valorTotal: itens.reduce((s, i) => s + i.valor + i.multa, 0), itens,
});
const texto = async (itens) => textoPdf(await recibo(dados(itens)));
/** Quantas vezes o valor aparece inteiro (sem espaços, porque a quantia do texto justificado não os tem). */
const vezes = (t, valor) => semEspacos(t).split(semEspacos(kwanzas(valor))).length - 1;

describe('recibo de pagamento em PDF: os valores saem por inteiro', () => {
  it('sem multa', async () => {
    const t = await texto([{ descricao: 'Propina de Dezembro', valor: 1500, multa: 0 }]);
    expect(t).not.toContain(RETICENCIAS);
    expect(t).not.toContain('Multa');
    expect(vezes(t, 1500)).toBe(4); // quantia no texto, Valor, Subtotal e TOTAL
  });

  it('com multa', async () => {
    const t = await texto([{ descricao: 'Propina de Novembro', valor: 25000, multa: 2500 }]);
    expect(t).not.toContain(RETICENCIAS);
    expect([vezes(t, 25000), vezes(t, 2500), vezes(t, 27500)]).toEqual([1, 1, 3]);
  });

  it('várias linhas, só uma com multa', async () => {
    const t = await texto([
      { descricao: 'Propina de Outubro', valor: 18500, multa: 1850 },
      { descricao: 'Propina de Novembro', valor: 18501, multa: 0 },
      { descricao: 'Transporte de Novembro', valor: 12000.5, multa: 0 },
    ]);
    expect(t).not.toContain(RETICENCIAS);
    for (const v of [18500, 1850, 20350]) expect(vezes(t, v)).toBe(1);
    for (const v of [18501, 12000.5]) expect(vezes(t, v)).toBe(2);
    expect(vezes(t, 50851.5)).toBe(2);
  });

  it('valores na ordem dos milhões, até ao máximo que a base de dados aceita', async () => {
    for (const valor of [1500000, 12345678.9, 9999999999.99]) {
      const semMulta = await texto([{ descricao: 'Propina anual', valor, multa: 0 }]);
      expect(semMulta).not.toContain(RETICENCIAS);
      expect(vezes(semMulta, valor)).toBe(4);
    }
    const comMulta = await texto([{ descricao: 'Propina anual', valor: 12000000, multa: 1200000 }]);
    expect(comMulta).not.toContain(RETICENCIAS);
    expect([vezes(comMulta, 12000000), vezes(comMulta, 1200000), vezes(comMulta, 13200000)]).toEqual([1, 1, 3]);
  });

  it('uma descrição comprida passa de linha em vez de ser cortada', async () => {
    const descricao = 'Visita de estudo ao Museu Regional da Huíla e à Fenda da Tundavala, com transporte e almoço incluídos';
    const t = await texto([{ descricao, valor: 7500, multa: 750 }]);
    expect(t).not.toContain(RETICENCIAS);
    expect(semEspacos(t)).toContain(semEspacos(descricao));
  });

  it('a quantia do texto não se divide entre duas linhas', async () => {
    // Com estes nomes a linha acabava em «a quantia de 1» e a seguinte começava em «500,00 Kz»
    const linhas = linhasPdf(await recibo(dados([{ descricao: 'Propina de Dezembro', valor: 1500, multa: 0 }])));
    expect(linhas.some((l) => semEspacos(l).includes('1500,00Kz(mil'))).toBe(true);
  });
});
