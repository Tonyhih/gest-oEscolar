import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  ActualizarDefinicoes, ResumoCobranca, DefinirPrecoEscola, EmitirNotaCobranca, ListarNotasCobranca, RegistarPagamentoNota, NotaCobrancaPdf,
  ACCAO_COPIA_PRECO,
} from '../../src/aplicacao/cobranca/index.js';
import { CobrancaController } from '../../src/controladores/CobrancaController.js';

// Fase 3: os casos de uso da cobrança com um repositório falso (sem base de dados). As regras da nota estão
// no domínio (NotaCobrancaEscola); os testes de integração (cobranca…) continuam a provar o comportamento.

const admin = { id: 'ux', perfil: 'admin_plataforma', escolaId: null };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const NOTA = {
  id: 'n1', escola_id: 'e1', escola: 'Escola', escola_codigo: 'ESC', numero: 7, ano: 2026, referencia: 'Dezembro', ano_lectivo: '2026/2027',
  alunos: 100, preco_aluno: '500.00', total: '50000.00', observacao: null, estado: 'por_pagar', pago_em: null,
  pagamento_registado_por_nome: null, pagamento_registado_em: null, emitida_por_nome: 'Admin', emitida_em: '2026-12-21T10:00:00Z',
};

function cobrancaFalsa(consultas = {}) {
  const registo = { definicoes: [], precos: [], apagados: [], notas: [], pagamentos: [], auditoria: [] };
  let preco = '500.00';
  const uow = {
    cliente: 'cliente-da-transaccao',
    definicoes: async () => ({ preco_aluno: preco, pedido_assinado_obrigatorio: false, actualizado_em: null, actualizado_por: null }),
    actualizarDefinicoes: async (d) => { registo.definicoes.push(d); if (d.precoAluno != null) preco = String(d.precoAluno); },
    escolasComPrecoDaPlataforma: async () => ['e1', 'e2'],
    resumoEscolas: async () => [
      { id: 'e1', nome: 'A', codigo: 'A', estado: 'activa', ano_lectivo: '2026/2027', alunos_matriculados: 100, preco_proprio: null, por_pagar: '50000.00', notas_por_pagar: 1,
        ultima_nota: JSON.stringify({ id: 'n1', numero: 7, ano: 2026, estado: 'por_pagar', total: '50000.00', emitida_em: 'x' }) },
      { id: 'e2', nome: 'B', codigo: 'B', estado: 'activa', ano_lectivo: null, alunos_matriculados: 10, preco_proprio: '300.50', por_pagar: '0', notas_por_pagar: 0, ultima_nota: null },
    ],
    existeEscola: async (id) => id !== 'e0',
    precoProprio: async () => ({ preco_aluno: '400.00' }),
    apagarPrecoProprio: async (id) => registo.apagados.push(id),
    gravarPrecoProprio: async (...a) => registo.precos.push(a),
    precoDaPlataformaBloqueado: async () => ({ preco_aluno: preco }),
    escolaParaNota: async (id) => (id === 'e0' ? null : { id, nome: 'Escola', preco_proprio: null, ano_lectivo: '2026/2027', alunos: 100 }),
    proximoNumero: async () => 7,
    inserirNota: async (d) => { registo.notas.push(d); return 'n1'; },
    nota: async (id) => (id === 'n0' ? null : { ...NOTA, id }),
    notas: async () => [NOTA, { ...NOTA, id: 'n2', estado: 'paga', total: '1000.25' }],
    notaParaAlterar: async (id) => (id === 'n0' ? null : { id, escola_id: 'e1', estado: 'por_pagar', pago_em: null }),
    registarPagamento: async (...a) => registo.pagamentos.push(a),
    ...consultas,
  };
  const deps = {
    // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', u: e.autor, ...e.registoAuditoria() })));
        return r;
      },
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', u: e.autor, ...e.registoAuditoria() }))),
    },
    ligacao: 'ligacao-do-pedido',
    cabecalho: { dadosEscola: async () => ({ nome: 'Escola' }) },
    pdf: { notaCobranca: async (d) => d },
    relogio: { hoje: () => '2026-12-21', amanha: () => '2026-12-22' },
  };
  return { deps, registo };
}

