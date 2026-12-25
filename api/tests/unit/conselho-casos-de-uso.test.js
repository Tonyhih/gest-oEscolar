import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  AbrirConselho, FecharConselho, ReabrirConselho, VotarConselho, ObterConselho, VisaoUnica, LibertarConselho,
} from '../../src/aplicacao/conselho/index.js';
import { ConselhoController } from '../../src/controladores/ConselhoController.js';

// Fase 3: os casos de uso do conselho de notas com um repositório falso (sem base de dados). Os testes de
// integração (conselho-notas, visao-unica…) continuam a provar que o comportamento visto de fora não mudou.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1' };
const secretaria = { id: 'u2', perfil: 'secretaria', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

const TURMA = {
  id: 't1', designacao_curta: '7.ª A', escala_maxima: 20, nota_minima_aprovacao: 10, minimo_negativa: 7, max_negativas: 2,
  classe_de_exame: false, pesos_ac: [20, 20, 20, 20, 20], director_turma_id: 'p1', director_turma_nome: 'Lurdes', ehDirectorTurma: false,
  disciplinasDoProfessor: [],
};
const DISCIPLINAS = [{ id: 'd1', sigla: 'MAT', nome: 'Matemática', chave: false }, { id: 'd2', sigla: 'LP', nome: 'Língua Portuguesa', chave: true }];

function conselhoFalso({ conselho = null, publicado = true, turma = {}, ...consultas } = {}) {
  const registo = { inseridos: [], fechados: [], reabertos: [], votos: [], apagados: [], auditoria: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    conselhoDaTurma: async () => conselho,
    terceiroTrimestrePublicado: async () => publicado,
    professoresDaTurma: async () => [{ id: 'p1', nome: 'Lurdes', disciplinas: ['MAT'], director_turma: true }],
    alunosAvaliados: async () => [{ matricula: 'm1', aluno: { id: 'a1', nome: 'Ana' } }],
    resultadosDaTurma: async () => [
      { matricula_id: 'm1', disciplina_id: 'd1', nota_calculada: 9, votos: 1, nota_final: 10 },
      { matricula_id: 'm1', disciplina_id: 'd2', nota_calculada: 12, votos: 0, nota_final: 12 },
    ],
    listaVotos: async () => [],
    inserirConselho: async (d) => { registo.inseridos.push(d); return { id: 'cn1', ...d }; },
    totaisVotos: async () => ({ n: 2, valores: 3 }),
    fecharConselho: async (id, por, estado) => registo.fechados.push({ id, por, estado }),
    reabrirConselho: async (id, estado) => registo.reabertos.push({ id, estado }),
    matriculaAvaliada: async (m) => m === 'm1',
    notaCalculada: async () => ({ nota_calculada: 9, nota_final: registo.votos.length ? 10 : 9 }),
    notasDoVoto: async () => ({ exame: null,
      trimestres: [1, 2, 3].map((trimestre) => ({ trimestre, ac1: 9, ac2: null, ac3: null, ac4: null, ac5: null, mac: 9, npp: 9, npt: 9, so_mac: false })) }),
    voto: async () => null,
    gravarVoto: async (v) => registo.votos.push(v),
    apagarVoto: async (m, d) => registo.apagados.push([m, d]),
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
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))),
    },
    ligacao: 'ligacao-do-pedido',
    turmas: { obterTurmaAcessivel: async () => ({ ...TURMA, ...turma }), disciplinasDaTurma: async () => DISCIPLINAS },
    transicao: { decidirTransicao: (_regras, notas) => ({
      negativas: notas.filter((n) => n.notaFinal !== null && n.notaFinal < 10).length,
      situacao: notas.every((n) => n.notaFinal >= 10) ? 'transita' : 'nao_transita', motivos: [],
    }) },
    documentos: {},
    perfis: { ehPedagogica: (u) => ['director', 'subdirector_pedagogico'].includes(u.perfil) },
    relogio: { hojeEmAngola: () => '2027-07-20' },
  };
  return { deps, registo };
}

describe('Painel do conselho', () => {
  it('junta o estado, as presenças e a pauta com e sem os votos', async () => {
    const { deps } = conselhoFalso();
    const p = await new ObterConselho(deps).executar(director, 't1');
    expect(p.estado).toBe('por_abrir');
    expect(p.podeGerir).toBe(true);
    expect(p.podeReabrir).toBe(true);
    expect(p.professores).toEqual([{ id: 'p1', nome: 'Lurdes', disciplinas: ['MAT'], directorTurma: true }]);
    expect(p.linhas[0]).toMatchObject({ matricula: 'm1', situacao: 'transita', situacaoSemVotos: 'nao_transita' });
    expect(p.linhas[0].notas.MAT).toEqual({ calculada: 9, votos: 1, final: 10 });
  });
});

