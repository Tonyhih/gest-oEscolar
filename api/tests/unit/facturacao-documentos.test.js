import { describe, it, expect } from 'vitest';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, EstadoDocumentoFiscal, LinhaFiscal, Serie, TipoDocumentoFiscal } from '../../src/dominio/facturacao/index.js';

// Facturação electrónica, entrega 3: as séries, os documentos e os estados, sem base de dados e sem a AGT.

const erro = (f) => { try { f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const kz = (v) => Dinheiro.kwanzas(v);
const HOJE = '2027-02-05';

const escola = (d = {}) => new DadosFiscais({ nif: '5000000000', nomeFiscal: 'Colégio Exemplo, Lda', moradaFiscal: 'Rua A, Luanda', regimeIva: 'geral', ...d });
const cliente = (d = {}) => new ClienteFiscal({ nome: 'Maria Exemplo', morada: 'Bairro B, Luanda', ...d });
const serie = (tipo, d = {}) => new Serie({ tipo, ano: 2027, estabelecimentoId: 'est1', codigo: `${tipo}6327S1N`, ultimo: 1000, ...d });
const propina = (valor = 45000, d = {}) => new LinhaFiscal({ codigo: 'r1', descricao: 'Propina de Fevereiro', tipoOperacao: 'SE', precoBase: kz(valor),
  imposto: { taxa: 0, codigoIsencao: 'M21', mencao: 'Isento' }, ...d });
const uniforme = (valor = 1000, d = {}) => new LinhaFiscal({ codigo: 'r2', descricao: 'Uniforme', tipoOperacao: 'TB', precoBase: kz(valor),
  imposto: { taxa: 14, codigoIsencao: null, mencao: null }, ...d });

const factura = (d = {}) => {
  const tipo = d.tipo ?? 'FR';
  return DocumentoFiscal.emitirFactura({ tipo, serie: serie(tipo), data: HOJE, escola: escola(), cliente: cliente(), linhas: [propina()], ...d });
};
const enviado = (doc) => { doc.assinar(); doc.enviar(); return doc; };
const valido = (doc) => { enviado(doc).validar(); return doc; };
const rejeitado = (doc) => { enviado(doc).rejeitar([{ codigo: 'E11', descricao: 'NIF desconhecido' }]); return doc; };
const nota = (original, d = {}) => DocumentoFiscal.emitirNotaCredito({ serie: serie('NC'), data: HOJE, escola: escola(), original, motivo: 'Engano no valor', ...d });
const recibo = (facturas, d = {}) => DocumentoFiscal.emitirRecibo({ serie: serie('RG'), data: HOJE, escola: escola(), facturas, ...d });

describe('Serie', () => {
  it('dá os números por ordem, sem zeros à esquerda, e passa a em utilização', () => {
    const s = serie('FR');
    expect([s.estado.valor, s.proximoNumero]).toEqual(['A', 'FR FR6327S1N/1']);
    expect([1, 2, 3].map(() => s.atribuirNumero('FR', HOJE))).toEqual(['FR FR6327S1N/1', 'FR FR6327S1N/2', 'FR FR6327S1N/3']);
    expect([s.estado.valor, s.proximo]).toEqual(['U', 4]);
  });

  it('continua de onde ficou e pára no último número autorizado', () => {
    const s = serie('FR', { primeiro: 101, ultimo: 200, proximo: 200, estado: 'U' });
    expect(s.atribuirNumero('FR', HOJE)).toBe('FR FR6327S1N/200');
    expect(s.esgotada).toBe(true);
    expect(erro(() => s.atribuirNumero('FR', HOJE))).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/último número/) });
    expect(s.proximo).toBe(201);
  });

  it('só serve o seu tipo e o seu ano', () => {
    const s = serie('FR');
    expect(erro(() => s.atribuirNumero('NC', HOJE))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => s.atribuirNumero('FR', '2026-12-31'))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => s.atribuirNumero('FR', '2028-01-01'))).toMatchObject({ codigo: 'REGRA' });
    expect([s.proximo, s.estado.valor]).toEqual([1, 'A']);
  });

  it('fechada, não dá mais números nem volta a abrir', () => {
    for (const estado of ['A', 'U']) {
      const s = serie('FR', { estado });
      expect(s.fechar().valor).toBe('F');
      expect(erro(() => s.atribuirNumero('FR', HOJE))).toMatchObject({ codigo: 'CONFLITO' });
      expect(erro(() => s.fechar())).toMatchObject({ codigo: 'CONFLITO' });
    }
  });

  it('pára se o relógio andar para trás, e aceita a mesma hora ou uma posterior', () => {
    const s = serie('FR', { proximo: 2, estado: 'U', ultimaEmissaoEm: new Date('2027-02-05T10:00:00.000Z') });
    expect(erro(() => s.acertarRelogio(new Date('2027-02-05T09:59:59.999Z')))).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/atrasada/) });
    expect(s.ultimaEmissaoEm.toISOString()).toBe('2027-02-05T10:00:00.000Z');
    s.acertarRelogio(new Date('2027-02-05T10:00:00.000Z'));
    s.acertarRelogio(new Date('2027-02-05T10:00:00.001Z'));
    expect(s.usoParaLinha()).toEqual({ proximo: 2, estado: 'U', ultima_emissao_em: new Date('2027-02-05T10:00:00.001Z') });
  });

  it('vai à base de dados e volta igual', () => {
    const s = serie('NC', { formacao: true, primeiro: 101, ultimo: 200, proximo: 150, estado: 'U', ultimaEmissaoEm: new Date('2027-02-05T10:00:00Z') });
    expect(Serie.daLinha(s.paraLinha()).paraLinha()).toEqual(s.paraLinha());
    expect(erro(() => serie('FR', { formacao: true, contingencia: true }))).toBeInstanceOf(TypeError);
  });

  it('recusa dados impossíveis', () => {
    for (const d of [{ codigo: 'F' }, { codigo: 'FR 27/1' }, { ultimo: 0 }, { proximo: 1002 }, { primeiro: 5, proximo: 4 }, { ano: '2027' }, { estado: 'X' }, { tipo: 'XX' }]) {
      expect(erro(() => serie('FR', d))).toBeInstanceOf(TypeError);
    }
  });
});

