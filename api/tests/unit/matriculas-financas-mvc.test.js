import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { criarPublicador } from '../../src/aplicacao/observadores/index.js';
import { AnularMatricula, ConfirmarMatricula, Matricular, MudarTurma } from '../../src/aplicacao/matriculas/index.js';
import { AnularPagamento, GerarPropinas, ObterFichaFinanceira, RegistarPagamento } from '../../src/aplicacao/financas/index.js';
import { ApresentadorFinancas } from '../../src/vistas/financas/ApresentadorFinancas.js';
import { ApresentadorMatriculas } from '../../src/vistas/matriculas/ApresentadorMatriculas.js';
import { MatriculasController } from '../../src/controladores/MatriculasController.js';
import { Cobranca, Pagamento } from '../../src/dominio/financas/index.js';
import { LugaresTurma, Matricula } from '../../src/dominio/matriculas/index.js';

const secretaria = { id: 'u1', perfil: 'secretaria', escolaId: 'e1' };

/** Dependências falsas: os casos de uso testam-se sem base de dados (injecção manual). */
function matriculasFalsas({ turma = {}, matricula = {}, aluno = 'activo' } = {}) {
  const registo = { criadas: [], estados: [], turmas: [], historico: [], auditoria: [], ordem: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    turma: async (id) => { registo.ordem.push('turma'); return new LugaresTurma({ id, ano_lectivo_id: 'al2', estado: 'activo', capacidade: 30, ordem: 8, ...turma }, 10); },
    matricula: async (id) => new Matricula({ id, aluno_id: 'a1', turma_id: 't1', ano_lectivo_id: 'al1', estado: 'activa', ordem: 7, ...matricula }),
    estadoAluno: async () => { registo.ordem.push('aluno'); return aluno; },
    criar: async (d) => { registo.criadas.push(d); return { id: 'm-nova', ...d }; },
    gravarEstado: async (id, e) => registo.estados.push([id, String(e)]),
    gravarTurma: async (id, t) => registo.turmas.push([id, t]),
    historico: async (id, accao, _u, extra) => registo.historico.push({ id, accao, ...extra }),
  };
  const deps = {
    // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', ...e.registoAuditoria() })));
        return r;
      },
      obter: async (id) => ({ id, estado: 'x' }),
    },
  };
  return { deps, registo };
}

describe('Casos de uso das matrículas', () => {
  it('matricular reserva a vaga antes de verificar o aluno, e audita na transacção', async () => {
    const { deps, registo } = matriculasFalsas({ turma: { ano_lectivo_id: 'al1' } });
    expect(await new Matricular(deps).executar(secretaria, { aluno: 'a1', turma: 't9' })).toEqual({ id: 'm-nova', estado: 'x' });
    expect(registo.ordem).toEqual(['turma', 'aluno']);
    expect(registo.criadas[0]).toMatchObject({ alunoId: 'a1', tipo: 'matricula' });
    expect(registo.historico).toEqual([{ id: 'm-nova', accao: 'criar' }]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'criar' });
  });

  it('aluno inactivo ou turma cheia não criam nada', async () => {
    const inactivo = matriculasFalsas({ aluno: 'inactivo' });
    await expect(new Matricular(inactivo.deps).executar(secretaria, { aluno: 'a1', turma: 't9' })).rejects.toThrow('O aluno está inactivo.');
    const cheia = matriculasFalsas({ turma: { capacidade: 10 } });
    await expect(new Matricular(cheia.deps).executar(secretaria, { aluno: 'a1', turma: 't9' })).rejects.toMatchObject({ codigo: 'CONFLITO' });
    expect(inactivo.registo.criadas.length + cheia.registo.criadas.length).toBe(0);
  });

  it('a violação do índice «uma activa por ano» passa a 409 com mensagem clara', async () => {
    const { deps } = matriculasFalsas();
    deps.repositorio.emTransaccao = async () => { throw Object.assign(new Error('matriculas_uma_activa'), { code: '23505' }); };
    await expect(new Matricular(deps).executar(secretaria, { aluno: 'a1', turma: 't9' }))
      .rejects.toMatchObject({ codigo: 'CONFLITO', message: 'O aluno já tem uma matrícula activa neste ano lectivo.' });
  });

  it('confirmar conclui a anterior activa e cria a confirmação ligada a ela', async () => {
    const { deps, registo } = matriculasFalsas();
    await new ConfirmarMatricula(deps).executar(secretaria, { matriculaAnterior: 'm1', turma: 't9' });
    expect(registo.estados).toEqual([['m1', 'concluida']]);
    expect(registo.historico.map((h) => h.accao)).toEqual(['concluir', 'confirmar']);
    expect(registo.criadas[0]).toMatchObject({ tipo: 'confirmacao', anteriorId: 'm1' });
  });

  it('confirmar a partir de uma anulada recusa antes de bloquear a turma', async () => {
    const { deps, registo } = matriculasFalsas({ matricula: { estado: 'anulada' } });
    await expect(new ConfirmarMatricula(deps).executar(secretaria, { matriculaAnterior: 'm1', turma: 't9' }))
      .rejects.toThrow('Só se confirma a partir de uma matrícula activa ou concluída.');
    expect(registo.ordem).toEqual([]);
  });

  it('mudar de turma grava a turma e guarda a anterior no histórico; a mesma turma é recusada antes', async () => {
    const { deps, registo } = matriculasFalsas({ turma: { ano_lectivo_id: 'al1' } });
    await new MudarTurma(deps).executar(secretaria, { id: 'm1', turma: 't2', motivo: 'Turno' });
    expect(registo.turmas).toEqual([['m1', 't2']]);
    expect(registo.historico[0]).toEqual({ id: 'm1', accao: 'mudar_turma', turma_anterior: 't1', motivo: 'Turno' });
    const outra = matriculasFalsas();
    await expect(new MudarTurma(outra.deps).executar(secretaria, { id: 'm1', turma: 't1' })).rejects.toThrow('O aluno já está nesta turma.');
    expect(outra.registo.ordem).toEqual([]);
  });

  it('anular só a activa: o estado muda e nada se apaga', async () => {
    const { deps, registo } = matriculasFalsas();
    await new AnularMatricula(deps).executar(secretaria, { id: 'm1', motivo: 'Erro' });
    expect(registo.estados).toEqual([['m1', 'anulada']]);
    const anulada = matriculasFalsas({ matricula: { estado: 'anulada' } });
    await expect(new AnularMatricula(anulada.deps).executar(secretaria, { id: 'm1', motivo: 'x' })).rejects.toThrow('A matrícula não está activa.');
    expect(anulada.registo.estados).toEqual([]);
  });

  it('o controller responde 201 com a vista JSON', async () => {
    const casos = () => ({ matricular: { executar: async () => ({ id: 'm1', ano_lectivo: 'al', criado_em: 'x' }) } });
    let estado; let corpo;
    const res = { status(s) { estado = s; return this; }, json(c) { corpo = c; } };
    await new MatriculasController({ casosDeUso: casos }).matricular({ bd: {}, utilizador: secretaria, dados: { body: {} } }, res);
    expect(estado).toBe(201);
    expect(corpo).toEqual({ id: 'm1', anoLectivo: 'al', criadoEm: 'x' });
    expect(ApresentadorMatriculas.importacao([{ id: 'a' }])).toEqual({ importados: 1, matriculas: [{ id: 'a' }] });
  });
});

