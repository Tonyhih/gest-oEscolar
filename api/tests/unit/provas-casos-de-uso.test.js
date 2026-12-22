import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { ObterDatasProvas, DefinirDatasProvas, ProximasProvas } from '../../src/aplicacao/provas/index.js';
import { Provas, nomeProva } from '../../src/dominio/provas/index.js';
import { ProvasController } from '../../src/controladores/ProvasController.js';

// Fase 3: os casos de uso das datas das provas com um repositório falso (sem base de dados).

const prof = { id: 'p1', perfil: 'professor', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function provasFalsas(linhas = []) {
  const registo = { marcadas: [], desmarcadas: [], auditoria: [], acesso: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    datas: async () => linhas,
    trimestre: async () => ({ inicio: '2027-01-10', fim: '2027-04-10' }),
    marcar: async (d) => registo.marcadas.push(d),
    desmarcar: async (...a) => registo.desmarcadas.push(a),
    proximas: async () => [{ data: '2027-02-01', prova: 'npt', trimestre: 2, sigla: 'MAT', disciplina: 'Matemática', tecnico: true }],
  };
  const deps = {
    // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', ...e.registoAuditoria() })));
        return r;
      },
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))),
    },
    turmas: { obterTurmaAcessivel: async (u, id) => ({ id, ano_lectivo_id: 'a1' }) },
    acesso: {
      exigirLeitura: () => registo.acesso.push('ler'),
      exigirProfessor: (u) => { registo.acesso.push('professor'); if (u.perfil !== 'professor') throw new Error('não é o professor'); },
    },
    camel: (x) => x,
  };
  return { deps, registo };
}

describe('Provas (domínio)', () => {
  it('nomes por ramo, datas por prova e datas fora do trimestre', () => {
    expect([nomeProva('npp', false), nomeProva('npt', true)]).toEqual(['Prova do professor', '2.ª prova do professor (CP2)']);
    expect(Provas.datas([{ prova: 'npt', data: '2027-02-01' }])).toEqual({ npp: null, npt: '2027-02-01' });
    expect(() => Provas.exigirDentroDoTrimestre({ npp: '2027-05-01' }, 2, { inicio: '2027-01-10', fim: '2027-04-10' }))
      .toThrow('A data da prova tem de estar dentro do 2.º trimestre (2027-01-10 a 2027-04-10).');
    expect(() => Provas.exigirDentroDoTrimestre({ npp: '2027-05-01' }, 2, undefined)).not.toThrow();
  });
});

describe('Datas das provas', () => {
  it('ler exige leitura da disciplina', async () => {
    const { deps, registo } = provasFalsas([{ prova: 'npp', data: '2027-01-20' }]);
    expect(await new ObterDatasProvas(deps).executar(prof, 't1', 'd1', 1)).toEqual({ npp: '2027-01-20', npt: null });
    expect(registo.acesso).toEqual(['ler']);
  });

  it('marcar: só o professor; null desmarca, undefined deixa; fica na auditoria', async () => {
    expect((await erro(new DefinirDatasProvas(provasFalsas().deps).executar({ ...prof, perfil: 'director' }, 't1', 'd1', 2, {}))).message)
      .toBe('não é o professor');
    const { deps, registo } = provasFalsas();
    await new DefinirDatasProvas(deps).executar(prof, 't1', 'd1', 2, { npp: null, npt: '2027-03-01' });
    expect(registo.desmarcadas).toEqual([['t1', 'd1', 2, 'npp']]);
    expect(registo.marcadas).toEqual([{ escolaId: 'e1', turmaId: 't1', disciplinaId: 'd1', trimestre: 2, prova: 'npt', data: '2027-03-01', marcadaPor: 'p1' }]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'datas_provas', depois: { npp: null, npt: '2027-03-01' } });
    const { deps: d2, registo: r2 } = provasFalsas();
    await new DefinirDatasProvas(d2).executar(prof, 't1', 'd1', 2, { npt: '2027-03-01' });
    expect(r2.desmarcadas).toEqual([]);
  });

  it('as próximas têm o nome da prova pelo ramo', async () => {
    const { deps } = provasFalsas();
    expect(await new ProximasProvas(deps).executar('t1')).toEqual([
      { data: '2027-02-01', prova: 'npt', trimestre: 2, sigla: 'MAT', disciplina: 'Matemática', nome: '2.ª prova do professor (CP2)' }]);
  });

  it('o controller passa turma, disciplina e trimestre', async () => {
    let args;
    const c = new ProvasController({ casosDeUso: () => ({ obter: { executar: async (...a) => { args = a; return { npp: null }; } } }) });
    const res = { json(x) { this.x = x; } };
    await c.obter({ bd: {}, utilizador: prof, dados: { params: { id: 't', disciplinaId: 'd' }, query: { trimestre: 3 } } }, res);
    expect([args, res.x]).toEqual([[prof, 't', 'd', 3], { npp: null }]);
  });
});
