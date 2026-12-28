import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { Nif, DadosFiscais, Estabelecimento } from '../../src/dominio/facturacao/index.js';
import {
  ObterDadosFiscais, GravarDadosFiscais, CriarEstabelecimento, ActualizarEstabelecimento,
} from '../../src/aplicacao/facturacao/index.js';

// Facturação electrónica, entrega 1: o domínio e os casos de uso com um repositório falso. O isolamento entre escolas
// prova-se com a base de dados em tests/integracao/facturacao-dados-fiscais.test.js. Todos os NIF são inventados.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1' };
const erro = async (f) => { try { await f(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const DADOS = { nif: '5000000001', nomeFiscal: 'Colégio Fictício, Lda', moradaFiscal: 'Rua Inventada, 1, Lubango', regimeIva: 'geral' };

describe('Nif', () => {
  it('aceita 10 algarismos ou o número do B.I., com espaços, pontos, hífenes e minúsculas', () => {
    expect(Nif.de(' 5000 000.001 ').valor).toBe('5000000001');
    expect(Nif.de('000000000xx-000').valor).toBe('000000000XX000');
    expect(Object.isFrozen(Nif.de('5000000001'))).toBe(true);
  });

  it.each(['', null, undefined, '999999999', '500000000', '50000000012', 'ABCDEFGHIJ', '000000000X0000'])('recusa %s', async (n) => {
    expect(await erro(() => Nif.de(n))).toMatchObject({ codigo: 'REGRA', message: expect.stringMatching(/NIF inválido/) });
  });
});

describe('DadosFiscais', () => {
  it('grava o que não foi preenchido como vazio e factura-recibo por omissão', () => {
    expect(DadosFiscais.gravar({ ...DADOS, codigoActividade: '', adesaoAgtEm: '' }, { limite: '2026-12-27' }).paraLinha()).toEqual({
      nif: '5000000001', nome_fiscal: DADOS.nomeFiscal, morada_fiscal: DADOS.moradaFiscal, regime_iva: 'geral',
      codigo_actividade: null, adesao_agt_em: null, modo: 'factura_recibo', multa_iva: 'segue_servico', adiantados: 'factura_adiantamento',
      cabinda_taxa_bens: 1, cabinda_servicos: 'nacional', papel_data: 'registo', recusa_comprador: 'mantem', restauracao_condicoes: [],
    });
  });

  it('recusa uma adesão à AGT no futuro', async () => {
    const gravar = (adesaoAgtEm) => () => DadosFiscais.gravar({ ...DADOS, adesaoAgtEm }, { limite: '2026-12-27' });
    expect((await erro(gravar('2026-12-28'))).message).toMatch(/depois de hoje/);
    expect(gravar('2026-12-27')().paraLinha().adesao_agt_em).toBe('2026-12-27');
  });

  it('um regime ou um modo fora da lista é um erro de programação', async () => {
    expect(await erro(() => new DadosFiscais({ ...DADOS, regimeIva: 'outro' }))).toBeInstanceOf(TypeError);
    expect(await erro(() => new DadosFiscais({ ...DADOS, modo: 'outro' }))).toBeInstanceOf(TypeError);
  });

  it('diz o que falta para facturar, pela ordem em que se trata', () => {
    const sede = (d) => new Estabelecimento({ nome: 'Sede', morada: 'Rua Inventada, 1', ...d });
    const completos = new DadosFiscais({ ...DADOS, codigoActividade: '85100', adesaoAgtEm: '2026-12-01' });
    expect(DadosFiscais.emFalta(null, [])).toEqual(['dados_fiscais', 'estabelecimento']);
    expect(DadosFiscais.emFalta(new DadosFiscais(DADOS), [sede()])).toEqual(['codigo_actividade', 'adesao_agt', 'codigo_estabelecimento']);
    expect(DadosFiscais.emFalta(completos, [sede({ codigoAgt: '1', activo: false })])).toEqual(['estabelecimento']);
    expect(DadosFiscais.emFalta(completos, [sede({ codigoAgt: '1' })])).toEqual([]);
    expect(DadosFiscais.emFalta(completos, [sede({ codigoAgt: '1' })], 2)).toEqual(['rubricas']);
  });
});

describe('Estabelecimento', () => {
  it('muda só o que vem e um código vazio apaga-o', () => {
    const e = new Estabelecimento({ nome: 'Sede', morada: 'Rua Inventada, 1', codigoAgt: '7' });
    e.alterar({ nome: 'Edifício A' });
    expect(e.paraLinha()).toEqual({ nome: 'Edifício A', morada: 'Rua Inventada, 1', codigo_agt: '7', activo: true });
    e.alterar({ codigoAgt: '' });
    expect(e.codigoAgt).toBeNull();
    expect(e.prontoParaFacturar).toBe(false);
  });
});

function facturacaoFalsa({ ligada = true, dados = null, estabelecimentos = [] } = {}) {
  const registo = { gravados: [], auditoria: [] };
  const uow = {
    ligada: async () => ligada,
    dadosFiscais: async () => dados,
    gravarDadosFiscais: async (escolaId, linha, por) => { registo.gravados.push({ escolaId, linha, por }); dados = { ...linha, ambiente: 'simulado' }; },
    estabelecimentos: async () => estabelecimentos,
    rubricasPorConfirmar: async () => 0, emCabinda: async () => false,
    ultimaVerificacao: async () => null,
    estabelecimento: async (id) => estabelecimentos.find((e) => e.id === id) ?? null,
    estabelecimentoRepetido: async (_escola, linha, excepto) => estabelecimentos.find((e) => e.id !== excepto
      && (e.nome.toLowerCase() === linha.nome.toLowerCase() || (e.codigo_agt && e.codigo_agt === linha.codigo_agt))) ?? null,
    criarEstabelecimento: async (escolaId, linha, por) => { registo.gravados.push({ escolaId, linha, por }); return { id: 'novo' }; },
    actualizarEstabelecimento: async (id, escolaId, linha, por) => { registo.gravados.push({ id, escolaId, linha, por }); },
  };
  const repositorio = {
    consultas: uow,
    emTransaccao: async (fn) => {
      const eventos = new EventosDaOperacao();
      const r = await fn(uow, eventos);
      registo.auditoria.push(...eventos.pendentes.map((e) => e.registoAuditoria()));
      return r;
    },
  };
  return { deps: { repositorio, relogio: { limite: () => '2026-12-27' } }, registo };
}

describe('Casos de uso dos dados fiscais', () => {
  it('com o módulo desligado, recusam ler e gravar', async () => {
    const { deps, registo } = facturacaoFalsa({ ligada: false });
    const pedidos = [
      () => new ObterDadosFiscais(deps).executar(director), () => new GravarDadosFiscais(deps).executar(director, DADOS),
      () => new CriarEstabelecimento(deps).executar(director, { nome: 'Sede', morada: 'Rua Inventada, 1' }),
      () => new ActualizarEstabelecimento(deps).executar(director, 'x', { nome: 'Sede' }),
    ];
    for (const p of pedidos) expect(await erro(p)).toMatchObject({ codigo: 'PROIBIDO', message: expect.stringMatching(/não está ligada/) });
    expect(registo).toEqual({ gravados: [], auditoria: [] });
  });

  it('gravar usa a escola do utilizador e deixa os dados anteriores na auditoria', async () => {
    const { deps, registo } = facturacaoFalsa();
    const caso = new GravarDadosFiscais(deps);
    // Uma escola enviada no corpo não conta
    const r = await caso.executar(director, { ...DADOS, escolaId: 'e2' });
    expect(r.dados).toMatchObject({ nif: '5000000001', regimeIva: 'geral', ambiente: 'simulado' });
    await caso.executar(director, { ...DADOS, regimeIva: 'simplificado' });
    expect(registo.gravados.map((g) => [g.escolaId, g.por])).toEqual([['e1', 'u1'], ['e1', 'u1']]);
    expect(registo.auditoria[0]).toMatchObject({ entidadeId: 'e1', accao: 'gravar_dados_fiscais', antes: null });
    expect(registo.auditoria[1]).toMatchObject({ antes: { regime_iva: 'geral' }, depois: { regime_iva: 'simplificado' } });
  });

  it('recusa nome e código repetidos, mas deixa gravar o próprio', async () => {
    const sede = { id: 's', nome: 'Sede', morada: 'Rua Inventada, 1', codigo_agt: '1', activo: true };
    const { deps, registo } = facturacaoFalsa({ estabelecimentos: [sede] });
    const criar = (d) => () => new CriarEstabelecimento(deps).executar(director, { morada: 'Rua Inventada, 2', ...d });
    expect(await erro(criar({ nome: 'SEDE' }))).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/nome «Sede»/) });
    expect(await erro(criar({ nome: 'Anexo', codigoAgt: '1' }))).toMatchObject({ codigo: 'CONFLITO', message: expect.stringMatching(/código 1/) });
    expect(await new ActualizarEstabelecimento(deps).executar(director, 's', { activo: false }))
      .toEqual({ id: 's', nome: 'Sede', morada: 'Rua Inventada, 1', codigoAgt: '1', activo: false });
    expect(registo.auditoria).toHaveLength(1);
  });

  it('um estabelecimento que não é da escola não existe', async () => {
    expect(await erro(() => new ActualizarEstabelecimento(facturacaoFalsa().deps).executar(director, 'outro', { nome: 'Meu' })))
      .toMatchObject({ codigo: 'NAO_ENCONTRADO' });
  });
});
