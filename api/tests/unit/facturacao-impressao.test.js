import { describe, it, expect } from 'vitest';
import { CadeiaFiscal, ConteudoFiscal, ImpressaoFiscal } from '../../src/dominio/facturacao/index.js';
import { ImprimirFactura, ImprimirFacturaDoPortal } from '../../src/aplicacao/facturacao/impressao/ImprimirFactura.js';
import { resumir } from '../../src/aplicacao/facturacao/resumir.js';
import { enderecoDeConsulta } from '../../src/infra/facturacao/consultaAgt.js';
import { problemasFacturacao } from '../../src/config/ambiente.js';
import { factura } from '../../src/pdf/documentos/factura.js';
import { recibo } from '../../src/pdf/documentos/recibo.js';
import { modulosQr } from '../../src/pdf/qr.js';
import { linhasPdf, semEspacos, textoPdf } from './apoio/textoPdf.js';

// Facturação electrónica, entrega 10: a factura em papel e o código QR, sem base de dados. NIF e nomes inventados.

const MENCAO = 'Isento nos termos da alínea l) do n.º 1 do artigo 12.º do CIVA';
const linha = (d = {}) => ({ ...Object.fromEntries(ConteudoFiscal.COLUNAS_LINHA.map((c) => [c, null])), ordem: '1', descricao: 'Propina de Outubro', quantidade: '1', unidade: 'UN',
  preco_base: '45000', desconto: '0', taxa: '0', codigo_isencao: 'M21', mencao: MENCAO, liquido: '45000', imposto: '0', ...d });
const uniforme = linha({ ordem: '2', descricao: 'Uniforme', preco_base: '87.719298', taxa: '14', codigo_isencao: null, mencao: null, liquido: '87.71', imposto: '12.29' });
const ASSINATURA = `cab.corpo.${'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'}`;
function documento(d = {}) {
  const base = { ...Object.fromEntries(ConteudoFiscal.COLUNAS.map((c) => [c, null])), id: 'd1', sequencia: '42', numero: 'FR FRA1/42', tipo: 'FR', data: '2026-12-31',
    emitido_em: '2026-12-31T23:30:00.000000', ambiente: 'simulado', contingencia: 'false', formacao: 'false', emissor_nif: '5000000001', emissor_nome: 'Colégio Fictício',
    emissor_morada: 'Rua Inventada, 1', cliente_nome: 'Maria Exemplo', cliente_morada: 'Rua Nenhuma, 2', liquido: '45087.71', imposto: '12.29', total: '45100', versao_programa: '1.0',
    linhas: [linha(), uniforme], assinatura: ASSINATURA, ...d };
  return { ...base, resumo_anterior: null, resumo: CadeiaFiscal.resumoDe(base, null, resumir) };
}
const REGISTO = { numero: 'FR FRA1/42', tipo: 'FR', estado: 'por_enviar', ambiente: 'simulado', aluno_id: 'a1', aluno_nome: 'João Exemplo', numero_processo: '147', recibo_numero: 9, recibo_ano: 2026,
  metodo: 'multicaixa', referencia: 'MCX-1', data_pagamento: '2026-12-30', estabelecimento_nome: 'Sede', estabelecimento_morada: 'Rua Inventada, 1' };