describe('Acta do conselho', () => {
  it('abrir só depois de publicado o 3.º trimestre, e audita na transacção', async () => {
    const { deps: semPublicar } = conselhoFalso({ publicado: false });
    expect((await erro(new AbrirConselho(semPublicar).executar(director, 't1', { data: '2027-07-20' }))).message)
      .toMatch(/depois de publicadas as notas do 3\.º trimestre/);
    const { deps, registo } = conselhoFalso();
    await new AbrirConselho(deps).executar(director, 't1', { data: '2027-07-20', presentes: ['p1'] });
    expect(registo.inseridos).toEqual([{ escolaId: 'e1', turmaId: 't1', data: '2027-07-20', presentes: ['p1'], abertoPor: 'u1' }]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', entidade: 'conselho_notas', accao: 'abrir' });
  });

  it('só gere quem é da direcção pedagógica ou director da turma; só professores da turma como presentes', async () => {
    const { deps } = conselhoFalso();
    expect((await erro(new AbrirConselho(deps).executar(secretaria, 't1', { data: '2027-07-20' }))).message)
      .toMatch(/Só o director de turma ou o director/);
    expect((await erro(new AbrirConselho(deps).executar(director, 't1', { data: '2027-07-20', presentes: ['p9'] }))).message)
      .toMatch(/Só os professores da turma/);
  });

  it('fechar regista os totais dos votos; reabrir é da direcção pedagógica', async () => {
    const { deps, registo } = conselhoFalso({ conselho: { id: 'cn1', estado: 'aberto' } });
    await new FecharConselho(deps).executar(director, 't1');
    expect(registo.fechados).toEqual([{ id: 'cn1', por: 'u1', estado: 'fechado' }]);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'fechar', depois: { votos: 2, valores: 3 } });

    const { deps: fechado, registo: r2 } = conselhoFalso({ conselho: { id: 'cn1', estado: 'fechado' } });
    expect((await erro(new ReabrirConselho(fechado).executar(secretaria, 't1', { motivo: 'x' }))).message).toMatch(/direcção pedagógica/);
    await new ReabrirConselho(fechado).executar(director, 't1', { motivo: 'Engano' });
    expect(r2.reabertos).toEqual([{ id: 'cn1', estado: 'aberto' }]);
    expect(r2.auditoria[0]).toMatchObject({ accao: 'reabrir', justificacao: 'Engano' });
  });
});

describe('Libertar o acesso mestre', () => {
  it('abre o conselho se ainda não estava aberto, liberta para o dia e audita; só a direcção pedagógica', async () => {
    const libertados = [];
    const { deps, registo } = conselhoFalso({ libertarAcessoMestre: async (id, d) => libertados.push([id, d]) });
    await new LibertarConselho(deps).executar(director, 't1', {});
    expect(registo.inseridos).toEqual([{ escolaId: 'e1', turmaId: 't1', data: '2027-07-20', presentes: [], abertoPor: 'u1' }]);
    expect(libertados).toEqual([['cn1', { dia: '2027-07-20', por: 'u1' }]]);
    expect(registo.auditoria.map((a) => a.accao)).toEqual(['abrir', 'libertar_mestre']);
    expect((await erro(new LibertarConselho(deps).executar({ ...director, perfil: 'professor' }, 't1', {}))).message).toMatch(/libertam o acesso mestre/);
    const { deps: fechado } = conselhoFalso({ conselho: { id: 'cn1', estado: 'fechado' } });
    expect((await erro(new LibertarConselho(fechado).executar(director, 't1', {}))).message).toMatch(/está fechada/);
    const { deps: cedo } = conselhoFalso({ publicado: false });
    expect((await erro(new LibertarConselho(cedo).executar(director, 't1', {}))).message).toMatch(/3\.º trimestre/);
  });
});