describe('ClienteFiscal', () => {
  it('sem NIF é consumidor final; com NIF, confirma-lhe a forma', () => {
    expect([cliente().consumidorFinal, cliente().nif]).toEqual([true, null]);
    expect(cliente({ nif: '5000 000 001' }).nif).toBe('5000000001');
    for (const d of [{ nif: '123' }, { nif: '999999999' }, { nome: '  ' }, { nome: 'x'.repeat(201) }]) expect(erro(() => cliente(d))).toMatchObject({ codigo: 'REGRA' });
  });

  it('é o mesmo pelo NIF ou, sem ele, pelo nome', () => {
    expect(cliente().mesmoQue(cliente({ morada: 'Outra' }))).toBe(true);
    expect(cliente({ nif: '5000000001' }).mesmoQue(cliente({ nome: 'M. Exemplo', nif: '5000000001' }))).toBe(true);
    expect(cliente({ nif: '5000000001' }).mesmoQue(cliente())).toBe(false);
  });
});

describe('Factura e factura-recibo', () => {
  it('nasce por assinar, com o número da série e uma cópia de quem emite e de quem compra', () => {
    const s = serie('FR');
    const doc = factura({ serie: s, linhas: [propina(), propina(45000, { descricao: 'Propina de Março' }), uniforme(10.01)] });
    expect([doc.numero, doc.estado.valor, doc.data, doc.estabelecimentoId, doc.contingencia]).toEqual(['FR FR6327S1N/1', 'por_assinar', HOJE, 'est1', false]);
    expect(doc.emissor).toEqual({ nif: '5000000000', nome: 'Colégio Exemplo, Lda', morada: 'Rua A, Luanda' });
    expect(JSON.parse(JSON.stringify(doc.totais))).toEqual({ liquido: 90010.01, imposto: 1.41, total: 90011.42 });
    expect(factura({ serie: s }).numero).toBe('FR FR6327S1N/2');
  });

  it('numa série de contingência fica marcado, e isso não é um estado', () => {
    const doc = factura({ serie: serie('FR', { codigo: 'FR6327S2C', contingencia: true }) });
    expect([doc.contingencia, doc.estado.valor]).toEqual([true, 'por_assinar']);
  });

  it('um documento recusado não gasta número', () => {
    const s = serie('FR');
    for (const linhas of [[], [propina(45000, { desconto: 100 })]]) expect(erro(() => factura({ serie: s, linhas }))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => factura({ serie: s, tipo: 'FT' }))).toMatchObject({ codigo: 'REGRA' });
    expect([s.proximo, s.estado.valor]).toEqual([1, 'A']);
  });

  it('não muda depois de emitida', () => {
    const doc = factura();
    expect(erro(() => { doc.numero = 'outro'; })).toBeInstanceOf(TypeError);
    expect(erro(() => { doc.linhas.push(uniforme()); })).toBeInstanceOf(TypeError);
    expect(erro(() => { doc.linhas[0].descricao = 'outra'; })).toBeInstanceOf(TypeError);
    expect(erro(() => { doc.emissor.nome = 'outro'; })).toBeInstanceOf(TypeError);
  });

  it('um recibo ou uma nota de crédito não se emitem como facturas', () => {
    expect(erro(() => TipoDocumentoFiscal.de('XX'))).toBeInstanceOf(TypeError);
    for (const tipo of ['RG', 'NC']) expect(erro(() => factura({ tipo }))).toBeInstanceOf(TypeError);
  });
});