const PROGRAMA = { nome: 'PJschool Facturação', validacao: 'FE/0/AGT/2027' };
const impressao = ({ d = {}, estado = 'por_enviar', ordem = 1, programa = null } = {}) => {
  const doc = documento(d);
  return new ImpressaoFiscal({ documento: doc, estado, ordem, complementos: ImpressaoFiscal.complementos({ ...REGISTO, ambiente: doc.ambiente }, programa) });
};
const paraPdf = (o = {}, formato = 'a4') => impressao(o).paraPdf({ formato, enderecoConsulta: enderecoDeConsulta({ nif: '5000000001', numero: 'FR FRA1/42' }) });
const texto = async (o, formato) => semEspacos(textoPdf(await factura(paraPdf(o, formato))));
const paginas = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('O que o papel diz', () => {
  it('a primeira é o original e as outras são 2.ª via', () => {
    expect(impressao().via).toBe('Original');
    for (const ordem of [2, 3, 50]) expect(impressao({ ordem }).via).toBe('2.ª via, em conformidade com a original');
    expect(() => impressao({ ordem: 0 })).toThrow(/inválida/);
  });

  it('sem valor fiscal em tudo o que não for produção, e também na formação', () => {
    expect(impressao().avisos).toEqual(['SEM VALOR FISCAL']);
    expect(impressao({ d: { ambiente: 'testes' }, programa: PROGRAMA }).avisos).toEqual(['SEM VALOR FISCAL']);
    expect(impressao({ d: { ambiente: 'producao' }, programa: PROGRAMA }).avisos).toEqual([]);
    expect(impressao({ d: { ambiente: 'producao', formacao: 'true' }, programa: PROGRAMA }).avisos).toEqual(['SEM VALOR FISCAL', 'Documento emitido para fins de Formação']);
    expect(impressao({ d: { ambiente: 'producao', contingencia: 'true' }, programa: PROGRAMA, estado: 'anulado' }).avisos)
      .toEqual(['ANULADA', 'Emitido em contingência, pendente de autorização']);
  });

  it('o rodapé só diz «programa validado» em produção, e aí precisa do número da AGT', () => {
    expect(impressao({ programa: PROGRAMA }).rodape).toBe('AKUe · PJschool Facturação 1.0 · Programa ainda não validado pela AGT');
    expect(impressao({ d: { ambiente: 'producao' }, programa: PROGRAMA }).rodape).toBe('AKUe-Processado por programa validado n.º FE/0/AGT/2027 · PJschool Facturação 1.0');
    expect(() => impressao({ d: { ambiente: 'producao' } })).toThrow(/ainda não tem o nome e o número/);
  });

  it('junta o IVA por taxa e por motivo, com somas certas', () => {
    expect(impressao({ d: { linhas: [linha(), uniforme, linha({ liquido: '0.1' }), linha({ liquido: '0.2' })] } }).impostos).toEqual([
      { nome: 'Sem IVA (M21)', mencao: MENCAO, base: 45000.3, imposto: 0 }, { nome: 'IVA 14%', mencao: null, base: 87.71, imposto: 12.29 }]);
  });

  it('não se imprime sem assinatura, rejeitada pela AGT ou se for um recibo; à espera da AGT, sim', () => {
    const exigir = (d) => () => ImpressaoFiscal.exigirImprimivel({ ...REGISTO, ...d });
    expect(exigir({ estado: 'por_assinar' })).toThrow(/a ser assinada/);
    expect(exigir({ estado: 'rejeitado' })).toThrow(/rejeitou/);
    expect(exigir({ tipo: 'RG' })).toThrow(/só imprime facturas e notas de crédito/);
    expect(exigir({ tipo: 'NC' })).not.toThrow();
    expect(exigir({ tipo: 'NC', numero: 'NC NCA1/3', estado: 'rejeitado' })).toThrow('A AGT rejeitou a nota de crédito NC NCA1/3');
    for (const estado of ['por_enviar', 'parado', 'enviado', 'valido', 'anulado']) expect(exigir({ estado })).not.toThrow();
  });
});

