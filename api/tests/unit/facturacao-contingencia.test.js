import { describe, it, expect } from 'vitest';
import { Conferencia, DadosFiscais, DocumentoFiscal, ClienteFiscal, FacturaDeOrigem, LinhaFiscal, Serie, SeriesNecessarias, SituacaoDaEmissao } from '../../src/dominio/facturacao/index.js';
import { Dinheiro } from '../../src/dominio/partilhado/Dinheiro.js';
import { RegistarReposicao } from '../../src/aplicacao/facturacao/RegistarReposicao.js';

// Facturação electrónica, entrega 12: as regras das falhas, sem base de dados. Dados inventados.

const AGORA = new Date('2027-05-10T10:00:00Z');
const ha = (dias, minutos = 0) => new Date(AGORA.getTime() - dias * 86400000 - minutos * 60000);

describe('Situação da emissão', () => {
  const s = (d = {}) => new SituacaoDaEmissao({ agora: AGORA, ...d });

  it('sem facturas à espera, está tudo bem', () => {
    expect(s()).toMatchObject({ impedimento: null, contingencia: false, diasSemComunicar: 0, nivel: null });
    expect(() => s().exigirAberta()).not.toThrow();
  });

  it('avisa aos 30 dias e aos 50, e só pára depois dos 60', () => {
    const nivel = (dias, minutos) => { const x = s({ semRespostaDesde: ha(dias, minutos) }); return [x.nivel, x.impedimento]; };
    expect(nivel(29, 1439)).toEqual([null, null]);
    expect(nivel(30)).toEqual(['aviso', null]);
    expect(nivel(50)).toEqual(['grave', null]);
    expect(nivel(60)).toEqual(['grave', null]); // a lei diz «superior a 60 dias»
    expect(nivel(60, 1)).toEqual(['bloqueio', 'sem_comunicacao']);
  });

  it('entra em contingência ao fim de uma hora sem entregar, e fica até a AGT voltar a receber', () => {
    expect(s({ semEntregaDesde: ha(0, 59) }).contingencia).toBe(false);
    expect(s({ semEntregaDesde: ha(0, 60) }).contingencia).toBe(true);
    expect(s({ contingenciaAberta: true }).contingencia).toBe(true);
    // Só se regista a que começa: a que já estava aberta pode acabar neste instante, e abria-se outra
    expect(s({ semEntregaDesde: ha(0, 59) }).contingenciaPorRegistar).toBe(false);
    expect(s({ semEntregaDesde: ha(0, 60) }).contingenciaPorRegistar).toBe(true);
    expect(s({ semEntregaDesde: ha(0, 60), contingenciaAberta: true }).contingenciaPorRegistar).toBe(false);
    expect(s({ semRespostaDesde: ha(2) }).contingencia).toBe(false); // não responder a uma pergunta não chega
  });

  it('o mais grave diz-se primeiro, e cada um diz porquê', () => {
    const tudo = { integra: false, reposicao: true, semRespostaDesde: ha(90) };
    expect(s(tudo).impedimento).toBe('emissao_parada');
    expect(s({ ...tudo, integra: true }).impedimento).toBe('reposicao');
    expect(() => s(tudo).exigirAberta()).toThrow(/verificação das facturas/);
    expect(() => s({ reposicao: true }).exigirAberta()).toThrow(/reposta uma cópia/);
    expect(() => s({ semRespostaDesde: ha(61) }).exigirAberta()).toThrow(/mais de 60 dias/);
  });

  it('um relógio atrasado não dá tempo negativo', () => {
    expect(s({ semRespostaDesde: ha(-3), semEntregaDesde: ha(-3) })).toMatchObject({ diasSemComunicar: 0, contingencia: false });
  });
});

