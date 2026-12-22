import { describe, it, expect } from 'vitest';
import {
  avisosDoPlano, corpoDaEscola, corpoDoCatalogo, cursosDoCatalogoParaClasse, diferenteDoCatalogo, estadoDasLinhas, gruposPorComponente,
  juntarDisciplina, limiteSemanal, linhasDoPlano, reporLinha, retiradasDoPlano, retirarLinha, totalSemanal,
} from '@/util/planoCurricular.js';

const grelha = {
  completo: true, nota: null, cursoDaEscola: null,
  disciplinas: [
    { codigo: 'd001', nome: 'Língua Portuguesa', sigla: 'LP', cargaHorariaSemanal: 3, componente: 'sociocultural', disciplinaDaEscola: 'lp' },
    { codigo: 'd005', nome: 'Matemática', sigla: 'MAT', cargaHorariaSemanal: 5, componente: 'cientifica', disciplinaDaEscola: null },
    { codigo: 'd090', nome: 'Projecto Tecnológico', sigla: 'PT', cargaHorariaSemanal: 8, componente: 'tecnica', disciplinaDaEscola: null },
  ],
};
const tecnico11 = { codigo: '11', ramo: 'tecnico_profissional', ciclo: 'ii_ciclo' };

describe('Linhas do plano curricular', () => {
  it('sem plano gravado, a grelha do catálogo vem toda marcada, com os tempos e a componente da grelha', () => {
    const l = linhasDoPlano({ grelha, plano: null, disciplinasEscola: [{ id: 'lp', nome: 'Língua Portuguesa', sigla: 'LP' }, { id: 'ef', nome: 'Educação Física', sigla: 'EF' }] });
    expect(l.map((x) => [x.nome, x.incluida, x.carga, x.componente, x.disciplina])).toEqual([
      ['Língua Portuguesa', true, 3, 'sociocultural', 'lp'], ['Matemática', true, 5, 'cientifica', null], ['Projecto Tecnológico', true, 8, 'tecnica', null],
    ]);
    // Só as disciplinas do plano do curso: a Educação Física da escola não aparece
    expect(l.some((x) => x.nome === 'Educação Física')).toBe(false);
    expect(totalSemanal(l)).toBe(16);
  });

  it('com plano gravado, marca as do plano e junta as que o plano tem fora da grelha', () => {
    const plano = { disciplinas: [{ disciplina: 'lp', nome: 'Língua Portuguesa', sigla: 'LP', cargaHorariaSemanal: 4, chave: true, componente: 'sociocultural' },
                                  { disciplina: 'ef', nome: 'Educação Física', sigla: 'EF', cargaHorariaSemanal: 2, componente: 'sociocultural' }] };
    const l = linhasDoPlano({ grelha, plano, disciplinasEscola: [] });
    expect(l.map((x) => [x.nome, x.incluida, x.carga, x.chaveDisciplina, x.foraDaGrelha])).toEqual([
      ['Língua Portuguesa', true, 4, true, false], ['Matemática', false, 5, false, false], ['Projecto Tecnológico', false, 8, false, false],
      ['Educação Física', true, 2, false, true],
    ]);
    expect(diferenteDoCatalogo(l[0])).toBe(true);
    expect(diferenteDoCatalogo(l[1])).toBe(true);
  });

  it('sem grelha, mostra as disciplinas da escola, como antes', () => {
    const l = linhasDoPlano({ disciplinasEscola: [{ id: 'a', nome: 'A', sigla: 'A' }], plano: null });
    expect(l).toMatchObject([{ disciplina: 'a', incluida: false, doCatalogo: false }]);
  });

  it('junta uma disciplina de fora sem repetir', () => {
    const l = linhasDoPlano({ grelha, plano: null, disciplinasEscola: [] });
    const mais = juntarDisciplina(l, { catalogo: 'd200', nome: 'Inglês Técnico', sigla: 'IT' });
    expect(mais).toHaveLength(4);
    expect(juntarDisciplina(mais, { catalogo: 'd200', nome: 'Inglês Técnico', sigla: 'IT' })).toHaveLength(4);
    expect(juntarDisciplina(mais, { disciplina: 'lp', nome: 'LP', sigla: 'LP' })).toHaveLength(4);
  });

  it('agrupa por componente, pela ordem das grelhas', () => {
    const l = linhasDoPlano({ grelha, plano: null, disciplinasEscola: [] });
    expect(gruposPorComponente([...l].reverse()).map((g) => g.componente)).toEqual(['sociocultural', 'cientifica', 'tecnica']);
    expect(gruposPorComponente([{ componente: '' }]).map((g) => g.componente)).toEqual(['sem']);
  });
});