describe('Nota de crédito e documento que substitui outro', () => {
  const NC = { numero: 'NC NCA1/3', tipo: 'NC', referencia_numero: 'FR FRA1/42', natureza: 'anulacao', motivo: 'Pagamento em duplicado' };

  it.each(['a4', 'talao'])('em %s diz a factura, o motivo e o que lhe faz, e tem onde o cliente assinar', async (formato) => {
    const nota = await texto({ d: NC }, formato);
    for (const t of ['NOTA DE CRÉDITO', 'NC NCA1/3', 'Anulação da factura FR FRA1/42, no que ela ainda valia.', 'Pagamento em duplicado', 'Tomei conhecimento desta nota de crédito.',
      'Assinatura do cliente', 'SEM VALOR FISCAL', 'a AGT não tem esta nota de crédito']) expect(nota).toContain(semEspacos(t));
    expect(nota).not.toContain(semEspacos('Multicaixa'));
    // A lei manda escrever «anulação» ou «rectificação» em todas, também na que abate um mês de um adiantamento
    expect(await texto({ d: { ...NC, natureza: 'rectificacao', referencia_numero: 'FA FAA1/2', mes: '2027-04-01' } }, formato))
      .toContain(semEspacos('Rectificação da factura de adiantamento FA FAA1/2: abate Abril de 2027, que já tem a sua factura.'));
    expect(await texto({ d: { ...NC, natureza: 'rectificacao' } }, formato)).toContain(semEspacos('Rectificação da factura FR FRA1/42: devolve parte dela.'));
  });

  it.each(['a4', 'talao'])('em %s, a factura nova diz qual substitui, e as outras não dizem nada disso', async (formato) => {
    expect(await texto({ d: { corrige_numero: 'FR FRA1/41' } }, formato)).toContain(semEspacos('Substitui FR FRA1/41, que não foi aceite pela AGT.'));
    const normal = await texto({}, formato);
    for (const t of ['Substitui', 'Tomei conhecimento', 'Anulação', 'Rectificação']) expect(normal).not.toContain(semEspacos(t));
  });

  it('no rodapé, um número comprido e a página ficam numa linha só, e o texto fiscal também', async () => {
    const numero = 'NC NC27SN0QHXBEV10N/123456';
    const d = paraPdf({ d: { ...NC, numero } });
    const linhas = linhasPdf(await factura(d)).map(semEspacos);
    expect(linhas).toContain(semEspacos(`${numero} · Página 1 de 1`));
    expect(linhas).toContain(semEspacos(d.rodape));
  });

  it('cabe numa página de A4, e uma com muitas linhas não parte a assinatura', async () => {
    expect(paginas(await factura(paraPdf({ d: NC })))).toBe(1);
    const linhas = Array.from({ length: 24 }, (_, i) => linha({ ordem: String(i + 1) }));
    expect(paginas(await factura(paraPdf({ d: { ...NC, linhas } })))).toBe(2);
  });

  it('o ficheiro tem o nome do que é', () => {
    expect(ImpressaoFiscal.nomeDoFicheiro('NC NCA1/3', 'a4')).toBe('nota-credito-NC-NCA1-3.pdf');
  });
});

describe('O código QR', () => {
  it('abre a consulta da AGT com o NIF e o número, os espaços como %20', () => {
    expect(enderecoDeConsulta({ nif: '5000000001', numero: 'FR FR6327S1N/42' }))
      .toBe('https://quiosqueagt.minfin.gov.ao/facturacao-eletronica/consultar-fe?emissor=5000000001&document=FR%20FR6327S1N/42');
    expect(enderecoDeConsulta({ nif: '1', numero: 'FR A&B=C/1' })).toMatch(/document=FR%20A%26B%3DC\/1$/);
  });

  it('usa a menor versão em que o endereço cabe, com os três cantos no sítio', () => {
    const { lado, barras } = modulosQr(enderecoDeConsulta({ nif: '5000000001', numero: 'FR FR6327S1N/42' }));
    expect(lado).toBe(45); // versão 7: na 4, que o decreto indica, só cabem 62 caracteres
    const preto = (l, c) => barras.some((b) => b.linha === l && c >= b.coluna && c < b.coluna + b.largura);
    for (const [l, c] of [[0, 0], [0, lado - 7], [lado - 7, 0]]) {
      for (let i = 0; i < 7; i++) expect([preto(l, c + i), preto(l + 6, c + i), preto(l + i, c), preto(l + i, c + 6)]).toEqual([true, true, true, true]);
      expect([preto(l + 1, c + 1), preto(l + 3, c + 3)]).toEqual([false, true]);
    }
    expect(modulosQr('x'.repeat(62)).lado).toBe(33); // a versão 4
    expect(modulosQr('x'.repeat(63)).lado).toBe(37);
  });
});