describe('Séries necessárias', () => {
  const serie = (d) => new Serie({ tipo: 'FR', ano: 2027, estabelecimentoId: 'e1', codigo: 'FR1', ultimo: 1000, ...d });

  it('as do ano seguinte, só depois de 15 de Dezembro', () => {
    expect(SeriesNecessarias.anos('2027-01-01')).toEqual([2027]);
    expect(SeriesNecessarias.anos('2027-12-15')).toEqual([2027]);
    expect(SeriesNecessarias.anos('2027-12-16')).toEqual([2027, 2028]);
    expect(SeriesNecessarias.anos('2027-12-31')).toEqual([2027, 2028]);
  });

  it('sete por estabelecimento e por ano, e pede só as que faltam', () => {
    const hoje = '2027-03-01';
    const faltam = (series, estabelecimentos = ['e1']) => SeriesNecessarias.emFalta({ hoje, estabelecimentos, series });
    expect(faltam([])).toHaveLength(7);
    expect(faltam([], ['e1', 'e2'])).toHaveLength(14);
    expect(faltam([], [])).toEqual([]);
    expect(faltam([serie()])).toEqual(expect.not.arrayContaining([expect.objectContaining({ tipo: 'FR', contingencia: false, recuperacao: false })]));
    expect(faltam([serie({ ano: 2026 })])).toHaveLength(7); // a do ano passado não serve
    expect(faltam([serie({ recuperacao: true }), ...['FR', 'NC', 'FA'].flatMap((tipo) => [serie({ tipo }), serie({ tipo, contingencia: true })])])).toEqual([]);
  });

  it('uma a chegar ao fim conta como em falta, a não ser que já haja a seguinte', () => {
    const fim = serie({ proximo: 802, estado: 'U', ultimaEmissaoEm: AGORA });
    expect(fim.quaseNoFim).toBe(true);
    expect(serie({ proximo: 801, estado: 'U', ultimaEmissaoEm: AGORA }).quaseNoFim).toBe(false);
    const normal = (series) => SeriesNecessarias.emFalta({ hoje: '2027-03-01', estabelecimentos: ['e1'], series }).some((u) => u.tipo === 'FR' && !u.contingencia && !u.recuperacao);
    expect(normal([fim])).toBe(true);
    expect(normal([fim, serie()])).toBe(false);
    // Numa série enorme, basta quando faltam 500
    expect(serie({ ultimo: 2147483647, proximo: 2147483000, estado: 'U', ultimaEmissaoEm: AGORA }).quaseNoFim).toBe(false);
    expect(serie({ ultimo: 2147483647, proximo: 2147483149, estado: 'U', ultimaEmissaoEm: AGORA }).quaseNoFim).toBe(true);
  });

  it('uma série é de um só uso', () => {
    expect(() => serie({ contingencia: true, recuperacao: true })).toThrow(TypeError);
    expect(() => serie({ formacao: true, recuperacao: true })).toThrow(TypeError);
  });
});

describe('A factura de origem', () => {
  it('o mesmo papel escrito de duas maneiras é o mesmo', () => {
    const linha = FacturaDeOrigem.doPapel({ serie: ' A  2027 ', numero: '00123', data: '2027-02-26', autorizacao: ' AGT  12/2027 ' }).paraLinha();
    expect(linha).toEqual({ origem: 'M', origem_serie: 'A 2027', origem_numero: '123', origem_data: '2027-02-26', origem_autorizacao: 'AGT 12/2027' });
    expect(FacturaDeOrigem.daLinha(linha).paraLinha()).toEqual(linha);
    expect(FacturaDeOrigem.doPapel({ serie: 'A', numero: '0', data: '2027-02-26', autorizacao: 'AGT 12/2027' }).numero).toBe('0');
    expect(FacturaDeOrigem.daLinha({ origem: null })).toBeNull();
  });
  it('lê o número completo do duplicado', () => {
    const f = FacturaDeOrigem.doDuplicado({ numero: ' FR FRA1/43 ', data: '2027-02-26' });
    expect([f.papel, f.serie, f.numero, f.numeroCompleto, String(f)]).toEqual([false, 'FRA1', '43', 'FR FRA1/43', 'factura FR FRA1/43']);
    expect(FacturaDeOrigem.doDuplicado({ numero: 'FRA1/43', data: '2027-02-26' }).numeroCompleto).toBe('FR FRA1/43');
    expect(() => FacturaDeOrigem.doDuplicado({ numero: 'FA FAA1/3', data: '2027-02-26' })).toThrow(/fale com ela/); // só a equipa a recupera
    for (const numero of ['43', 'NC NCA1/3', 'FR FRA1', 'FR FRA1/43/2']) expect(() => FacturaDeOrigem.doDuplicado({ numero, data: '2027-02-26' })).toThrow(/como está no duplicado/);
  });
  it('sem série, número, data ou autorização não serve', () => {
    for (const mau of [{ serie: ' ' }, { numero: 'A1' }, { numero: '' }, { data: '26/02/2027' }, { autorizacao: ' ' }, { autorizacao: undefined }]) {
      expect(() => FacturaDeOrigem.doPapel({ serie: 'A', numero: '1', data: '2027-02-26', autorizacao: 'AGT 12/2027', ...mau })).toThrow();
    }
    expect(() => new FacturaDeOrigem({ origem: 'X', serie: 'A', numero: '1', data: '2027-02-26' })).toThrow(TypeError);
  });

  const escola = new DadosFiscais({ nif: '5000000001', nomeFiscal: 'Colégio Fictício', moradaFiscal: 'Rua Inventada, 1', regimeIva: 'geral' });
  const linhas = [LinhaFiscal.daRubrica({ id: 'r1', nome: 'Uniforme', tipo_operacao: 'TB', tratamento_iva: 'taxa_normal' }, { regimeIva: 'geral', preco: Dinheiro.kwanzas(1500) })];
  const emitir = (serie, origem, d = {}) => DocumentoFiscal.emitirFactura({ tipo: 'FR', serie, data: '2027-03-01', escola, linhas, origem, cliente: new ClienteFiscal({ nome: 'Fulana de Tal' }), ...d });
  const papel = FacturaDeOrigem.doPapel({ serie: 'A', numero: '1', data: '2027-02-26', autorizacao: 'AGT 12/2027' });
  const serie = (d) => new Serie({ tipo: 'FR', ano: 2027, estabelecimentoId: 'e1', codigo: 'FRM', ultimo: 10, ...d });

  it('só entra na série das recuperadas, e a série das recuperadas só serve para isso', () => {
    const daRecuperacao = serie({ recuperacao: true });
    expect(emitir(daRecuperacao, papel).paraLinha()).toMatchObject({ numero: 'FR FRM/1', origem: 'M', origem_numero: '1' });
    const normal = serie();
    expect(() => emitir(normal, papel)).toThrow(/não serve para facturas que já existiam/);
    expect(() => emitir(daRecuperacao, null)).toThrow(/só serve para facturas que já existiam/);
    expect([normal.proximo, daRecuperacao.proximo]).toEqual([1, 2]); // uma recusa não gasta número
    expect(() => emitir(daRecuperacao, FacturaDeOrigem.doPapel({ serie: 'A', numero: '2', data: '2027-03-02', autorizacao: 'AGT 12/2027' }))).toThrow(/futura/);
  });
  it('quem vem no lugar de uma rejeitada leva o mesmo papel', () => {
    const s = serie({ recuperacao: true });
    const antiga = emitir(s, papel);
    antiga.assinar(); antiga.enviar(); antiga.rejeitar([{ codigo: 'E11', descricao: '' }]);
    expect(emitir(s, undefined, { corrige: antiga }).origem).toBe(papel);
  });
});

