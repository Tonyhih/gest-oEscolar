import { describe, it, expect } from 'vitest';
import { PlanoDoCatalogo } from '../../src/dominio/estrutura/PlanoDoCatalogo.js';

const curso = { codigo: 'c018', nome: 'Técnico de Informática', sigla: 'INF', ramo: 'tecnico_profissional', ciclo: 'ii_ciclo', com_curso: true };
const catalogo = new Map([
  ['d001', { codigo: 'd001', nome: 'Língua Portuguesa', sigla: 'LP', nomes_originais: ['Português'] }],
  ['d005', { codigo: 'd005', nome: 'Matemática', sigla: 'MAT', nomes_originais: [] }],
  ['d090', { codigo: 'd090', nome: 'Projecto Tecnológico', sigla: 'PT', nomes_originais: [] }],
]);
const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('Plano a partir do catálogo', () => {
  it('a classe tem de ter grelha e ser do ramo e do ciclo do curso', () => {
    const classe = { designacao: '11.ª classe', ramo: 'tecnico_profissional', ciclo: 'ii_ciclo' };
    expect(erro(() => PlanoDoCatalogo.exigirClasseDoCurso(classe, curso, null)).message).toMatch(/não tem plano curricular/);
    expect(erro(() => PlanoDoCatalogo.exigirClasseDoCurso({ ...classe, ramo: 'geral' }, curso, {})).message).toMatch(/ramo/);
    expect(erro(() => PlanoDoCatalogo.exigirClasseDoCurso({ ...classe, ciclo: 'i_ciclo' }, curso, {})).message).toMatch(/ciclo/);
    expect(() => PlanoDoCatalogo.exigirClasseDoCurso(classe, curso, {})).not.toThrow();
  });

  it('encontra o curso e as disciplinas da escola pela ligação ou pelo mesmo nome (sem acentos nem maiúsculas)', () => {
    expect(PlanoDoCatalogo.cursoDaEscola(curso, [{ id: 'k1', nome: 'tecnico de informatica', ramo: 'tecnico_profissional' }]).id).toBe('k1');
    expect(PlanoDoCatalogo.cursoDaEscola(curso, [{ id: 'k1', nome: 'Técnico de Informática', ramo: 'geral' }])).toBeUndefined();
    expect(PlanoDoCatalogo.cursoDaEscola(curso, [{ id: 'k2', nome: 'Outro nome', catalogo_curso: 'c018' }]).id).toBe('k2');
    // «Português» é um dos nomes da Língua Portuguesa nas fontes
    expect(PlanoDoCatalogo.disciplinaDaEscola(catalogo.get('d001'), [{ id: 'x', nome: 'Português' }]).id).toBe('x');
    // Uma disciplina já ligada a outra entrada do catálogo não se reutiliza pelo nome
    expect(PlanoDoCatalogo.disciplinaDaEscola(catalogo.get('d005'), [{ id: 'y', nome: 'Matemática', catalogo_disciplina: 'd999' }])).toBeUndefined();
  });

  it('dá uma sigla livre', () => {
    expect(PlanoDoCatalogo.siglaLivre('MAT', new Set(['LP']))).toBe('MAT');
    expect(PlanoDoCatalogo.siglaLivre('MAT', new Set(['mat', 'MAT2']))).toBe('MAT3');
  });

  it('prepara o que falta: reutiliza, liga e cria, com siglas sem repetir', () => {
    const p = PlanoDoCatalogo.preparar({
      curso, catalogo,
      cursosEscola: [{ id: 'k1', nome: 'Técnico de Informática', ramo: 'tecnico_profissional', sigla: 'TI' }],
      disciplinasEscola: [{ id: 'lp', nome: 'Português', sigla: 'LP' }, { id: 'pt', nome: 'Programação', sigla: 'PT' }],
      linhas: [{ catalogo: 'd001', cargaHorariaSemanal: 3 }, { catalogo: 'd090', cargaHorariaSemanal: 8, chave: true }, { disciplina: 'pt' }],
    });
    expect(p.curso).toEqual({ id: 'k1', ligar: 'c018' });
    expect(p.disciplinasALigar).toEqual([{ id: 'lp', catalogoDisciplina: 'd001' }]);
    expect(p.disciplinasNovas).toEqual([{ nome: 'Projecto Tecnológico', sigla: 'PT2', catalogoDisciplina: 'd090' }]);
    expect(p.linhas).toEqual([
      { disciplina: 'lp', nova: null, cargaHorariaSemanal: 3, chave: false, componente: null },
      { disciplina: null, nova: 0, cargaHorariaSemanal: 8, chave: true, componente: null },
      { disciplina: 'pt', nova: null, cargaHorariaSemanal: undefined, chave: false, componente: null },
    ]);
  });

  it('cria o curso quando a escola não o tem; sem curso no Primário e no I Ciclo geral', () => {
    const novo = PlanoDoCatalogo.preparar({ curso, catalogo, cursosEscola: [{ id: 'k', nome: 'X', sigla: 'INF' }], disciplinasEscola: [], linhas: [{ catalogo: 'd005' }] });
    expect(novo.curso).toEqual({ novo: { nome: 'Técnico de Informática', sigla: 'INF2', ramo: 'tecnico_profissional', catalogoCurso: 'c018' } });
    const primario = PlanoDoCatalogo.preparar({ curso: { ...curso, com_curso: false }, catalogo, cursosEscola: [], disciplinasEscola: [], linhas: [{ catalogo: 'd005' }] });
    expect(primario.curso).toBeNull();
  });

  it('recusa disciplinas de fora da escola ou do catálogo, e repetidas', () => {
    const base = { curso, catalogo, cursosEscola: [], disciplinasEscola: [{ id: 'lp', nome: 'Língua Portuguesa', sigla: 'LP' }] };
    expect(erro(() => PlanoDoCatalogo.preparar({ ...base, linhas: [{ disciplina: 'outra' }] })).message).toMatch(/não é desta escola/);
    expect(erro(() => PlanoDoCatalogo.preparar({ ...base, linhas: [{ catalogo: 'd777' }] })).message).toMatch(/não está no catálogo/);
    expect(erro(() => PlanoDoCatalogo.preparar({ ...base, linhas: [{ catalogo: 'd001' }, { disciplina: 'lp' }] })).message).toMatch(/repetir/);
    expect(erro(() => PlanoDoCatalogo.preparar({ ...base, linhas: [{ catalogo: 'd005' }, { catalogo: 'd005' }] })).message).toMatch(/repetir/);
  });
});
