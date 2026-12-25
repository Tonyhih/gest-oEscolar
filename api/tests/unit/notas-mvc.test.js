import { describe, it, expect } from 'vitest';
import { LancarNotas, PublicarTrimestre } from '../../src/aplicacao/notas/index.js';
import { ApresentadorPauta } from '../../src/vistas/notas/ApresentadorPauta.js';
import { ApresentadorNotas } from '../../src/vistas/notas/ApresentadorNotas.js';
import { NotasController } from '../../src/controladores/NotasController.js';
import { EstadoTrimestre } from '../../src/dominio/avaliacao/index.js';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';

const TURMA = {
  id: 't1', ano_lectivo_id: 'al', escala_maxima: 20, nota_minima_aprovacao: 10, minimo_negativa: 7, max_negativas: 2,
  classe_de_exame: false, avaliacao_qualitativa: false, apenas_estagio: false, ramo: 'geral', pesos_ac: [1, 1, 1, 1, 1],
  ehDirectorTurma: false, disciplinasDoProfessor: ['mat'], designacao_curta: '7.ª A',
};

/** Dependências falsas: os casos de uso testam-se sem base de dados (injecção manual). */
function falsas({ estado = { aberto: true }, activas, emFalta = 0, turma = {} } = {}) {
  const registo = { gravadas: [], eventos: new EventosDaOperacao(), publicacoes: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    notasGravadas: async () => [],
    gravarNotas: async (d) => registo.gravadas.push(d),
    registarPublicacao: async (...a) => registo.publicacoes.push(a),
  };
  const deps = {
    repositorio: {
      estadoTrimestre: async () => new EstadoTrimestre(estado),
      contarMatriculasActivas: async (_t, m) => activas ?? new Set(m).size,
      grelha: async () => [{ matricula: 'm1', nota_final: null }],
      notasEmFalta: async () => emFalta,
      emTransaccao: (fn) => fn(uow, registo.eventos),
    },
    turmas: { obterAcessivel: async () => ({ ...TURMA, ...turma }), disciplinas: async () => [{ id: 'mat', sigla: 'MAT' }] },
  };
  return { deps, registo };
}

const professor = { id: 'u1', perfil: 'professor', escolaId: 'e1' };

describe('Caso de uso LancarNotas', () => {
  it('grava a grelha normalizada e regista o evento na mesma transacção (a auditoria é do observador)', async () => {
    const { deps, registo } = falsas();
    const r = await new LancarNotas(deps).executar(professor,
      { turmaId: 't1', disciplinaId: 'mat', trimestre: 1, itens: [{ matricula: 'm1', npp: 12, npt: 14 }] });
    expect(r).toEqual({ linhas: [{ matricula: 'm1', nota_final: null }], publicada: false, aberto: true });
    expect(registo.gravadas[0]).toMatchObject({ disciplinaId: 'mat', trimestre: 1, lancadaPor: 'u1',
      colunas: { matriculas: ['m1'], npp: [12], npt: [14] } });
    const [evento] = registo.eventos.pendentes;
    expect(evento.tipo).toBe('NotasLancadas');
    expect(evento.autor).toEqual({ id: 'u1', escolaId: 'e1' });
    expect(evento.registoAuditoria()).toMatchObject({ entidade: 'nota', entidadeId: 't1', accao: 'lancar', justificacao: null,
      depois: { disciplina: 'mat', trimestre: 1 } });
  });
  it('não grava nada se a regra falhar', async () => {
    const { deps, registo } = falsas({ estado: { aberto: false } });
    await expect(new LancarNotas(deps).executar(professor, { turmaId: 't1', disciplinaId: 'mat', trimestre: 1, itens: [] }))
      .rejects.toThrow(/fechado/);
    const outra = falsas({ activas: 0 });
    await expect(new LancarNotas(outra.deps).executar(professor, { turmaId: 't1', disciplinaId: 'mat', trimestre: 1, itens: [{ matricula: 'x' }] }))
      .rejects.toThrow(/não pertencem/);
    expect(registo.gravadas.length + outra.registo.gravadas.length).toBe(0);
  });
  it('disciplina fora do plano → 404', async () => {
    const { deps } = falsas();
    const e = await new LancarNotas(deps).executar({ ...professor, perfil: 'director' },
      { turmaId: 't1', disciplinaId: 'fis', trimestre: 1, itens: [] }).catch((x) => x);
    expect(e.estado).toBe(404);
  });
});