const cobranca = (x = {}) => ({ id: 'c1', descricao: 'Propina – Setembro 2026', valor: '5000.00', vencimento: '2026-09-10',
  estado: 'pendente', multa_percentagem: '10', tipo: 'propina', anulada_motivo: null, ...x });

function financasFalsas({ cobrancas = [cobranca()], pagamento = {} } = {}) {
  const registo = { gravados: [], estados: [], auditoria: [], avisos: [], propinas: [] };
  // O publicador da aplicação, com a auditoria e o aviso do recibo falsos (F4.2 e F4.3)
  const publicador = criarPublicador({
    registarAuditoria: async (c, autor, r) => registo.auditoria.push({ executor: c, ...r }),
    notificador: (c) => ({ recibo: async (_e, d) => registo.avisos.push(d) }),
  });
  const uow = {
    cliente: 'cliente-da-transaccao',
    cobrancasDoAluno: async (ids) => cobrancas.filter((c) => ids.includes(c.id)).map((c) => new Cobranca(c)),
    gravarPagamento: async (p, extra) => { Object.assign(p, { id: 'p1', numero: 7 }); registo.gravados.push({ p, extra }); return p; },
    pagamento: async (id) => ({ pagamento: new Pagamento({ id, numero: 7, ano: 2026, itens: [], ...pagamento }), linha: { aluno_id: 'a1', valor_total: 5500 } }),
    cobrancasDoPagamento: async () => [new Cobranca(cobranca({ estado: 'paga' }))],
    gravarAnulacaoPagamento: async (p, extra) => registo.estados.push(['pagamento', String(p.estado), extra.motivo]),
    gravarEstadoCobranca: async (c) => registo.estados.push(['cobranca', String(c.estado)]),
    matriculasActivas: async () => [{ id: 'm1', aluno_id: 'a1' }, { id: 'm2', aluno_id: 'a2' }],
    inserirPropina: async (d) => { registo.propinas.push(d.propina); return d.matricula.id === 'm1'; },
  };
  const deps = {
    repositorio: {
      aluno: async () => ({ id: 'a1', nome: 'Aluno', numero_processo: '1' }),
      rubrica: async () => ({ id: 'r1', nome: 'Propina', tipo: 'propina', activa: true, designacao: '2026/2027', meses: [9, 1],
        dia_vencimento: 10, valor: 5000, ano_lectivo_id: 'al', classe_id: null }),
      inicioPrimeiroTrimestre: async () => null,
      cobrancasDoAluno: async () => cobrancas.map((linha) => ({ linha, cobranca: new Cobranca(linha) })),
      pagamentosDoAluno: async () => [{ id: 'p1', numero: 7, ano: 2026, valor_total: 5500, estado: 'valido', itens: [{ valor: '5000.00', multa: '500.00' }] }],
      // A unidade de trabalho falsa publica os eventos registados no publicador da aplicação, no fim, com o cliente
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        await eventos.publicar(publicador, { cliente: 'cliente-da-transaccao' });
        return r;
      },
      publicar: async (...eventos) => { for (const e of eventos) await publicador.publicar(e, { cliente: 'transaccao-propria' }); },
    },
    // Uma escola que não factura pelo PJschool
    facturacao: { preparar: async () => null, situacao: async () => null },
    correccao: { anularFacturaDoPagamento: async () => null },
    relogio: { hoje: () => '2026-10-01' },
  };
  return { deps, registo };
}