describe('O PDF', () => {
  it.each(['a4', 'talao'])('em %s leva tudo o que a lei pede', async (formato) => {
    const t = await texto({}, formato);
    for (const parte of ['Colégio Fictício', 'NIF 5000000001', 'Rua Inventada, 1', 'FACTURA-RECIBO', 'FR FRA1/42', 'Original', 'SEM VALOR FISCAL', 'Maria Exemplo', 'Consumidor final',
      'Rua Nenhuma, 2', 'João Exemplo', 'Propina de Outubro', '45 000,00', '87,719298', 'M21', MENCAO, '14%', '12,29', '45 100,00 Kz', 'quarenta e cinco mil e cem kwanzas',
      '30/12/2026', 'Multicaixa Express, ref. MCX-1', '9/2026', 'Programa ainda não validado pela AGT', 'a AGT não tem esta factura']) {
      expect(t, parte).toContain(semEspacos(parte));
    }
    // A hora é a de Angola: 23:30 em UTC já é o dia seguinte
    expect(t).toContain('01/01/2027às00:30');
  });

  it('em produção não diz «sem valor fiscal» e leva o número da validação', async () => {
    for (const formato of ['a4', 'talao']) {
      const t = await texto({ d: { ambiente: 'producao', cliente_nif: '5000000077' }, programa: PROGRAMA, ordem: 2 }, formato);
      expect(t).not.toMatch(/SEMVALORFISCAL|ensaio/);
      expect(t).toContain('AKUe-Processadoporprogramavalidadon.ºFE/0/AGT/2027');
      expect(t).toContain('2.ªvia,emconformidadecomaoriginal');
      expect(t).toContain('5000000077');
    }
  });

  it('com muitas linhas, o A4 passa de página sem perder nenhuma e repete o aviso e o rodapé; o talão é uma só tira', async () => {
    const linhas = Array.from({ length: 60 }, (_, i) => linha({ ordem: String(i + 1), descricao: `Cobrança número ${i + 1}, com um texto que passa para a linha de baixo` }));
    for (const [formato, folhas] of [['a4', 4], ['talao', 1]]) {
      const pdf = await factura(paraPdf({ d: { linhas } }, formato));
      const t = semEspacos(textoPdf(pdf));
      expect(paginas(pdf)).toBe(folhas);
      for (let i = 1; i <= 60; i++) expect(t).toContain(`Cobrançanúmero${i},`);
      if (formato === 'a4') {
        expect(t).toContain('Página4de4');
        expect(t.match(/Programaaindanãovalidado/g)).toHaveLength(4);
        expect(t.match(/SEMVALORFISCAL/g)).toHaveLength(5); // a marca em cada folha e a faixa no topo
      }
    }
  });

  it('o recibo de uma escola que factura diz que não serve de factura; o das outras fica como estava', async () => {
    const d = { numeroTexto: '1/2026', pagador: 'Maria', aluno: { nome: 'João', numeroProcesso: '1' }, valorTotal: 100, itens: [{ descricao: 'Propina', valor: 100, multa: 0 }],
      metodo: 'numerario', data: '2026-12-30', escola: { nome: 'Colégio' }, registadoPor: 'Ana' };
    expect(semEspacos(textoPdf(await recibo({ ...d, naoServeDeFactura: true })))).toContain('nãoservedefactura');
    expect(semEspacos(textoPdf(await recibo({ ...d, naoServeDeFactura: false })))).not.toContain('factura');
  });
});