describe('Os regimes respondem e o caso de uso recusa (Liskov, F4.5)', () => {
  const director = { id: 'u2', perfil: 'director', escolaId: 'e1' };
  it('na Iniciação não se lançam notas numéricas: 422 com a razão do regime, e nada se grava', async () => {
    const { deps, registo } = falsas({ turma: { avaliacao_qualitativa: true } });
    const e = await new LancarNotas(deps).executar(director, { turmaId: 't1', disciplinaId: 'mat', trimestre: 1, itens: [] }).catch((x) => x);
    expect(e.estado).toBe(422);
    expect(e.message).toBe('Na Iniciação a avaliação é descritiva, sem notas numéricas.');
    expect(registo.gravadas).toEqual([]);
  });
  it('a 13.ª classe não publica trimestres: 422 com a razão do regime', async () => {
    const { deps, registo } = falsas({ turma: { apenas_estagio: true } });
    const e = await new PublicarTrimestre(deps).executar(director, { turmaId: 't1', trimestre: 1 }).catch((x) => x);
    expect(e.estado).toBe(422);
    expect(e.message).toBe('A 13.ª classe não tem notas trimestrais para publicar.');
    expect(registo.publicacoes).toEqual([]);
  });
});

describe('Caso de uso PublicarTrimestre', () => {
  const director = { id: 'u2', perfil: 'director', escolaId: 'e1' };
  it('publica e regista o evento (os avisos às famílias são do observador)', async () => {
    const { deps, registo } = falsas();
    expect(await new PublicarTrimestre(deps).executar(director, { turmaId: 't1', trimestre: 2 }))
      .toEqual({ turma: 't1', trimestre: 2, publicado: true });
    expect(registo.publicacoes).toEqual([['t1', 2, 'u2']]);
    expect(registo.eventos.pendentes.map((e) => e.registoAuditoria()))
      .toEqual([{ entidade: 'nota', entidadeId: 't1', accao: 'publicar', depois: { trimestre: 2 } }]);
  });
  it('recusa com notas em falta', async () => {
    const { deps, registo } = falsas({ emFalta: 3 });
    await expect(new PublicarTrimestre(deps).executar(director, { turmaId: 't1', trimestre: 2 })).rejects.toThrow('Faltam 3 notas');
    expect(registo.publicacoes).toEqual([]);
    expect(registo.eventos.pendentes).toEqual([]);
  });
});

describe('Vistas', () => {
  const pauta = {
    turma: TURMA, disciplinas: [{ id: 'mat', sigla: 'MAT', nome: 'Matemática', chave: true, extra: 1 }], trimestre: null,
    linhas: [
      { aluno: { numeroProcesso: '=1+1', nome: 'Ana; "Bia"' }, notas: { MAT: 12 }, negativas: 0, situacao: 'transita' },
      { aluno: { numeroProcesso: '7', nome: '@SOMA(A1)' }, notas: { MAT: -1 }, negativas: 1, situacao: 'nao_transita' },
    ],
  };
  it('JSON da pauta: cabeçalho da turma; `publicada` só quando existe', () => {
    const j = ApresentadorPauta.json(pauta);
    expect(j.turma).toEqual({ id: 't1', designacao: '7.ª A', escalaMaxima: 20, notaMinimaAprovacao: 10, classeDeExame: false });
    expect(j.disciplinas).toEqual([{ id: 'mat', sigla: 'MAT', nome: 'Matemática', chave: true }]);
    expect('publicada' in j).toBe(false);
    expect(ApresentadorPauta.json({ ...pauta, publicada: true }).publicada).toBe(true);
  });
  it('CSV: BOM, separador ;, aspas e fórmulas neutralizadas, números intactos', () => {
    const csv = ApresentadorPauta.csv(pauta);
    expect(csv.startsWith('\uFEFFN.º processo;Nome;MAT;Negativas;Situação\r\n')).toBe(true);
    expect(csv).toContain(`'=1+1;"Ana; ""Bia""";12;0;Transita`);
    expect(csv).toContain(`7;'@SOMA(A1);-1;1;Não transita`);
  });
  it('grelha: camelCase e estado de publicação em cada linha', () => {
    expect(ApresentadorNotas.grelha({ linhas: [{ nota_final: 12 }], publicada: true })).toEqual([{ notaFinal: 12, publicada: true }]);
  });
});

describe('NotasController', () => {
  it('chama o caso de uso com os dados do pedido e escolhe a vista', async () => {
    const chamadas = [];
    const casos = () => ({ obterGrelha: { executar: async (u, d) => { chamadas.push([u, d]); return { linhas: [{ ac: [] }], publicada: false }; } } });
    const ctrl = new NotasController({ casosDeUso: casos });
    let enviado;
    await ctrl.obter({ bd: {}, utilizador: professor, dados: { params: { id: 't1', disciplinaId: 'mat' }, query: { trimestre: 2 } } },
      { json: (x) => { enviado = x; } });
    expect(chamadas).toEqual([[professor, { turmaId: 't1', disciplinaId: 'mat', trimestre: 2 }]]);
    expect(enviado).toEqual([{ ac: [], publicada: false }]);
  });
});
