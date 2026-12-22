import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  CriarAno, ActualizarAno, ActivarAno, ProlongarTrimestreTurma, CriarClasse, ActualizarClasse, CriarCurso, ActualizarCurso,
  ActualizarDisciplina, CriarPlano, SubstituirPlano, anoActivo,
} from '../../src/aplicacao/estrutura/index.js';
import { RegrasEstrutura } from '../../src/dominio/estrutura/index.js';
import { EstruturaController } from '../../src/controladores/EstruturaController.js';

// Fase 3: os casos de uso da estrutura de ensino com um repositório falso (sem base de dados). Os testes de
// integração (estrutura, anos-lectivos, planos, prolongamentos…) continuam a provar o comportamento de fora.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1' };
const coordenador = { id: 'u4', perfil: 'coordenador', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const TRIMESTRES = [
  { numero: 2, inicio: '2027-01-05', fim: '2027-04-10', aberto: true },
  { numero: 1, inicio: '2026-09-01', fim: '2026-12-15', aberto: true },
  { numero: 3, inicio: '2027-04-20', fim: '2027-07-20', aberto: false },
];

function estruturaFalsa(consultas = {}) {
  const registo = { anos: [], trimestres: [], designacoes: [], activados: [], prolongamentos: [], apagados: [], classes: [],
    macs: [], cursos: [], planos: [], linhas: [], auditoria: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    ano: async (id) => ({ id, designacao: '2026/2027', activo: false, trimestres_pelas_datas: true, trimestres: [] }),
    anoActivo: async () => null,
    anoTemMatriculas: async () => true,
    inserirAno: async (e, d) => { registo.anos.push(d); return { id: 'al1' }; },
    inserirTrimestre: async (e, a, t) => registo.trimestres.push(t.numero),
    mudarDesignacao: async (id, d) => registo.designacoes.push(d),
    mudarTrimestresPelasDatas: async () => {},
    actualizarTrimestre: async () => {},
    activarAno: async (e, id) => registo.activados.push(id),
    turmaComAno: async () => ({ id: 't1', ano_lectivo_id: 'al1' }),
    trimestre: async () => ({ fim: '2026-12-15' }),
    prolongamento: async () => null,
    gravarProlongamento: async (e, t, n, ate) => registo.prolongamentos.push([t, n, ate]),
    apagarProlongamento: async (t, n) => registo.apagados.push([t, n]),
    classeDoCatalogo: async (codigo) => ({ codigo, ciclo: { 2: 'primario', 7: 'i_ciclo', 10: 'ii_ciclo', 13: 'ii_ciclo' }[codigo] ?? 'ii_ciclo' }),
    inserirClasse: async (d) => { registo.classes.push(d); return { id: 'c1', ...d }; },
    classe: async (id) => ({ id, designacao: '7.ª Classe' }),
    classeSimples: async () => ({ id: 'c1', pesos_ac: [1, 1, 1, 1, 1] }),
    actualizarClasse: async (id, e, d) => ({ id, ...d }),
    recalcularMacs: async (...a) => { registo.macs.push(a); return 12; },
    ehCoordenadorDaEscola: async (id) => id === 'u4',
    coordenaCurso: async () => false,
    inserirCurso: async (d) => { registo.cursos.push(d); return { id: 'cu1', ...d }; },
    curso: async () => ({ id: 'cu1', coordenador_id: 'u9' }),
    actualizarCurso: async (id, e, d) => ({ id, ...d }),
    actualizarDisciplina: async () => null,
    inserirPlano: async (d) => { registo.planos.push(d); return { id: 'p1' }; },
    substituirDisciplinasDoPlano: async (id, l) => registo.linhas.push(l),
    plano: async (id) => ({ id, classe: 'c1', curso: null, disciplinas: [] }),
    planoDaEscola: async (id) => ({ id, classe: 'c1', curso: 'cu1', disciplinas: [] }),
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

describe('Regras da estrutura (domínio)', () => {
  it('trimestres 1, 2 e 3, ordenados e sem sobreposição', () => {
    expect(RegrasEstrutura.validarTrimestres(TRIMESTRES).map((t) => t.numero)).toEqual([1, 2, 3]);
    expect(() => RegrasEstrutura.validarTrimestres(TRIMESTRES.slice(0, 2))).toThrow(/1, 2 e 3/);
    expect(() => RegrasEstrutura.validarTrimestres([...TRIMESTRES.slice(0, 2), { numero: 3, inicio: '2027-04-01', fim: '2027-07-20' }]))
      .toThrow(/sobrepor/);
  });

  it('configuração por omissão do Primário e das classes de exame', () => {
    expect(RegrasEstrutura.configPorOmissao('2', 'primario')).toMatchObject({ escalaMaxima: 10, notaMinimaAprovacao: 5, classeDeExame: false });
    expect(RegrasEstrutura.configPorOmissao('9', 'i_ciclo')).toMatchObject({ escalaMaxima: 20, classeDeExame: true });
    expect(RegrasEstrutura.configPorOmissao('13', 'ii_ciclo').apenasEstagio).toBe(true);
  });
});

describe('Anos lectivos', () => {
  it('cria o ano com os três trimestres por ordem e regista na transacção', async () => {
    const { deps, registo } = estruturaFalsa();
    await new CriarAno(deps).executar(director, { designacao: '2026/2027', trimestres: TRIMESTRES });
    expect(registo.trimestres).toEqual([1, 2, 3]);
    expect(registo.anos[0]).toEqual({ designacao: '2026/2027', trimestresPelasDatas: true });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'criar', entidadeId: 'al1' });
  });

  it('com matrículas, a designação não muda de ano; corrigir sem mudar o ano passa', async () => {
    const { deps, registo } = estruturaFalsa();
    expect((await erro(new ActualizarAno(deps).executar(director, 'al1', { designacao: '2027/2028' }))).message).toMatch(/já tem matrículas/);
    await new ActualizarAno(deps).executar(director, 'al1', { designacao: '2026-2027' });
    expect(registo.designacoes).toEqual(['2026-2027']);
  });

  it('activar regista e ano de outra escola dá 404', async () => {
    const { deps, registo } = estruturaFalsa();
    await new ActivarAno(deps).executar(director, 'al1');
    expect(registo.activados).toEqual(['al1']);
    const outra = estruturaFalsa({ ano: async () => null });
    expect((await erro(new ActivarAno(outra.deps).executar(director, 'x'))).estado).toBe(404);
  });

  it('prolongar grava e sem data tira o prolongamento', async () => {
    const { deps, registo } = estruturaFalsa();
    expect(await new ProlongarTrimestreTurma(deps).executar(director, 't1', 1, '2026-12-20')).toEqual({ turma: 't1', trimestre: 1, ate: '2026-12-20' });
    await new ProlongarTrimestreTurma(deps).executar(director, 't1', 1, null);
    expect(registo.prolongamentos).toEqual([['t1', 1, '2026-12-20']]);
    expect(registo.apagados).toEqual([['t1', 1]]);
    expect(registo.auditoria[1]).toMatchObject({ accao: 'prolongar_trimestre', depois: { trimestre: 1, ate: null } });
  });

  it('o ano activo em falta é um erro de regra', async () => {
    const { uow } = estruturaFalsa();
    expect((await erro(anoActivo(null, 'e1', uow))).estado).toBe(422);
  });
});

describe('Classes', () => {
  it('a 13.ª só no técnico-profissional e o Primário só no ramo geral', async () => {
    const { deps } = estruturaFalsa();
    expect((await erro(new CriarClasse(deps).executar(director, { codigo: '13' }))).message).toMatch(/13\.ª classe/);
    expect((await erro(new CriarClasse(deps).executar(director, { codigo: '2', ramo: 'tecnico_profissional' }))).message).toMatch(/Primário só tem o ramo geral/);
  });

  it('o I Ciclo também pode ser do técnico-profissional (cursos técnicos básicos)', async () => {
    const { deps, registo } = estruturaFalsa();
    await new CriarClasse(deps).executar(director, { codigo: '7', ramo: 'tecnico_profissional' });
    expect(registo.classes[0]).toMatchObject({ codigo: '7', ramo: 'tecnico_profissional', escala_maxima: 20 });
  });

  it('cria com a configuração por omissão, que o pedido pode mudar', async () => {
    const { deps, registo } = estruturaFalsa();
    await new CriarClasse(deps).executar(director, { codigo: '2', maxNegativas: 3 });
    expect(registo.classes[0]).toMatchObject({ escola_id: 'e1', codigo: '2', ramo: 'geral', escala_maxima: 10, max_negativas: 3 });
  });

  it('novos pesos das ACs recalculam o MAC; os mesmos pesos não', async () => {
    const { deps, registo } = estruturaFalsa();
    await new ActualizarClasse(deps).executar(director, 'c1', { pesosAc: [1, 1, 1, 1, 1] });
    expect(registo.macs).toEqual([]);
    await new ActualizarClasse(deps).executar(director, 'c1', { pesosAc: [2, 1, 1, 1, 1] });
    expect(registo.macs).toEqual([['c1', [2, 1, 1, 1, 1], 'e1']]);
    expect(registo.auditoria[1].depois.macsRecalculados).toBe(12);
  });
});

describe('Cursos, disciplinas e planos', () => {
  it('o coordenador que cria um curso fica como coordenador', async () => {
    const { deps, registo } = estruturaFalsa();
    await new CriarCurso(deps).executar(coordenador, { nome: 'Informática', sigla: 'INF', ramo: 'tecnico_profissional', coordenador: 'u7' });
    expect(registo.cursos[0].coordenador_id).toBe('u4');
    expect((await erro(new CriarCurso(deps).executar(director, { nome: 'X', coordenador: 'u7' }))).message).toMatch(/não é um coordenador/);
  });

  it('o coordenador só altera os cursos que coordena', async () => {
    const { deps } = estruturaFalsa();
    expect((await erro(new ActualizarCurso(deps).executar(coordenador, 'cu1', { nome: 'Y' }))).codigo).toBe('PROIBIDO');
  });

  it('disciplina de outra escola dá 404', async () => {
    expect((await erro(new ActualizarDisciplina(estruturaFalsa().deps).executar(director, 'd1', { nome: 'Z' }))).estado).toBe(404);
  });

  it('plano: disciplinas repetidas são recusadas; grava as linhas do plano', async () => {
    const { deps, registo } = estruturaFalsa();
    const d = { disciplina: 'd1', cargaHorariaSemanal: 4, chave: true };
    expect((await erro(new CriarPlano(deps).executar(director, { classe: 'c1', disciplinas: [d, d] }))).message).toMatch(/repetir/);
    await new CriarPlano(deps).executar(director, { classe: 'c1', disciplinas: [d] });
    expect(registo.linhas.at(-1)).toEqual([{ escola_id: 'e1', plano_id: 'p1', disciplina_id: 'd1', carga_horaria_semanal: 4, chave: true, componente: null }]);
  });

  it('o coordenador só substitui os planos dos cursos que coordena', async () => {
    const { deps } = estruturaFalsa();
    expect((await erro(new SubstituirPlano(deps).executar(coordenador, 'p1', { disciplinas: [] }))).estado).toBe(403);
  });
});

describe('EstruturaController', () => {
  it('criar responde 201 e listar 200', async () => {
    const casos = () => ({ criarAno: { executar: async () => ({ id: 'al1' }) }, catalogo: { executar: async () => [] } });
    const c = new EstruturaController({ casosDeUso: casos });
    const res = () => ({ status(s) { this.s = s; return this; }, json(x) { this.x = x; } });
    const r1 = res();
    await c.criarAno({ bd: {}, utilizador: director, dados: { body: {} } }, r1);
    const r2 = res();
    await c.catalogo({ bd: {}, utilizador: director }, r2);
    expect([r1.s, r1.x, r2.s, r2.x]).toEqual([201, { id: 'al1' }, 200, []]);
  });
});
