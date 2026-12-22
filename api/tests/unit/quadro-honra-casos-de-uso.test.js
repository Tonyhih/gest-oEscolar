import { describe, it, expect } from 'vitest';
import {
  QuadroHonraDaEscola, QuadroHonraDoPortal, GuardarFotografiaQuadro, PublicarQuadroEspecial, FotografiaDoPortal, EstadoQuadroEspecial,
} from '../../src/aplicacao/quadroHonra/QuadroHonra.js';
import { QuadroHonra } from '../../src/dominio/quadroHonra/index.js';

// Fase 3: os casos de uso do quadro de honra com consultas falsas (sem base de dados). Os testes de integração
// continuam a provar as rotas de fora.

const director = { id: 'd1', perfil: 'director', escolaId: 'e1' };
const encarregado = { id: 'en1', perfil: 'encarregado', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

const turmas = [
  { id: 't1', designacao: '10.ª A', avaliacao: { avaliacaoQualitativa: false, apenasEstagio: false, escalaMaxima: 20 } },
  { id: 't2', designacao: '1.ª A', avaliacao: { avaliacaoQualitativa: true, apenasEstagio: false, escalaMaxima: 10 } },
];
const medias = [
  { turma_id: 't1', id: 'a1', nome: 'Ana', numero_processo: '1', media: '16.333', disciplinas: 3 },
  { turma_id: 't1', id: 'a2', nome: 'Bia', numero_processo: '2', media: '12', disciplinas: 3 },
];

function quadroFalso({ quadro = null, fotos = [], publicado = null } = {}) {
  const registo = { auditoria: [], fotografias: [], publicado: null, pedidos: [] };
  const consultas = {
    trimestresComNotas: async (ids, permitidos = [1, 2, 3]) => [1, 2].filter((t) => permitidos.includes(t)),
    medias: async (ids, trimestres) => { registo.pedidos.push({ ids, trimestres }); return medias; },
    turmaDoAluno: async () => ({ id: 't1', designacao: '10.ª A', escala_maxima: 20, avaliacao_qualitativa: false, apenas_estagio: false }),
    trimestresPublicados: async () => [1],
    anoActivo: async () => ({ id: 'ano1', designacao: '2026/2027' }),
    quadroDoAno: async () => quadro,
    comFotografia: async () => new Set(fotos),
    guardarFotografia: async (f) => registo.fotografias.push(f),
    publicar: async (id, lista) => { registo.publicado = lista; return { ...quadro, publicado: true, alunos: lista }; },
    publicadoDaEscola: async () => publicado,
    fotografia: async () => ({ tipo: 'image/png', b64: 'iVBO\nRw==' }),
  };
  const deps = {
    // publicar guarda o que o observador da auditoria gravaria
    repositorio: { consultas, publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))) },
    turmas: { listar: async () => turmas },
    portal: { alunosPermitidos: async () => [{ id: 'a2' }] },
    imagem: { lerFotografia: () => ({ tipo: 'image/png', base64: 'AAA' }) },
  };
  return { deps, registo };
}

describe('Quadro de honra calculado', () => {
  it('da escola: só turmas numéricas, último trimestre com notas, número de processo, só quem chega aos 15', async () => {
    const { deps, registo } = quadroFalso();
    const r = await new QuadroHonraDaEscola(deps).executar(director, {});
    expect([r.periodo, r.trimestresComNotas, r.limiar]).toEqual([2, [1, 2], 15]);
    expect(r.turmas).toEqual([{ id: 't1', designacao: '10.ª A' }]);
    expect(registo.pedidos[0]).toEqual({ ids: ['t1'], trimestres: [2] });
    expect(r.alunos).toEqual([{ posicao: 1, media: 16.33, escalaMaxima: 20, disciplinas: 3,
      aluno: { id: 'a1', nome: 'Ana', numeroProcesso: '1' }, turma: { id: 't1', designacao: '10.ª A' } }]);
    expect((await erro(new QuadroHonraDaEscola(deps).executar(director, { turma: 't2' }))).codigo).toBe('NAO_ENCONTRADO');
  });

  it('do portal: só os alunos permitidos, só trimestres publicados, a posição do próprio sem o processo dos colegas', async () => {
    const { deps, registo } = quadroFalso();
    expect((await erro(new QuadroHonraDoPortal(deps).executar(encarregado, 'a1'))).codigo).toBe('NAO_ENCONTRADO');
    const r = await new QuadroHonraDoPortal(deps).executar(encarregado, 'a2', { periodo: 'ano' });
    expect(registo.pedidos[0].trimestres).toEqual([1]);
    expect(r.alunos[0].aluno).toEqual({ id: 'a1', nome: 'Ana' });
    expect(r.proprio).toEqual({ posicao: 2, total: 2, media: 12, mediaTurma: null });
    expect(QuadroHonra.semQuadroNoPortal().disponivel).toBe(false);
  });
});

describe('Quadro de honra especial', () => {
  const quadro = { id: 'q1', periodo: '2', titulo: 'Quadro', publicado: false, alunos: [] };

  it('sem configuração não se juntam fotografias; só aos alunos do quadro; fica na auditoria', async () => {
    expect((await erro(new GuardarFotografiaQuadro(quadroFalso().deps).executar(director, 'a1', { imagem: 'x' }))).codigo).toBe('REGRA');
    const { deps, registo } = quadroFalso({ quadro });
    expect((await erro(new GuardarFotografiaQuadro(deps).executar(director, 'a2', { imagem: 'x' }))).codigo).toBe('REGRA');
    expect(await new GuardarFotografiaQuadro(deps).executar(director, 'a1', { imagem: 'x' })).toEqual({ fotografia: true });
    expect(registo.fotografias[0]).toMatchObject({ quadroId: 'q1', alunoId: 'a1', tipo: 'image/png', base64: 'AAA' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', entidade: 'quadro_honra', accao: 'fotografia', depois: { aluno: 'a1' } });
  });

  it('publicar guarda a lista sem o processo nem o id da turma; o estado marca quem tem fotografia', async () => {
    const { deps, registo } = quadroFalso({ quadro, fotos: ['a1'] });
    const r = await new PublicarQuadroEspecial(deps).executar(director);
    expect(r).toMatchObject({ id: 'q1', periodo: 2, publicado: true });
    expect(registo.publicado).toEqual([{ posicao: 1, media: 16.33, escalaMaxima: 20, disciplinas: 3, aluno: { id: 'a1', nome: 'Ana' }, turma: { designacao: '10.ª A' } }]);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'publicar', depois: { periodo: '2', alunos: 1 } });
    const e = await new EstadoQuadroEspecial(deps).executar(director);
    expect(e.alunos[0].fotografia).toBe(true);
    expect(e.publicados).toEqual([]);
  });

  it('no portal só se vê a fotografia de quem está no quadro publicado', async () => {
    const publicado = { id: 'q1', alunos: [{ aluno: { id: 'a1', nome: 'Ana' } }] };
    const { deps } = quadroFalso({ publicado });
    expect((await erro(new FotografiaDoPortal(deps).executar(encarregado, 'a2', 'a9'))).codigo).toBe('NAO_ENCONTRADO');
    expect(await new FotografiaDoPortal(deps).executar(encarregado, 'a2', 'a1')).toEqual({ imagem: 'data:image/png;base64,iVBORw==' });
  });
});
