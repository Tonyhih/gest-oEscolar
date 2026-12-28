import { describe, it, expect } from 'vitest';
import { CadeiaFiscal, ConteudoFiscal } from '../../src/dominio/facturacao/index.js';
import { VerificarTodasAsEscolas } from '../../src/aplicacao/facturacao/index.js';
import { resumir } from '../../src/aplicacao/facturacao/resumir.js';

// Facturação electrónica, entrega 6: o resumo de cada documento e a cadeia da série, sem base de dados.

const linha = (d = {}) => ({ ...Object.fromEntries(ConteudoFiscal.COLUNAS_LINHA.map((c) => [c, null])), ordem: '1', descricao: 'Propina', liquido: '1500', ...d });
const documento = (n, d = {}) => ({ ...Object.fromEntries(ConteudoFiscal.COLUNAS.map((c) => [c, null])), id: `d${n}`, sequencia: String(n), numero: `FR FRA1/${n}`,
  total: '1500', linhas: [linha()], ...d });
const fechar = (d, anterior) => ({ ...d, resumo_anterior: anterior, resumo: CadeiaFiscal.resumoDe(d, anterior, resumir) });
/** Uma série de documentos bem fechados, do número `de` em diante. */
function serie(quantos, de = 1) {
  const docs = [];
  for (let n = de; n < de + quantos; n++) docs.push(fechar(documento(n), docs.at(-1)?.resumo ?? null));
  return docs;
}
function verificar(docs, { primeiro = 1, proximo = primeiro + docs.length, ponta = null } = {}) {
  const c = new CadeiaFiscal({ codigo: 'FRA1', primeiro, proximo }, { resumir, ponta });
  docs.forEach((d) => c.conferir(d));
  return c.terminar();
}
const problemas = (...a) => verificar(...a).problemas.map((p) => `${p.tipo} ${p.de}${p.ate === p.de ? '' : `-${p.ate}`}`);

describe('Conteúdo do documento, de onde sai o resumo', () => {
  it('muda com qualquer coluna do documento ou das linhas, com a ordem das linhas e com o documento anterior', () => {
    const base = ConteudoFiscal.texto(documento(1), null);
    const outros = [
      ...ConteudoFiscal.COLUNAS.map((c) => ConteudoFiscal.texto(documento(1, { [c]: 'x' }), null)),
      ...ConteudoFiscal.COLUNAS_LINHA.map((c) => ConteudoFiscal.texto(documento(1, { linhas: [linha({ [c]: 'x' })] }), null)),
      ConteudoFiscal.texto(documento(1), 'a'.repeat(64)),
      ConteudoFiscal.texto(documento(1, { linhas: [] }), null),
      ConteudoFiscal.texto(documento(1, { linhas: [linha(), linha()] }), null),
    ];
    expect(new Set([base, ...outros]).size).toBe(outros.length + 1);
    const [x, y] = [linha({ codigo: 'x' }), linha({ codigo: 'y' })];
    expect(ConteudoFiscal.texto(documento(1, { linhas: [x, y] }), null)).not.toBe(ConteudoFiscal.texto(documento(1, { linhas: [y, x] }), null));
  });

  it('não depende da ordem das colunas nem de colunas a mais, e distingue vazio de ausente', () => {
    const d = documento(1);
    expect(ConteudoFiscal.texto(Object.fromEntries(Object.entries(d).reverse()), null)).toBe(ConteudoFiscal.texto(d, null));
    expect(ConteudoFiscal.texto({ ...d, estado: 'valido', resumo: 'x' }, null)).toBe(ConteudoFiscal.texto(d, null));
    expect(ConteudoFiscal.texto({ ...d, motivo: '' }, null)).not.toBe(ConteudoFiscal.texto(d, null));
  });

  it('recusa uma coluna que falte ou que não venha em texto', () => {
    expect(() => ConteudoFiscal.texto(documento(1, { total: 1500 }), null)).toThrow(/total/);
    expect(() => ConteudoFiscal.texto(documento(1, { total: undefined }), null)).toThrow(/total/);
    expect(() => ConteudoFiscal.texto(documento(1, { linhas: [linha({ taxa: 14 })] }), null)).toThrow(/taxa/);
  });

  it('o resumo é sempre o mesmo para o mesmo documento: mudar a forma de o escrever invalidava as facturas já fechadas', () => {
    expect(CadeiaFiscal.resumoDe(documento(1, { emissor_nome: 'Colégio Fictício' }), null, resumir)).toBe('d7a37d834bf47ed50be504184f2228d7c34304a400f984d3164edf19d68f5eda');
  });
});