describe('Imprimir', () => {
  const u = { id: 'u1', escolaId: 'e1' };
  /** Uma base de dados falsa: as impressões guardadas e o que se pediu para desenhar. */
  function montar({ registo = {}, doc = documento(), assinaturaConfere = () => true, antesDeRegistar = () => {}, pdf = async () => 'PDF' } = {}) {
    const impressas = [];
    const desenhadas = [];
    const eventos = [];
    const consultas = {
      factura: async () => ({ ...REGISTO, ...registo }),
      anteriores: async () => ({ impressas: impressas.length, complementos: impressas[0]?.complementos ?? null }),
      registar: async (_e, i) => { antesDeRegistar(impressas); if (impressas.some((x) => x.ordem === i.ordem)) return false; impressas.push(i); return true; },
    };
    const deps = { repositorio: { consultas, emTransaccao: (fn) => fn(consultas, { registar: (e) => eventos.push(e.registoAuditoria()) }) }, integridade: { documento: async () => doc },
      resumir, assinaturaConfere, enderecoDeConsulta, pdf: (d) => { desenhadas.push(d); return pdf(); },
      portal: { alunosPermitidos: async () => [{ id: 'a1' }], exigirPropinasVisiveis: async () => {} } };
    return { deps, impressas, desenhadas, eventos, caso: new ImprimirFactura(deps) };
  }
  const pedido = { documentoId: 'd1', formato: 'a4' };

  it('o original, depois a 2.ª via com os mesmos nomes, e cada uma na auditoria', async () => {
    const registo = {};
    const m = montar({ registo });
    expect(await m.caso.executar(u, pedido)).toEqual({ nome: 'factura-FR-FRA1-42.pdf', pdf: 'PDF' });
    m.deps.repositorio.consultas.factura = async () => ({ ...REGISTO, aluno_nome: 'Nome Corrigido', estabelecimento_morada: 'Rua Nova' });
    expect((await m.caso.executar(u, { ...pedido, formato: 'talao' })).nome).toBe('factura-FR-FRA1-42-talao.pdf');
    expect(m.desenhadas.map((d) => [d.via.slice(0, 5), d.aluno.nome, d.estabelecimento.morada])).toEqual([['Origi', 'João Exemplo', 'Rua Inventada, 1'], ['2.ª v', 'João Exemplo', 'Rua Inventada, 1']]);
    expect(m.eventos.map((e) => e.depois)).toEqual([{ factura: 'FR FRA1/42', impressao: 1, formato: 'a4' }, { factura: 'FR FRA1/42', impressao: 2, formato: 'talao' }]);
  });

  it('se o PDF falhar, o original não se gasta', async () => {
    const m = montar({ pdf: async () => { throw new Error('sem memória'); } });
    await expect(m.caso.executar(u, pedido)).rejects.toThrow('sem memória');
    expect([m.impressas, m.eventos]).toEqual([[], []]);
  });

  it('se outro pedido ficar com o original pelo meio, este sai como 2.ª via; se nunca conseguir, desiste', async () => {
    let vezes = 0;
    const m = montar({ antesDeRegistar: (l) => { if (!vezes++) l.push({ ordem: 1, complementos: { ...ImpressaoFiscal.complementos(REGISTO, null) } }); } });
    await m.caso.executar(u, pedido);
    expect(m.desenhadas.map((d) => d.via)).toEqual(['Original', '2.ª via, em conformidade com a original']);
    const sempre = montar({ antesDeRegistar: (l) => l.push({ ordem: l.length + 1, complementos: ImpressaoFiscal.complementos(REGISTO, null) }) });
    await expect(sempre.caso.executar(u, pedido)).rejects.toThrow(/Tente de novo/);
    expect(sempre.eventos).toEqual([]);
  });

  it('uma factura alterada por fora, ou com a assinatura errada, não se imprime', async () => {
    for (const o of [{ doc: { ...documento(), total: '1' } }, { doc: { ...documento(), linhas: [linha({ descricao: 'Outra' })] } }, { assinaturaConfere: () => false }]) {
      const m = montar(o);
      await expect(m.caso.executar(u, pedido)).rejects.toThrow(/não corresponde ao que foi emitido/);
      expect(m.impressas).toEqual([]);
    }
  });

  it('no portal, só a dos próprios alunos e só com as propinas à vista', async () => {
    const m = montar();
    await new ImprimirFacturaDoPortal(m.deps).executar(u, pedido);
    m.deps.portal.alunosPermitidos = async () => [{ id: 'outro' }];
    await expect(new ImprimirFacturaDoPortal(m.deps).executar(u, pedido)).rejects.toMatchObject({ codigo: 'NAO_ENCONTRADO' });
    m.deps.portal.exigirPropinasVisiveis = async () => { throw new Error('escondidas'); };
    await expect(new ImprimirFacturaDoPortal(m.deps).executar(u, pedido)).rejects.toThrow('escondidas');
    expect(m.impressas).toHaveLength(1);
  });
});

describe('Configuração', () => {
  it('o nome e o número do programa vão os dois ou nenhum', () => {
    expect(problemasFacturacao({})).toEqual([]);
    expect(problemasFacturacao({ FACTURACAO_PROGRAMA_NOME: 'x', FACTURACAO_PROGRAMA_VALIDACAO: 'y' })).toEqual([]);
    expect(problemasFacturacao({ FACTURACAO_PROGRAMA_NOME: 'x' })).toEqual([expect.stringMatching(/ou estão as duas ou nenhuma/)]);
  });
});
