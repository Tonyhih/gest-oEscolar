import { describe, expect, it } from 'vitest';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, LinhaFiscal, MotivoDeParagem, Serie } from '../../src/dominio/facturacao/index.js';
import { criarAvisos } from '../../src/dominio/avisos/index.js';
import { FacturaCorrigida } from '../../src/dominio/partilhado/eventos.js';
import { explicarRejeicao } from '../../src/infra/facturacao/explicacaoAgt.js';
import { motivoDoCodigo } from '../../src/infra/facturacao/codigosAgt.js';

// Facturação electrónica, entrega 11: o que se faz sem base de dados. NIF e nomes inventados.

const HOJE = '2027-02-05';
const escola = new DadosFiscais({ nif: '5000000000', nomeFiscal: 'Colégio Exemplo, Lda', moradaFiscal: 'Rua A, Luanda', regimeIva: 'geral' });
const serie = (tipo) => new Serie({ tipo, ano: 2027, estabelecimentoId: 'est1', codigo: `${tipo}X1`, ultimo: 100 });
const uniforme = LinhaFiscal.daRubrica({ id: 'r1', nome: 'Uniforme', tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' }, { regimeIva: 'geral', preco: Dinheiro.kwanzas(100), cobrancaId: 'c1', dataServico: HOJE });

/** O documento como a base de dados o devolve (RepositorioIntegridadeFiscal): tudo em texto. */
const texto = (v) => (v === null || v === undefined ? null : String(v));
const linhaDaBase = (d, extra = {}) => ({ ...Object.fromEntries(Object.entries(d.paraLinha()).map(([k, v]) => [k, texto(v)])), corrige_numero: d.corrige, referencia_numero: d.referencia,
  natureza: d.natureza, motivo: d.motivo, linhas: d.linhas.map((l) => Object.fromEntries(Object.entries(l.paraLinha()).map(([k, v]) => [k, texto(v)]))), ...extra });

describe('Um documento lido da base de dados', () => {
  const doc = DocumentoFiscal.emitirFactura({ tipo: 'FR', serie: serie('FR'), data: HOJE, escola, linhas: [uniforme], cliente: new ClienteFiscal({ nome: 'Maria Exemplo', nif: '5000000009' }) });

  it('volta igual, e dele sai a nota de crédito com as mesmas contas', () => {
    const lido = DocumentoFiscal.daLinha(linhaDaBase(doc, { estado: 'valido' }));
    expect(lido.paraLinha()).toEqual({ ...doc.paraLinha(), estado: 'valido' });
    expect(lido.linhas.map((l) => l.paraLinha())).toEqual(doc.linhas.map((l) => l.paraLinha()));
    const nota = DocumentoFiscal.emitirNotaCredito({ serie: serie('NC'), data: HOJE, escola, original: lido, motivo: 'Engano' });
    expect(JSON.stringify(nota.totais)).toBe(JSON.stringify(doc.totais));
    const deVolta = DocumentoFiscal.daLinha(linhaDaBase(nota));
    expect([deVolta.referencia, deVolta.natureza, deVolta.motivo, deVolta.linhas[0].ordemOriginal]).toEqual([doc.numero, 'anulacao', 'Engano', 1]);
  });

  it('com contas que não dão o que está gravado, não serve para nada', () => {
    expect(() => DocumentoFiscal.daLinha(linhaDaBase(doc, { liquido: '87.72', total: '100.01' }))).toThrow(/não dão o que está gravado/);
  });
});

describe('A rejeição explicada ao director', () => {
  const explicar = (...codigos) => explicarRejeicao(codigos.map((codigo) => ({ codigo })), motivoDoCodigo).accao;
  it.each([
    [['E11'], 'nif'], [['E10', 'E11'], 'nif'], [['E10', 'E21'], 'equipa'], [['E40'], 'paragem'], [['E11', 'E28'], 'paragem'], [['E42'], 'equipa'],
    [['E20'], 'imposto'], [['E21'], 'equipa'], [['E06'], 'equipa'], [['e11'], 'nif'], [['NOVO'], 'equipa'], [[], 'equipa'],
  ])('%j: %s', (codigos, accao) => { expect(explicar(...codigos)).toBe(accao); });

  it('fala português corrente, sem os códigos da AGT', () => {
    for (const c of ['E11', 'E40', 'E42', 'E20', '?']) {
      const { explicacao } = explicarRejeicao([{ codigo: c }], motivoDoCodigo);
      expect(explicacao).toMatch(/\.$/);
      expect(explicacao).not.toMatch(/E\d\d|customerTaxID|JWS/);
    }
    expect(MotivoDeParagem.de(motivoDoCodigo('E40')).resolve).toBe('escola');
  });
});

describe('O aviso à família', () => {
  const avisos = criarAvisos({ dataCurta: (d) => d, kwanzas: (v) => `${v} Kz` });
  const de = (dados) => avisos.facturaCorrigida(new FacturaCorrigida({ id: 'u1', escolaId: 'e1' }, { alunoId: 'a1', documentoId: 'd1', numero: 'FR X/2', ...dados }).dados);
  it('uma factura nova diz qual deixou de valer; uma nota de crédito, quanto e de que factura', () => {
    expect(de({ substitui: 'FR X/1' })).toMatchObject({ tipo: 'recibo', chave: 'documento:d1', titulo: 'Nova factura: FR X/2', mensagem: expect.stringMatching(/substitui a FR X\/1, que deixou de valer/) });
    expect(de({ numero: 'NC Y/1', factura: 'FR X/1', credito: 500 }).mensagem).toBe('A escola passou uma nota de crédito de 500 Kz sobre a factura FR X/1. Já pode tirá-la na secção de propinas.');
    expect(de({ numero: 'NC Y/2', factura: 'FR X/1', credito: 500, substitui: 'NC Y/1' }).mensagem).toMatch(/sobre a factura FR X\/1, no lugar da NC Y\/1/);
  });
});