describe('Avisos e limites', () => {
  it('limites do técnico (28 a 32; 13.ª até 28) e do I Ciclo geral (30)', () => {
    expect(limiteSemanal(tecnico11)).toEqual({ min: 28, max: 32 });
    expect(limiteSemanal({ ...tecnico11, codigo: '13' })).toEqual({ min: 20, max: 28 });
    expect(limiteSemanal({ codigo: '7', ramo: 'geral', ciclo: 'i_ciclo' })).toEqual({ min: 28, max: 30 });
    expect(limiteSemanal({ codigo: '3', ramo: 'geral', ciclo: 'primario' })).toBeNull();
  });
  it('avisa do total fora dos limites, das disciplinas sem tempos e da grelha incompleta', () => {
    const l = linhasDoPlano({ grelha: { ...grelha, completo: false, nota: 'Nota da fonte.' }, plano: null, disciplinasEscola: [] });
    l[1].carga = null;
    const avisos = avisosDoPlano({ linhas: l, classe: tecnico11, grelha: { completo: false, nota: 'Nota da fonte.' } });
    expect(avisos.join(' ')).toMatch(/11 tempos/);
    expect(avisos.join(' ')).toMatch(/Uma disciplina está sem tempos/);
    expect(avisos.join(' ')).toMatch(/incompleta/);
    expect(avisos).toContain('Nota da fonte.');
  });
});

describe('Cursos do catálogo para a classe e corpo do pedido', () => {
  it('só os cursos do mesmo ramo e ciclo com grelha para a classe, agrupados por área', () => {
    const catalogo = [
      { codigo: 'c001', ramo: 'tecnico_profissional', ciclo: 'ii_ciclo', area: 'Administração', classes: [{ classe: '11' }] },
      { codigo: 'c018', ramo: 'tecnico_profissional', ciclo: 'ii_ciclo', area: 'Informática', classes: [{ classe: '11' }] },
      { codigo: 'c007', ramo: 'tecnico_profissional', ciclo: 'i_ciclo', area: 'Informática', classes: [{ classe: '7' }] },
      { codigo: 'c036', ramo: 'geral', ciclo: 'ii_ciclo', area: 'CFB', classes: [{ classe: '11' }] },
    ];
    expect(cursosDoCatalogoParaClasse(catalogo, tecnico11).map((g) => [g.area, g.cursos.map((c) => c.codigo)]))
      .toEqual([['Administração', ['c001']], ['Informática', ['c018']]]);
  });
  it('envia a disciplina da escola quando há, senão o código do catálogo; só as marcadas', () => {
    const l = linhasDoPlano({ grelha, plano: null, disciplinasEscola: [] });
    l[2].incluida = false;
    expect(corpoDoCatalogo({ classe: 'k', catalogoCurso: 'c018', linhas: l, comComponente: true })).toEqual({
      classe: 'k', catalogoCurso: 'c018', disciplinas: [
        { disciplina: 'lp', chave: false, cargaHorariaSemanal: 3, componente: 'sociocultural' },
        { catalogo: 'd005', chave: false, cargaHorariaSemanal: 5, componente: 'cientifica' },
      ],
    });
    expect(corpoDaEscola([{ disciplina: 'a', incluida: true, chaveDisciplina: true, carga: '', componente: '' }], false))
      .toEqual([{ disciplina: 'a', chave: true, cargaHorariaSemanal: undefined, componente: undefined }]);
  });
});

describe('Juntar e retirar disciplinas do plano', () => {
  const plano = { disciplinas: [{ disciplina: 'd1', nome: 'Física', cargaHorariaSemanal: 4, chave: false },
                                { disciplina: 'd2', nome: 'Matemática', cargaHorariaSemanal: 5, chave: true }] };
  const escola = [{ id: 'd1', nome: 'Física', sigla: 'FIS' }, { id: 'd2', nome: 'Matemática', sigla: 'MAT' },
                  { id: 'd3', nome: 'Geografia', sigla: 'GEO' }];

  it('retirar deixa a linha fora do plano e repor volta a pô-la, com os tempos que tinha', () => {
    const l = linhasDoPlano({ plano, disciplinasEscola: escola });
    const sem = retirarLinha(l, 'e:d1');
    expect(sem.filter((x) => x.incluida).map((x) => x.nome)).toEqual(['Matemática']);
    const de = reporLinha(sem, 'e:d1');
    expect(de.find((x) => x.chave === 'e:d1')).toMatchObject({ incluida: true, carga: 4 });
  });

  it('diz que disciplinas gravadas saem do plano (as novas não contam)', () => {
    let l = linhasDoPlano({ plano, disciplinasEscola: escola });
    l = reporLinha(retirarLinha(l, 'e:d1'), 'e:d3');
    expect(retiradasDoPlano(plano, l)).toEqual(['Física']);
    expect(retiradasDoPlano(null, l)).toEqual([]);
  });

  it('sabe quando há alterações por gravar', () => {
    const l = linhasDoPlano({ plano, disciplinasEscola: escola });
    const antes = estadoDasLinhas(l);
    expect(estadoDasLinhas(reporLinha(retirarLinha(l, 'e:d1'), 'e:d1'))).toBe(antes);
    expect(estadoDasLinhas(retirarLinha(l, 'e:d2'))).not.toBe(antes);
    expect(estadoDasLinhas(l.map((x) => (x.chave === 'e:d2' ? { ...x, carga: 6 } : x)))).not.toBe(antes);
  });
});