describe('Definições', () => {
  it('mudar o preço copia a mudança para a auditoria das escolas sem preço próprio', async () => {
    const { deps, registo } = cobrancaFalsa();
    const r = await new ActualizarDefinicoes(deps).executar(admin, { precoAluno: 600 });
    expect(r.precoAluno).toBe(600);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'actualizar_definicoes', antes: { precoAluno: 500 }, depois: { precoAluno: 600 } });
    expect(registo.auditoria.slice(1).map((a) => [a.u.escolaId, a.accao])).toEqual([['e1', ACCAO_COPIA_PRECO], ['e2', ACCAO_COPIA_PRECO]]);
  });

  it('sem mudar o preço não há cópias', async () => {
    const { deps, registo } = cobrancaFalsa();
    await new ActualizarDefinicoes(deps).executar(admin, { pedidoAssinadoObrigatorio: true });
    expect(registo.auditoria).toHaveLength(1);
  });
});

describe('Escolas', () => {
  it('o resumo usa o preço próprio ou o da plataforma, e soma em kwanzas', async () => {
    const r = await new ResumoCobranca(cobrancaFalsa().deps).executar();
    expect(r.escolas[0]).toMatchObject({ precoProprio: null, precoAluno: 500, valor: 50000, ultimaNota: { numeroTexto: 'NC 7/2026', total: 50000 } });
    expect(r.escolas[1]).toMatchObject({ precoAluno: 300.5, valor: 3005, ultimaNota: null });
    expect(r.totais).toEqual({ alunosMatriculados: 110, valor: 53005, porPagar: 50000 });
  });

  it('preço próprio: null volta ao da plataforma; regista na auditoria da escola', async () => {
    const { deps, registo } = cobrancaFalsa();
    expect(await new DefinirPrecoEscola(deps).executar(admin, 'e1', { precoAluno: null })).toEqual({ escolaId: 'e1', precoProprio: null });
    expect(registo.apagados).toEqual(['e1']);
    expect(registo.auditoria[0]).toMatchObject({ u: { escolaId: 'e1' }, antes: { precoAluno: 400 }, depois: { precoAluno: null } });
    expect((await erro(new DefinirPrecoEscola(deps).executar(admin, 'e0', { precoAluno: 1 }))).estado).toBe(404);
  });
});

describe('Notas de cobrança', () => {
  it('emite com os números do dia e regista na escola', async () => {
    const { deps, registo } = cobrancaFalsa();
    const r = await new EmitirNotaCobranca(deps).executar(admin, 'e1', { referencia: 'Dezembro', observacao: '' });
    expect(registo.notas[0]).toMatchObject({ escolaId: 'e1', ano: 2026, numero: 7, alunos: 100, precoAluno: 500, total: 50000, observacao: null });
    expect(r).toMatchObject({ numeroTexto: 'NC 7/2026', total: 50000 });
    expect(registo.auditoria[0]).toMatchObject({ u: { escolaId: 'e1' }, accao: 'emitir_nota_cobranca' });
  });

  it('sem alunos matriculados não emite', async () => {
    const { deps } = cobrancaFalsa({ escolaParaNota: async () => ({ id: 'e1', nome: 'E', preco_proprio: null, alunos: 0 }) });
    expect((await erro(new EmitirNotaCobranca(deps).executar(admin, 'e1', { referencia: 'x' }))).message).toMatch(/não tem alunos/);
  });

  it('lista com os totais por pagar e pagos', async () => {
    const r = await new ListarNotasCobranca(cobrancaFalsa().deps).executar({});
    expect(r.totais).toEqual({ porPagar: 50000, pago: 1000.25 });
  });

  it('paga com a data de hoje; recusa data depois de amanhã', async () => {
    const { deps, registo } = cobrancaFalsa();
    await new RegistarPagamentoNota(deps).executar(admin, 'n1', { paga: true });
    expect(registo.pagamentos[0]).toEqual(['n1', { estado: 'paga', pagoEm: '2026-12-21' }, 'ux']);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'nota_cobranca_paga', u: { escolaId: 'e1' } });
    expect((await erro(new RegistarPagamentoNota(deps).executar(admin, 'n1', { paga: true, data: '2026-12-30' }))).message).toMatch(/depois de hoje/);
  });

  it('o PDF leva a escola e o nome com o número', async () => {
    const r = await new NotaCobrancaPdf(cobrancaFalsa().deps).executar('n1');
    expect(r.nome).toBe('nota-cobranca-7-2026.pdf');
    expect(r.buffer).toMatchObject({ escola: { nome: 'Escola' }, hoje: '2026-12-21', numeroTexto: 'NC 7/2026' });
    expect((await erro(new NotaCobrancaPdf(cobrancaFalsa().deps).executar('n0'))).estado).toBe(404);
  });
});

describe('CobrancaController', () => {
  it('emitir responde 201', async () => {
    const c = new CobrancaController({ casosDeUso: () => ({ emitir: { executar: async () => ({ id: 'n1' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.emitir({ bd: {}, utilizador: admin, dados: { params: { id: 'e1' }, body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 'n1' }]);
  });
});
