import { describe, it, expect } from 'vitest';
import {
  NotificadorDeAvisos, ListarAvisosPortal, MarcarAvisosPortalLidos, ListarAvisosEquipa, LembrarProfessores,
} from '../../src/aplicacao/avisos/index.js';
import { criarAvisos } from '../../src/dominio/avisos/index.js';
import { dataCurta, kwanzas } from '../../src/util/extenso.js';

const Avisos = criarAvisos({ dataCurta, kwanzas });
import { AvisosController } from '../../src/controladores/AvisosController.js';

// Fase 3: os avisos com consultas falsas (sem base de dados). Os testes de integração continuam a provar os
// avisos criados pelas notas, faltas e recibos e o lembrete aos professores vistos de fora.

const enc = { id: 'enc', perfil: 'encarregado', escolaId: 'e1' };

function avisosFalsos({ alunos = ['a1'], atrasadas = [], lembretesJaFeitos = [] } = {}) {
  const registo = { criados: [], lidos: [], equipa: [], auditoria: [] };
  const consultas = {
    criar: async (a) => registo.criados.push(a),
    alunosActivosDaTurma: async () => ['a1', 'a2'],
    faltasNoLimite: async () => [{ aluno_id: 'a1', nome: 'Ana', disciplina: 'Física', matricula: 'm1', total: 5 }],
    propinasEmAtrasoSemAviso: async (al, hoje) => { registo.hoje = hoje; return atrasadas; },
    avisosDosAlunos: async () => [{ id: 'v1', lido: false }, { id: 'v2', lido: true }],
    marcarLidosDosAlunos: async (...a) => registo.lidos.push(a),
    avisosDaConta: async () => [{ id: 'q1', lido: false }],
    criarAvisoEquipa: async (a) => { registo.equipa.push(a); return !lembretesJaFeitos.includes(a.utilizadorId); },
  };
  const linha = (prof, turma, emFalta, publicado = false) => ({
    professor: prof && { utilizador: prof, nome: `Prof ${prof}` }, turma: { designacao: turma }, disciplina: { nome: 'Física' }, emFalta, publicado,
  });
  const deps = {
    // publicar guarda o que o observador da auditoria gravaria
    repositorio: { consultas, publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))) },
    portal: { alunosPermitidos: async () => alunos.map((id) => ({ id })) },
    acompanhamento: {
      obter: async () => ({
        trimestre: 2, anoLectivo: { id: 'ano' },
        lancamento: { prazo: null, linhas: [linha('p1', '10.ª A', 3), linha('p1', '10.ª B', 1), linha('p2', '11.ª A', 0), linha('p3', '12.ª A', 2, true), linha(null, '9.ª', 4)] },
      }),
    },
    relogio: { hoje: () => '2027-03-01', hojeEmAngola: () => '2027-03-02' },
    avisos: Avisos,
    camel: (x) => x,
  };
  return { deps, registo, consultas };
}

describe('Avisos (domínio)', () => {
  it('textos e chaves', () => {
    expect(Avisos.notasPublicadas('t1', 2)).toMatchObject({ titulo: 'Notas do 2.º trimestre publicadas', chave: 'notas:t1:2' });
    expect(Avisos.recibo({ pagamentoId: 'p', numeroTexto: '7/2027', anulado: true, motivo: 'erro' }))
      .toEqual({ tipo: 'recibo', titulo: 'Recibo n.º 7/2027 anulado', mensagem: 'O recibo n.º 7/2027 foi anulado pela escola: erro', chave: 'recibo-anulado:p' });
    expect(Avisos.lembreteNotas(1, null, [{ turma: { designacao: '10.ª A' }, disciplina: { nome: 'Física' }, emFalta: 1 }]).mensagem)
      .toBe('A direcção pede que lance as notas que faltam: 10.ª A, Física (1 aluno).');
  });
});

describe('Notificador', () => {
  it('notas publicadas avisam cada aluno activo; faltas no limite avisam o aluno; sem matrículas não consulta', async () => {
    const { consultas, registo } = avisosFalsos();
    const n = new NotificadorDeAvisos(consultas, Avisos);
    await n.notasPublicadas('e1', 't1', 3);
    await n.verificarFaltas('e1', 'd1', 3, ['m1']);
    await n.verificarFaltas('e1', 'd1', 3, []);
    expect(registo.criados.map((a) => [a.alunoId, a.tipo, a.chave])).toEqual([
      ['a1', 'notas_publicadas', 'notas:t1:3'], ['a2', 'notas_publicadas', 'notas:t1:3'], ['a1', 'faltas_injustificadas', 'faltas:m1:d1:3']]);
  });
});

describe('Avisos do portal e da equipa', () => {
  it('sem alunos, lista vazia; com alunos, cria as propinas em atraso e conta os não lidos', async () => {
    expect(await new ListarAvisosPortal(avisosFalsos({ alunos: [] }).deps).executar(enc)).toEqual({ naoLidos: 0, avisos: [] });
    const { deps, registo } = avisosFalsos({ atrasadas: [{ id: 'c1', escola_id: 'e1', aluno_id: 'a1', descricao: 'Propina de Março', nome: 'Ana', valor: 5000, vencimento: '2027-02-28' }] });
    const r = await new ListarAvisosPortal(deps).executar(enc);
    expect([r.naoLidos, registo.hoje, registo.criados[0].chave]).toEqual([1, '2027-03-01', 'propina:c1']);
  });

  it('marcar como lidos só os dos alunos da conta (ou todos, com null)', async () => {
    const { deps, registo } = avisosFalsos();
    await new MarcarAvisosPortalLidos(deps).executar(enc, {});
    expect(registo.lidos).toEqual([[['a1'], 'enc', null]]);
    expect(await new ListarAvisosEquipa(deps).executar({ id: 'p1' })).toEqual({ naoLidos: 1, avisos: [{ id: 'q1', lido: false }] });
  });

  it('lembrete: um por professor com notas em falta, chave do dia em Angola, auditoria só com quem foi avisado', async () => {
    const { deps, registo } = avisosFalsos({ lembretesJaFeitos: [] });
    const r = await new LembrarProfessores(deps).executar({ id: 'dir', escolaId: 'e1' }, { trimestre: 2 });
    expect(r).toEqual({ trimestre: 2, avisados: 1, jaAvisados: 0, professores: [{ nome: 'Prof p1', disciplinas: 2, avisado: true }] });
    expect(registo.equipa[0]).toMatchObject({ utilizadorId: 'p1', chave: 'lembrete-notas:ano:2:2027-03-02', criadoPor: 'dir' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', accao: 'lembrar_professores', depois: { trimestre: 2, professores: ['Prof p1'] } });
    const outra = avisosFalsos({ lembretesJaFeitos: ['p1'] });
    expect((await new LembrarProfessores(outra.deps).executar({ id: 'dir', escolaId: 'e1' }, { trimestre: 2 })).jaAvisados).toBe(1);
    expect(outra.registo.auditoria).toEqual([]);
  });

  it('o controller responde com o JSON do caso de uso', async () => {
    const c = new AvisosController({ casosDeUso: () => ({ equipa: { executar: async () => ({ naoLidos: 0, avisos: [] }) } }) });
    const res = { json(x) { this.x = x; } };
    await c.equipa({ bd: {}, utilizador: { id: 'p1' } }, res);
    expect(res.x).toEqual({ naoLidos: 0, avisos: [] });
  });
});