describe('EstadoDocumentoFiscal', () => {
  const PERMITIDAS = {
    por_assinar: { assinar: 'por_enviar' },
    por_enviar: { enviar: 'enviado', parar: 'parado' },
    parado: { retomar: 'por_enviar' },
    enviado: { validar: 'valido', rejeitar: 'rejeitado', parar: 'parado' },
    valido: { anular: 'anulado' },
    rejeitado: {},
    anulado: {},
  };
  const OPERACOES = ['assinar', 'enviar', 'parar', 'retomar', 'validar', 'rejeitar', 'anular'];

  it('tem os sete estados do projecto', () => {
    expect(EstadoDocumentoFiscal.valores.sort()).toEqual(Object.keys(PERMITIDAS).sort());
    expect(erro(() => EstadoDocumentoFiscal.de('contingencia'))).toBeInstanceOf(TypeError);
  });

  it.each(Object.keys(PERMITIDAS).flatMap((de) => OPERACOES.map((op) => [de, op, PERMITIDAS[de][op] ?? 'recusa'])))('%s: %s → %s', (de, op, para) => {
    const estado = EstadoDocumentoFiscal.de(de);
    if (para === 'recusa') expect(erro(() => estado[op]())).toMatchObject({ codigo: 'CONFLITO' });
    else expect(estado[op]().valor).toBe(para);
  });

  it('rejeitado e anulado deixam de contar', () => {
    expect(EstadoDocumentoFiscal.valores.filter((v) => !EstadoDocumentoFiscal.de(v).activo).sort()).toEqual(['anulado', 'rejeitado']);
  });
});

describe('O documento ao longo do envio', () => {
  it('pára e volta à fila, e válido com penalização é um válido com aviso', () => {
    const doc = factura();
    doc.assinar(); doc.parar(); doc.retomar(); doc.enviar();
    expect(doc.validar({ aviso: 'Enviado depois de 24 horas' }).valor).toBe('valido');
    expect([doc.estado.valido, doc.aviso]).toEqual([true, 'Enviado depois de 24 horas']);
    expect(valido(factura()).aviso).toBeNull();
  });

  it('rejeitado guarda o que a AGT disse, e sem isso não muda de estado', () => {
    const doc = enviado(factura());
    expect(erro(() => doc.rejeitar([]))).toBeInstanceOf(TypeError);
    expect(doc.estado.valor).toBe('enviado');
    expect(rejeitado(factura()).erros).toEqual([{ codigo: 'E11', descricao: 'NIF desconhecido' }]);
  });

  it('uma mudança recusada deixa tudo como estava', () => {
    const doc = valido(factura());
    expect(erro(() => doc.rejeitar([{ codigo: 'E11', descricao: 'x' }]))).toMatchObject({ codigo: 'CONFLITO' });
    expect(erro(() => doc.validar({ aviso: 'x' }))).toMatchObject({ codigo: 'CONFLITO' });
    expect([doc.estado.valor, doc.erros, doc.aviso]).toEqual(['valido', [], null]);
  });
});

describe('Substituir um documento rejeitado', () => {
  it('sai outro, com número novo, que indica o rejeitado', () => {
    const s = serie('FR');
    const mau = rejeitado(factura({ serie: s }));
    const novo = factura({ serie: s, corrige: mau, cliente: cliente({ nif: '5000000001' }) });
    expect([novo.numero, novo.corrige, novo.estado.valor, mau.estado.valor]).toEqual(['FR FR6327S1N/2', 'FR FR6327S1N/1', 'por_assinar', 'rejeitado']);
  });

  it('só um rejeitado, do mesmo tipo, da mesma escola e nunca com data anterior', () => {
    for (const corrige of [factura(), enviado(factura()), valido(factura())]) expect(erro(() => factura({ corrige }))).toMatchObject({ codigo: 'CONFLITO' });
    const mau = rejeitado(factura());
    expect(erro(() => factura({ tipo: 'FT', corrige: mau }))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => factura({ corrige: mau, data: '2027-02-04' }))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => factura({ corrige: mau, escola: escola({ nif: '5000000009' }) }))).toMatchObject({ codigo: 'REGRA' });
  });
});