describe('Conferência com a AGT', () => {
  const nossa = (n, d = {}) => ({ id: `d${n}`, numero: `FR A/${n}`, estado: 'valido', total: '1500.00', ...d });
  const dela = (n, d = {}) => ({ numero: `FR A/${n}`, tipo: 'FR', data: '2027-03-01', total: '1500.00', comprador: 'nada', ...d });

  it('iguais, não há nada a dizer', () => {
    expect(Conferencia.comparar({ aqui: [nossa(1), nossa(2, { estado: 'anulado' })], naAgt: [dela(1), dela(2, { comprador: 'aceitou' })] })).toEqual([]);
  });
  it('diz o que falta de cada lado, o que não bate e o que o comprador recusou', () => {
    const r = Conferencia.comparar({ aqui: [nossa(1), nossa(2), nossa(3)], naAgt: [dela(2, { total: '1500.01' }), dela(3, { comprador: 'recusou' }), dela(4)] });
    expect(r).toEqual([
      { tipo: 'valor', numero: 'FR A/2', documentoId: 'd2', totalAgt: '1500.01' }, { tipo: 'comprador', numero: 'FR A/3', documentoId: 'd3', totalAgt: '1500.00' },
      { tipo: 'so_na_agt', numero: 'FR A/4', documentoId: null, totalAgt: '1500.00' }, { tipo: 'falta_na_agt', numero: 'FR A/1', documentoId: 'd1', totalAgt: null }]);
  });
  it('das que ainda não chegaram à AGT, ou que ela rejeitou, não se espera que as tenha', () => {
    const aqui = ['por_assinar', 'por_enviar', 'parado', 'enviado', 'rejeitado'].map((estado, i) => nossa(i, { estado }));
    expect(Conferencia.comparar({ aqui, naAgt: [] })).toEqual([]);
    expect(() => Conferencia.comparar({ aqui: [nossa(1, { estado: 'outro' })], naAgt: [] })).toThrow(TypeError);
  });
  it('a última volta é depois dos dois meses que o comprador tem', () => {
    expect(Conferencia.VOLTAS.at(-1)).toBeGreaterThan(60);
    expect(Conferencia.VOLTAS[0]).toBe(1);
  });
});

describe('Registar que se repôs uma cópia', () => {
  it('fecha todas as escolas com séries e conta as anteriores', async () => {
    const vistos = [];
    const caso = new RegistarReposicao({ escolas: async () => [{ id: '1', codigo: 'A' }, { id: '2', codigo: 'B' }], agora: () => AGORA,
      abrir: async (id, d) => { vistos.push([id, d.copiaDe.toISOString(), d.causa]); return { ordem: d.ordem }; } });
    expect(await caso.executar({ copiaDe: '2027-05-10T02:00:00+01:00', jaHouve: 2 })).toEqual([{ codigo: 'A', ordem: 3 }, { codigo: 'B', ordem: 3 }]);
    expect(vistos).toEqual([['1', '2027-05-10T01:00:00.000Z', 'registada'], ['2', '2027-05-10T01:00:00.000Z', 'registada']]);
    await expect(caso.executar({ copiaDe: '2027-05-10T02:00:00' })).rejects.toThrow(/com o fuso/);
    await expect(caso.executar({ copiaDe: '2027-05-11T02:00:00Z' })).rejects.toThrow(/futuro/);
  });
});