describe('Cadeia de uma série', () => {
  it('sem alterações não aponta nada e diz onde acabou', () => {
    const docs = serie(5);
    expect(verificar(docs)).toEqual({ documentos: 5, problemas: [], ultimo: { sequencia: 5, resumo: docs[4].resumo } });
    expect(problemas(serie(3, 101), { primeiro: 101 })).toEqual([]);
    expect(verificar([])).toEqual({ documentos: 0, problemas: [], ultimo: null });
  });

  it('aponta o documento alterado, no documento ou numa linha, e só esse', () => {
    const docs = serie(5);
    expect(problemas(docs.with(2, { ...docs[2], total: '1' }))).toEqual(['alterado 3']);
    expect(problemas(docs.with(4, { ...docs[4], linhas: [linha({ descricao: 'Outra' })] }))).toEqual(['alterado 5']);
    expect(problemas(docs.with(1, { ...docs[1], resumo: null, resumo_anterior: null }))).toEqual(['alterado 2', 'ligacao 3']);
  });

  it('se quem alterou refez o resumo desse documento, o seguinte já não o continua', () => {
    const docs = serie(5);
    expect(problemas(docs.with(2, fechar({ ...docs[2], total: '1' }, docs[1].resumo)))).toEqual(['ligacao 4']);
  });

  it('se refez a cadeia toda até ao fim, a ponta da última verificação já não bate certo', () => {
    const docs = serie(5);
    const ponta = verificar(docs.slice(0, 4)).ultimo;
    const refeita = docs.slice(0, 2);
    for (const d of docs.slice(2)) refeita.push(fechar({ ...d, total: '1' }, refeita.at(-1).resumo));
    expect(problemas(refeita)).toEqual([]); // sem a ponta, passava
    expect(problemas(refeita, { ponta })).toEqual(['refeito 4']);
    expect(problemas(docs, { ponta })).toEqual([]);
  });

  it('confere a assinatura das que já a têm, e só dessas', () => {
    const docs = serie(4).map((d, i) => (i === 0 ? d : { ...d, assinatura: i === 2 ? 'má' : 'boa' }));
    const c = new CadeiaFiscal({ codigo: 'FRA1', primeiro: 1, proximo: 5 }, { resumir, assinaturaConfere: (d) => d.assinatura === 'boa' });
    docs.forEach((d) => c.conferir(d));
    expect(c.terminar().problemas).toEqual([{ tipo: 'assinatura', serie: 'FRA1', de: 3, ate: 3 }]);
  });

  it('aponta os números sem documento, no princípio, a meio e no fim', () => {
    const docs = serie(6);
    expect(problemas(docs.toSpliced(2, 2), { proximo: 7 })).toEqual(['em_falta 3-4']);
    expect(problemas(docs.slice(1), { proximo: 7 })).toEqual(['em_falta 1']);
    expect(problemas(docs.slice(0, 4), { proximo: 7 })).toEqual(['em_falta 5-6']);
    expect(problemas([], { proximo: 3 })).toEqual(['em_falta 1-2']);
    // Mesmo que também se tenha recuado a série
    expect(problemas(docs.slice(0, 4), { ponta: { sequencia: 6, resumo: docs[5].resumo } })).toEqual(['em_falta 5-6']);
  });

  it('aponta um documento com um número que a série não deu', () => {
    expect(problemas(serie(4), { proximo: 4 })).toEqual(['a_mais 4']);
    const docs = serie(2);
    expect(problemas([...docs, fechar(documento(9), docs[1].resumo)], { proximo: 3 })).toEqual(['a_mais 9']);
    expect(problemas([...docs, fechar(documento(9), docs[1].resumo)], { proximo: 5 })).toEqual(['a_mais 9', 'em_falta 3-4']);
  });
});

describe('Verificação de todas as escolas', () => {
  it('uma escola que falhe não impede as outras, e fica dito', async () => {
    const vistas = [];
    const r = await new VerificarTodasAsEscolas({
      escolas: async () => [{ id: '1', codigo: 'A' }, { id: '2', codigo: 'B' }, { id: '3', codigo: 'C' }],
      verificar: async (id) => { vistas.push(id); if (id === '2') throw new Error('base em baixo'); return { integra: true, documentos: 1, problemas: [] }; },
    }).executar();
    expect(vistas).toEqual(['1', '2', '3']);
    expect(r.map((x) => [x.codigo, x.integra, x.erro?.message])).toEqual([['A', true, undefined], ['B', undefined, 'base em baixo'], ['C', true, undefined]]);
  });
});