describe('Nota de crédito', () => {
  it('sem partes, devolve a factura toda; e só a anula quando a AGT a der como válida', () => {
    const doc = valido(factura({ linhas: [propina(), uniforme(10.01, { quantidade: 3, desconto: 10 })] }));
    const nc = nota(doc);
    expect([nc.numero, nc.referencia, nc.natureza, nc.motivo]).toEqual(['NC NC6327S1N/1', doc.numero, 'anulacao', 'Engano no valor']);
    expect(JSON.stringify(nc.totais)).toBe(JSON.stringify(doc.totais));
    expect(nc.cliente).toBe(doc.cliente);
    expect(erro(() => doc.anular(nc))).toMatchObject({ codigo: 'CONFLITO' });
    expect(doc.estado.valor).toBe('valido');
    valido(nc);
    expect(doc.anular(nc).valor).toBe('anulado');
    expect(erro(() => nota(doc))).toMatchObject({ codigo: 'CONFLITO' });
  });

  it('em parte, rectifica a linha com o imposto da factura e não a anula', () => {
    const doc = valido(factura({ linhas: [propina(), uniforme(1000, { quantidade: 2 })] }));
    const nc = nota(doc, { partes: [{ ordem: 2, quantidade: 1 }, { ordem: 1, preco: kz(5000) }] });
    expect([nc.natureza, nc.totais.liquido.kwanzas, nc.totais.imposto.kwanzas]).toEqual(['rectificacao', 6000, 140]);
    expect(nc.linhas.map((l) => [l.ordemOriginal, l.imposto.taxa])).toEqual([[2, 14], [1, 0]]);
    expect(erro(() => doc.anular(valido(nc)))).toMatchObject({ codigo: 'REGRA' });
  });

  it('nunca devolve mais do que cada linha tem, somando as notas anteriores', () => {
    const doc = valido(factura({ linhas: [propina(1000), uniforme(1000, { quantidade: 2 })] }));
    const primeira = nota(doc, { partes: [{ ordem: 1, preco: kz(700) }] });
    for (const partes of [[{ ordem: 1, preco: kz(300.01) }], [{ ordem: 1, preco: kz(200) }, { ordem: 1, preco: kz(200) }], [{ ordem: 2, quantidade: 3 }],
      [{ ordem: 2, preco: kz(1140.01) }]]) {
      expect(erro(() => nota(doc, { partes, anteriores: [primeira] }))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/mais do que a linha/) });
    }
    expect(nota(doc, { partes: [{ ordem: 1, preco: kz(300) }, { ordem: 2 }], anteriores: [primeira] }).totais.liquido.kwanzas).toBe(2300);
    expect(erro(() => nota(doc, { partes: [{ ordem: 3 }] }))).toBeInstanceOf(TypeError);
  });

  it('devolve-se em preços com IVA e várias notas somam ao cêntimo o que o encarregado pagou', () => {
    const rubrica = { id: 'r2', nome: 'Uniforme', tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' };
    const doc = valido(factura({ linhas: [LinhaFiscal.daRubrica(rubrica, { regimeIva: 'geral', preco: kz(100) })] }));
    const notas = [];
    for (const preco of [33.33, 33.33, 33.34]) notas.push(nota(doc, { partes: [{ ordem: 1, preco: kz(preco) }], anteriores: [...notas] }));
    expect(notas.map((n) => n.totais.total.kwanzas)).toEqual([33.33, 33.33, 33.34]);
    expect(erro(() => nota(doc, { partes: [{ ordem: 1, preco: kz(0.01) }], anteriores: notas }))).toMatchObject({ codigo: 'REGRA' });
  });

  it('com uma nota por decidir não se anula a factura; com uma rejeitada, sim', () => {
    const doc = valido(factura());
    const parcial = nota(doc, { partes: [{ ordem: 1, preco: kz(1000) }] });
    expect(erro(() => nota(doc, { anteriores: [parcial] }))).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/ainda espera pela AGT/) });
    expect(erro(() => nota(doc, { anteriores: [nota(doc)] }))).toMatchObject({ codigo: 'CONFLITO' });
    const recusada = rejeitado(nota(doc));
    const nova = nota(doc, { anteriores: [recusada], corrige: recusada, serie: serie('NC', { proximo: 2 }) });
    expect([nova.numero, nova.corrige]).toEqual(['NC NC6327S1N/2', 'NC NC6327S1N/1']);
  });

  it('só sobre uma factura válida, com motivo e nunca antes dela', () => {
    for (const doc of [factura(), enviado(factura()), rejeitado(factura())]) expect(erro(() => nota(doc))).toMatchObject({ codigo: 'CONFLITO' });
    const doc = valido(factura());
    expect(erro(() => nota(valido(nota(doc))))).toMatchObject({ codigo: 'REGRA' });
    for (const motivo of ['', '  ', undefined, 'x'.repeat(61)]) expect(erro(() => nota(doc, { motivo }))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => nota(doc, { data: '2027-02-04' }))).toMatchObject({ codigo: 'REGRA' });
    expect(erro(() => nota(doc, { anteriores: [nota(valido(factura({ serie: serie('FR', { proximo: 9 }) })))] }))).toBeInstanceOf(TypeError);
  });

  it('diz o que falta devolver de cada linha, sem contar as notas rejeitadas', () => {
    const doc = valido(factura({ linhas: [propina(1000), uniforme(1000)] }));
    const parte = (preco, d) => nota(doc, { partes: [{ ordem: 2, preco: kz(preco) }], ...d });
    const notas = [parte(140), rejeitado(parte(500))];
    expect(doc.porDevolver(notas).map((d) => d.kwanzas)).toEqual([1000, 1000]);
    expect(doc.porDevolver([]).map((d) => d.kwanzas)).toEqual([1000, 1140]);
  });

  it('uma factura não leva linhas de nota de crédito', () => {
    expect(erro(() => factura({ linhas: [propina().paraCredito(1)] }))).toMatchObject({ codigo: 'REGRA' });
  });
});