describe('Votos', () => {
  it('grava os votos válidos, recusa disciplinas e matrículas de fora, e audita uma vez por lote', async () => {
    const { deps, registo } = conselhoFalso({ conselho: { id: 'cn1', estado: 'aberto' } });
    await new VotarConselho(deps).executar(director, 't1', [{ matricula: 'm1', disciplina: 'd1', valores: 1, justificacao: 'Esforço' }]);
    // Média 9, voto 1: mais 1,5 em cada avaliação (MAC 10,5; MT 9,5; nota 10)
    expect(registo.votos).toEqual([{ escolaId: 'e1', conselhoId: 'cn1', matriculaId: 'm1', disciplinaId: 'd1', valores: 1,
      justificacao: 'Esforço', registadoPor: 'u1', pesosAc: [20, 20, 20, 20, 20],
      ajuste: { acrescimo: 1.5, ac: Array(3).fill([10.5, null, null, null, null]), mac: [10.5, 10.5, 10.5] } }]);
    expect(registo.auditoria.filter((a) => a.accao === 'votar')).toHaveLength(1);
    expect((await erro(new VotarConselho(deps).executar(director, 't1', [{ matricula: 'm1', disciplina: 'd9', valores: 1 }]))).message)
      .toBe('Voto 1: a disciplina não pertence ao plano da turma.');
    expect((await erro(new VotarConselho(deps).executar(director, 't1', [{ matricula: 'm9', disciplina: 'd1', valores: 1 }]))).message)
      .toBe('Voto 1: a matrícula não é de um aluno avaliado nesta turma.');
  });

  it('o director de turma só vota com o acesso mestre libertado para o próprio dia', async () => {
    const dt = { id: 'u3', perfil: 'professor', escolaId: 'e1' };
    const votar = (conselho) => {
      const { deps, registo } = conselhoFalso({ conselho, turma: { ehDirectorTurma: true } });
      return { registo, p: new VotarConselho(deps).executar(dt, 't1', [{ matricula: 'm1', disciplina: 'd1', valores: 1 }]) };
    };
    for (const mestre_dia of [null, '2027-07-19']) {
      const { p, registo } = votar({ id: 'cn1', estado: 'aberto', mestre_dia });
      expect((await erro(p)).message).toMatch(/ainda não foi libertado para hoje/);
      expect(registo.votos).toEqual([]);
    }
    const { p, registo } = votar({ id: 'cn1', estado: 'aberto', mestre_dia: '2027-07-20' });
    await p;
    expect(registo.votos).toHaveLength(1);
  });

  it('se nem com as avaliações no máximo se chega à mínima, recusa e diz porquê', async () => {
    const { deps } = conselhoFalso({ conselho: { id: 'cn1', estado: 'aberto' }, notaCalculada: async () => ({ nota_calculada: 2, nota_final: 2 }),
      notasDoVoto: async () => ({ exame: null, trimestres: [1, 2, 3].map(() => ({ ac1: 2, ac2: null, ac3: null, ac4: null, ac5: null, mac: 2, npp: 2, npt: 2, so_mac: false })) }) });
    expect((await erro(new VotarConselho(deps).executar(director, 't1', [{ matricula: 'm1', disciplina: 'd1', valores: 8 }]))).message)
      .toBe('Voto 1 (MAT): mesmo com as avaliações no máximo da escala, a nota final não chega a 10.');
  });

  it('valores 0 retira o voto que existia; sem voto antes, não faz nada', async () => {
    const { deps, registo } = conselhoFalso({ conselho: { id: 'cn1', estado: 'aberto' }, voto: async () => ({ valores: 2 }) });
    await new VotarConselho(deps).executar(director, 't1', [{ matricula: 'm1', disciplina: 'd1', valores: 0 }]);
    expect(registo.apagados).toEqual([['m1', 'd1']]);
    const { deps: semVoto, registo: r2 } = conselhoFalso({ conselho: { id: 'cn1', estado: 'aberto' } });
    await new VotarConselho(semVoto).executar(director, 't1', [{ matricula: 'm1', disciplina: 'd1', valores: 0 }]);
    expect(r2.apagados).toEqual([]);
    expect(r2.auditoria.filter((a) => a.accao === 'votar')).toHaveLength(0);
  });
});

describe('Visão única', () => {
  it('médias de cada coluna sem as notas em falta; turma sem notas numéricas é recusada', async () => {
    const { deps } = conselhoFalso({
      mtsDaTurma: async () => [{ matricula_id: 'm1', disciplina_id: 'd1', trimestre: 1, mt: '9.5' }],
      finaisDaTurma: async () => [{ matricula_id: 'm1', disciplina_id: 'd1', nota_final: 10, votos: 1 }],
    });
    const v = await new VisaoUnica(deps).executar(director, 't1');
    expect(v.linhas[0].notas.d1).toEqual({ mts: [9.5, null, null], final: 10, votos: 1 });
    expect(v.medias.d1).toEqual({ mts: [9.5, null, null], final: 10 });
    expect(v.nomeFinal).toBeTruthy();
    const { deps: descritiva } = conselhoFalso({ turma: { avaliacao_qualitativa: true } });
    expect((await erro(new VisaoUnica(descritiva).executar(director, 't1'))).message).toBe('Esta turma não tem notas numéricas por trimestre.');
  });
});

describe('ConselhoController', () => {
  it('abrir responde 201; o relatório em PDF sai como ficheiro', async () => {
    const casosDeUso = () => ({
      abrir: { executar: async () => ({ estado: 'aberto' }) },
      relatorioPdf: { executar: async () => Buffer.from('%PDF') },
    });
    const ctrl = new ConselhoController({ casosDeUso });
    const res = { s: null, corpo: null, tipo: null, nome: null,
      status(s) { this.s = s; return this; }, json(c) { this.corpo = c; return this; },
      type(t) { this.tipo = t; return this; }, attachment(n) { this.nome = n; return this; }, send(b) { this.corpo = b; return this; } };
    await ctrl.abrir({ bd: 'bd', utilizador: director, dados: { params: { id: 't1' }, body: {} } }, res);
    expect([res.s, res.corpo]).toEqual([201, { estado: 'aberto' }]);
    await ctrl.relatorio({ bd: 'bd', utilizador: director, dados: { params: { id: 't1' }, query: { formato: 'pdf' } } }, res);
    expect([res.tipo, res.nome]).toEqual(['application/pdf', 'relatorio-conselho-de-notas.pdf']);
  });
});
