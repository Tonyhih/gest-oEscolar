import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  ObterTurma, CriarTurma, ActualizarTurma, DefinirAtribuicoes, DistribuicaoProfessores, RankingTurma, AreaDoProfessor,
  obterTurmaAcessivel,
} from '../../src/aplicacao/turmas/index.js';
import { Ranking } from '../../src/dominio/turmas/index.js';
import { TurmasController } from '../../src/controladores/TurmasController.js';

// Fase 3: os casos de uso das turmas com um repositório falso (sem base de dados). Os testes de integração
// (turmas, distribuicao, area-professor, ranking…) continuam a provar o comportamento visto de fora.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1', turmasDirigidas: [] };
const professor = { id: 'u3', perfil: 'professor', escolaId: 'e1', professorId: 'p1', turmasDirigidas: [], nome: 'Lurdes', email: 'l@x' };
const coordenador = { id: 'u4', perfil: 'coordenador', escolaId: 'e1', turmasDirigidas: [] };
const subPed = { id: 'u5', perfil: 'subdirector_pedagogico', escolaId: 'e1', turmasDirigidas: [] };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

const LINHA = {
  id: 't1', escola_id: 'e1', nome: 'A', turno: 'manha', classe_id: 'c7', curso_id: null, designacao_curta: '7.ª A', curso_sigla: null,
  classe_codigo: '7', escala_maxima: 20, nota_minima_aprovacao: 10, minimo_negativa: 7, max_negativas: 2, classe_de_exame: false,
  avaliacao_qualitativa: false, apenas_estagio: false, pesos_ac: null, ramo: 'geral', classe_ordem: 7, total_alunos: 30,
};

function turmasFalsas(consultas = {}) {
  const registo = { inseridas: [], actualizadas: [], atribuicoes: [], sincronizadas: [], auditoria: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    turmaDaEscola: async () => ({ ...LINHA }),
    disciplinasDoProfessorNaTurma: async () => [],
    turma: async () => ({ ...LINHA }),
    turmaParaAlterar: async () => ({ ...LINHA }),
    listar: async () => [{ ...LINHA }],
    alunosActivos: async () => [{ id: 'a1', numero_processo: '1', nome: 'Ana', matricula: 'm1' }],
    classe: async () => ({ id: 'c7', ramo: 'geral' }),
    curso: async () => null,
    estadoDoProfessor: async () => 'activo',
    podeCriarTurmas: async () => true,
    inserirTurma: async (d) => { registo.inseridas.push(d); return { id: 't9', ...d }; },
    actualizarTurma: async (id, e, d) => { registo.actualizadas.push(d); return { id, ...d }; },
    disciplinasDoPlano: async () => [{ id: 'd1', sigla: 'MAT', nome: 'Matemática', chave: true }, { id: 'd2', sigla: 'LP', nome: 'LP', chave: true }],
    atribuicoesDaTurma: async () => [{ disciplina: 'd1', sigla: 'MAT', professor: 'p1', professor_nome: 'Lurdes' }],
    coordenaCurso: async () => false,
    cursosCoordenados: async () => [],
    atribuicoesSimples: async () => [],
    substituirAtribuicoes: async (e, t, l) => registo.atribuicoes.push(l),
    sincronizarAulas: async (t) => registo.sincronizadas.push(t),
    trimestresComMedias: async () => [1, 2],
    mediasDosAlunos: async () => [
      { id: 'a1', nome: 'Ana', numero_processo: '1', media: '14.333', disciplinas: 3 },
      { id: 'a2', nome: 'Bia', numero_processo: '2', media: '14.333', disciplinas: 3 },
      { id: 'a3', nome: 'Caio', numero_processo: '3', media: '12', disciplinas: 3 },
    ],
    planoDasTurmas: async () => [{ turma: 't1', id: 'd1', sigla: 'MAT', nome: 'Matemática', chave: true, carga: 4, professor: null }],
    professoresComDisciplinas: async () => [{ id: 'p1', nome: 'Lurdes', estado: 'activo', disciplinas: ['d1'] }],
    fichaDoProfessor: async () => ({ numero_agente: '123', habilitacoes: 'Lic.' }),
    disciplinasDoProfessor: async () => [{ turma_id: 't1', id: 'd1', sigla: 'MAT', nome: 'Matemática' }],
    classesDasTurmas: async () => [{ id: 't1', codigo: '7', designacao: '7.ª Classe', ordem: 7 }],
    trimestresDasTurmas: async () => [{ turma_id: 't1', numero: 1, aberto: false, publicado: true }, { turma_id: 't1', numero: 2, aberto: true, publicado: false }],
    mediasPorLancar: async () => [{ turma_id: 't1', disciplina_id: 'd1', trimestre: 2, fim: '2027-04-10', alunos: 30, com_media: 25 }],
    ...consultas,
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
    },
  };
  return { deps, registo, uow };
}