describe('Recibo', () => {
  const facturas = () => { const s = serie('FT'); return [propina(), uniforme()].map((l) => valido(factura({ tipo: 'FT', serie: s, linhas: [l] }))); };

  it('junta facturas do mesmo cliente e soma os totais delas', () => {
    const r = recibo(facturas());
    expect([r.numero, r.linhas.length, r.documentos.map((d) => d.numero)]).toEqual(['RG RG6327S1N/1', 0, ['FT FT6327S1N/1', 'FT FT6327S1N/2']]);
    expect(JSON.parse(JSON.stringify(r.totais))).toEqual({ liquido: 46000, imposto: 140, total: 46140 });
  });

  it('abate as notas de crédito e recusa quando nada fica por receber', () => {
    const [f1, f2] = facturas();
    const parcial = nota(f2, { partes: [{ ordem: 1, preco: kz(456) }] });
    const r = recibo([f1, f2], { notasCredito: [parcial] });
    expect([r.totais.liquido.kwanzas, r.totais.imposto.kwanzas, r.documentos[2].totais.liquido.kwanzas]).toEqual([45600, 84, -400]);
    expect(erro(() => recibo([f2], { notasCredito: [nota(f2)] }))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/Não há nada/) });
    expect(erro(() => recibo([f1], { notasCredito: [parcial] }))).toMatchObject({ codigo: 'REGRA' });
  });

  it('não espera pela validação da factura, mas recusa uma rejeitada', () => {
    expect(recibo([factura({ tipo: 'FT' })]).totais.total.kwanzas).toBe(45000);
    expect(erro(() => recibo([rejeitado(factura({ tipo: 'FT' }))]))).toMatchObject({ codigo: 'CONFLITO' });
  });

  it('só facturas FT, sem repetir, do mesmo cliente e já emitidas', () => {
    const [f1, f2] = facturas();
    for (const f of [[], [f1, f1], [factura()], [f1, factura({ tipo: 'FT', cliente: cliente({ nome: 'Outro' }), serie: serie('FT', { proximo: 9 }) })]]) {
      expect(erro(() => recibo(f))).toMatchObject({ codigo: 'REGRA' });
    }
    expect(erro(() => recibo([f2], { data: '2027-02-04' }))).toMatchObject({ codigo: 'REGRA' });
  });
});