describe('Casos de uso das finanças', () => {
  it('registar um pagamento em atraso cobra a multa, avisa o encarregado e audita na transacção', async () => {
    const { deps, registo } = financasFalsas();
    const p = await new RegistarPagamento(deps).executar(secretaria, { alunoId: 'a1', cobrancas: ['c1', 'c1'], metodo: 'numerario' });
    expect(p.id).toBe('p1');
    const { p: gravado } = registo.gravados[0];
    expect(gravado.total.kwanzas).toBe(5500);
    expect(gravado.itens[0].cobranca.estado.valor).toBe('paga');
    expect(registo.avisos).toEqual([{ alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', total: 5500 }]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', depois: { recibo: '7/2026', total: 5500 } });
  });

  it('data futura, cobrança de outro aluno ou já paga: nada se grava', async () => {
    const { deps, registo } = financasFalsas({ cobrancas: [cobranca({ estado: 'paga' })] });
    const u = new RegistarPagamento(deps);
    await expect(u.executar(secretaria, { alunoId: 'a1', cobrancas: ['c1'], metodo: 'numerario', dataPagamento: '2026-10-02' }))
      .rejects.toThrow('A data do pagamento não pode ser futura.');
    await expect(u.executar(secretaria, { alunoId: 'a1', cobrancas: ['c1', 'c2'], metodo: 'numerario' })).rejects.toMatchObject({ codigo: 'NAO_ENCONTRADO' });
    await expect(u.executar(secretaria, { alunoId: 'a1', cobrancas: ['c1'], metodo: 'numerario' }))
      .rejects.toThrow('Já não está pendente: Propina – Setembro 2026.');
    expect(registo.gravados).toEqual([]);
  });

  it('anular um pagamento reabre as cobranças; um anulado não se anula outra vez', async () => {
    const { deps, registo } = financasFalsas();
    expect(await new AnularPagamento(deps).executar({ ...secretaria, perfil: 'director' }, { id: 'p1', motivo: 'Erro' }))
      .toEqual({ id: 'p1', estado: 'anulado' });
    expect(registo.estados).toEqual([['pagamento', 'anulado', 'Erro'], ['cobranca', 'pendente']]);
    expect(registo.avisos).toEqual([{ alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '7/2026', anulado: true, motivo: 'Erro' }]);
    expect(registo.auditoria).toEqual([{ executor: 'cliente-da-transaccao', entidade: 'aluno', entidadeId: 'a1', accao: 'anular_pagamento',
      antes: { recibo: '7/2026', total: 5500 }, justificacao: 'Erro' }]);
    const anulado = financasFalsas({ pagamento: { estado: 'anulado' } });
    await expect(new AnularPagamento(anulado.deps).executar(secretaria, { id: 'p1', motivo: 'x' })).rejects.toThrow('O pagamento já está anulado.');
    expect(anulado.registo.estados).toEqual([]);
  });

  it('gerar propinas conta as criadas e as que já existiam', async () => {
    const { deps, registo } = financasFalsas();
    expect(await new GerarPropinas(deps).executar(secretaria, { rubricaId: 'r1' })).toEqual({ alunos: 2, criadas: 2, jaExistiam: 2 });
    expect(registo.propinas.slice(0, 2).map((p) => p.descricao)).toEqual(['Propina – Setembro 2026', 'Propina – Janeiro 2027']);
    expect(registo.auditoria).toMatchObject([{ executor: 'cliente-da-transaccao', accao: 'gerar_propinas', depois: { rubrica: 'Propina', criadas: 2 } }]);
  });

  it('a ficha soma em cêntimos e a vista devolve Kz', async () => {
    const { deps } = financasFalsas({ cobrancas: [cobranca(), cobranca({ id: 'c2', valor: '0.10', vencimento: '2026-12-10', multa_percentagem: 0 }),
      cobranca({ id: 'c3', estado: 'anulada' })] });
    const ficha = ApresentadorFinancas.ficha(await new ObterFichaFinanceira(deps).executar(secretaria, { alunoId: 'a1' }));
    expect(ficha.cobrancas.map((c) => [c.id, c.emAtraso, c.multaPrevista])).toEqual([['c1', true, 500], ['c2', false, 0], ['c3', false, 0]]);
    expect(ficha.totais).toEqual({ pendente: 5500.1, emAtraso: 5500, pago: 5500 });
    expect(ficha.pagamentos[0]).toMatchObject({ numeroTexto: '7/2026', valorTotal: 5500, itens: [{ valor: 5000, multa: 500 }] });
  });
});