describe('Acesso à turma', () => {
  it('o professor sem disciplinas nem direcção na turma recebe 404', async () => {
    const { uow } = turmasFalsas();
    expect((await erro(obterTurmaAcessivel(null, professor, 't1', uow))).estado).toBe(404);
  });

  it('o professor com disciplina na turma vê-a, com as suas disciplinas', async () => {
    const { uow } = turmasFalsas({ disciplinasDoProfessorNaTurma: async () => ['d1'] });
    expect((await obterTurmaAcessivel(null, professor, 't1', uow)).disciplinasDoProfessor).toEqual(['d1']);
  });
});

describe('Turmas', () => {
  it('obter devolve a turma formatada com os alunos', async () => {
    const r = await new ObterTurma(turmasFalsas().deps).executar(director, 't1');
    expect(r).toMatchObject({ designacao: '7.ª A – Manhã', totalAlunos: 30, avaliacao: { escalaMaxima: 20, tecnico: false } });
    expect(r.alunos).toEqual([{ id: 'a1', numeroProcesso: '1', nome: 'Ana', matricula: 'm1' }]);
    expect(r.escolaId).toBeUndefined();
  });

  it('o subdirector sem autorização não cria turmas', async () => {
    const { deps, registo } = turmasFalsas({ podeCriarTurmas: async () => false });
    expect((await erro(new CriarTurma(deps).executar(subPed, { classe: 'c7', nome: 'B' }))).codigo).toBe('PROIBIDO');
    expect(registo.inseridas).toEqual([]);
  });

  it('técnico-profissional sem curso, ou curso de outro ramo, é recusado', async () => {
    const tec = turmasFalsas({ classe: async () => ({ id: 'c10', ramo: 'tecnico_profissional' }) });
    expect((await erro(new CriarTurma(tec.deps).executar(director, { classe: 'c10', nome: 'B' }))).message).toMatch(/tem de ter curso/);
    const outro = turmasFalsas({ curso: async () => ({ id: 'cu', ramo: 'tecnico_profissional' }) });
    expect((await erro(new CriarTurma(outro.deps).executar(director, { classe: 'c7', curso: 'cu', nome: 'B' }))).message)
      .toMatch(/ramo da classe/);
  });

  it('cria a turma, regista na transacção e devolve-a formatada', async () => {
    const { deps, registo } = turmasFalsas();
    const r = await new CriarTurma(deps).executar(director, { anoLectivo: 'al', classe: 'c7', nome: 'B', turno: 'manha', directorTurma: 'p1' });
    expect(registo.inseridas[0]).toMatchObject({ escola_id: 'e1', classe_id: 'c7', curso_id: null, director_turma_id: 'p1' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'criar', entidadeId: 't9' });
    expect(r.designacao).toBe('7.ª A – Manhã');
  });

  it('o director de turma inactivo é recusado; a capacidade não desce abaixo dos alunos', async () => {
    const inactivo = turmasFalsas({ estadoDoProfessor: async () => 'inactivo' });
    expect((await erro(new ActualizarTurma(inactivo.deps).executar(director, 't1', { directorTurma: 'p2' }))).message).toMatch(/inactivo/);
    const cheia = turmasFalsas();
    expect((await erro(new ActualizarTurma(cheia.deps).executar(director, 't1', { capacidade: 20 }))).message).toMatch(/já tem 30 alunos/);
  });
});

describe('Atribuições e distribuição', () => {
  it('só disciplinas do plano e um professor por disciplina; troca e sincroniza as aulas', async () => {
    const { deps, registo } = turmasFalsas();
    expect((await erro(new DefinirAtribuicoes(deps).executar(director, 't1', [{ disciplina: 'dX', professor: 'p1' }]))).message)
      .toMatch(/plano curricular/);
    expect((await erro(new DefinirAtribuicoes(deps).executar(director, 't1', [{ disciplina: 'd1', professor: 'p1' }, { disciplina: 'd1', professor: 'p2' }]))).message)
      .toMatch(/um professor por disciplina/);
    const r = await new DefinirAtribuicoes(deps).executar(director, 't1', [{ disciplina: 'd1', professor: 'p1' }]);
    expect(registo.atribuicoes).toEqual([[{ disciplina: 'd1', professor: 'p1' }]]);
    expect(registo.sincronizadas).toEqual(['t1']);
    expect(r).toEqual([{ disciplina: 'd1', sigla: 'MAT', professor: 'p1', professorNome: 'Lurdes' }]);
  });

  it('o coordenador só nos cursos que coordena', async () => {
    const { deps } = turmasFalsas();
    expect((await erro(new DefinirAtribuicoes(deps).executar(coordenador, 't1', []))).estado).toBe(403);
    const d = await new DistribuicaoProfessores(deps).executar(coordenador, {});
    expect(d.turmas).toEqual([]);
  });

  it('a distribuição junta o plano de cada turma e os professores', async () => {
    const d = await new DistribuicaoProfessores(turmasFalsas().deps).executar(director, {});
    expect(d.turmas[0]).toMatchObject({ id: 't1', designacao: '7.ª A – Manhã', disciplinas: [{ id: 'd1', carga: 4, professor: null }] });
    expect(d.professores).toHaveLength(1);
  });
});

describe('Ranking e área do professor', () => {
  it('empates na mesma posição e o último trimestre com notas por omissão', async () => {
    const r = await new RankingTurma(turmasFalsas().deps).executar(director, 't1');
    expect(r.trimestre).toBe(2);
    expect(r.alunos.map((a) => [a.posicao, a.media])).toEqual([[1, 14.33], [1, 14.33], [3, 12]]);
    expect(Ranking.trimestre(undefined, [])).toBe(1);
  });

  it('turma da Iniciação não tem ranking', async () => {
    const { deps } = turmasFalsas({ turmaDaEscola: async () => ({ ...LINHA, avaliacao_qualitativa: true }) });
    expect((await erro(new RankingTurma(deps).executar(director, 't1'))).message).toMatch(/não há ranking/);
  });

  it('a área do professor junta turmas, trimestres, pendentes e totais', async () => {
    const r = await new AreaDoProfessor(turmasFalsas().deps).executar(professor);
    expect(r).toMatchObject({ temFicha: true, numeroAgente: '123', totais: { turmas: 1, disciplinas: 1, alunos: 30 } });
    expect(r.turmas[0]).toMatchObject({ avaliacao: 'numerica', trimestres: [{ numero: 1, estado: 'publicado' }, { numero: 2, estado: 'aberto' }] });
    expect(r.pendentes).toEqual([expect.objectContaining({ trimestre: 2, emFalta: 5, disciplina: { id: 'd1', sigla: 'MAT', nome: 'Matemática' } })]);
  });

  it('sem ficha de professor devolve listas vazias', async () => {
    const r = await new AreaDoProfessor(turmasFalsas({ fichaDoProfessor: async () => undefined }).deps).executar(professor);
    expect(r).toMatchObject({ temFicha: false, turmas: [], pendentes: [] });
  });
});

describe('TurmasController', () => {
  it('criar responde 201', async () => {
    const c = new TurmasController({ casosDeUso: () => ({ criar: { executar: async () => ({ id: 't9' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.criar({ bd: {}, utilizador: director, dados: { body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 't9' }]);
  });
});
