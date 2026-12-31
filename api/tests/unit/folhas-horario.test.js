import { describe, it, expect } from 'vitest';
import { CoresDisciplinas, FolhasHorario } from '../../src/dominio/horario/index.js';
import { horario } from '../../src/pdf/documentos/horario.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

const disciplinas = { mat: { nome: 'Matemática', sigla: 'MAT' }, lp: { nome: 'Língua Portuguesa', sigla: 'LP' } };
const turmas = [
  { id: 'm', designacao: '7.ª A – Manhã', turno: 'manha', sala: '3', directorTurma: 'Rui' },
  { id: 't', designacao: '8.ª A – Tarde', turno: 'tarde' },
  { id: 'n', designacao: '9.ª A – Noite', turno: 'noite' },
  { id: 'v', designacao: 'Sem aulas', turno: 'manha' }];
const nomes = { a: 'Ana', b: 'Beto' };
const aula = (turma, dia, tempo, disciplina, professor) => ({ turma, dia, tempo, disciplina: disciplinas[disciplina], professor: { id: professor, nome: nomes[professor] } });
const folhas = new FolhasHorario({ turmas, aulas: [
  aula('m', 1, 1, 'mat', 'a'), aula('m', 1, 2, 'lp', 'b'), aula('t', 2, 1, 'mat', 'a'), aula('n', 3, 1, 'mat', 'a'), aula('n', 6, 2, 'mat', 'a')] });

describe('FolhasHorario', () => {
  it('por turma: uma folha por turma com aulas; o sábado só aparece quando há aulas', () => {
    const r = folhas.porTurma();
    expect(r.map((f) => [f.titulo, f.dias])).toEqual([['7.ª A – Manhã', 5], ['8.ª A – Tarde', 5], ['9.ª A – Noite', 6]]);
    expect(r[0].blocos[0].linhas[1][0]).toEqual({ linha1: 'Língua Portuguesa', linha2: 'Beto', curto: 'LP' });
    expect(r[2].blocos).toHaveLength(1);
    expect(r[2].blocos[0].linhas[1][5]).toEqual({ linha1: 'Matemática', linha2: 'Ana', curto: 'MAT', hora: '8h20–9h05' }); // sábado: a hora da manhã
    expect(r[2].blocos[0].horas[1]).toBe('19h15–19h55');
    expect(folhas.porTurma('t')).toHaveLength(1);
    expect(folhas.porTurma('v')).toEqual([]);
  });

  it('por professor: um bloco por turno, com a aula de sábado da turma da noite no bloco da manhã', () => {
    expect(folhas.porProfessor().map((f) => f.titulo)).toEqual(['Ana', 'Beto']);
    const [ana] = folhas.porProfessor('a');
    expect(ana.blocos.map((b) => b.turno)).toEqual(['Manhã', 'Tarde', 'Noite']);
    expect(ana.blocos.map((b) => b.linhas[0].length)).toEqual([6, 5, 5]);
    expect(ana.blocos[0].linhas[1][5]).toEqual({ linha1: '9.ª A – Noite', linha2: 'Matemática', curto: 'MAT' });
  });

  it('Educação Física no período oposto: na turma, um segundo bloco só com os tempos usados; no professor, no turno a que é (RF126)', async () => {
    const f = new FolhasHorario({ turmas, aulas: [aula('n', 1, 1, 'lp', 'b'), { ...aula('n', 2, 3, 'mat', 'a'), oposto: true }, { ...aula('m', 2, 2, 'mat', 'a'), oposto: true }] });
    const [noite] = f.porTurma('n');
    expect(noite.blocos.map((b) => [b.turno, b.linhas.length, b.tempos])).toEqual([['Noite', 6, undefined], ['Manhã', 1, [3]]]);
    expect([noite.blocos[1].horas, noite.blocos[1].linhas[0][1].linha1]).toEqual([['9h10–9h55'], 'Matemática']);
    expect(f.porProfessor('a')[0].blocos.map((b) => [b.turno, b.linhas.length])).toEqual([['Manhã', 6], ['Tarde', 6]]);
    const pdf = await horario({ escola: { nome: 'E', director: 'D' }, anoLectivo: '2026/2027', hoje: '2026-12-28', titulo: 'H', folhas: [noite] });
    expect(semEspacos(textoPdf(pdf))).toContain('3.ºtempo9h10');
  });

  it('fichas com o mesmo nome ficam na mesma folha', () => {
    const f = new FolhasHorario({ turmas, aulas: [aula('m', 1, 1, 'mat', 'a'), { ...aula('t', 2, 1, 'mat', 'a'), professor: { id: 'z', nome: 'ANA' } }] });
    expect(f.porProfessor().map((x) => [x.titulo, x.blocos.length])).toEqual([['Ana', 2]]);
    expect(f.porProfessor('z')).toHaveLength(1);
  });

  it('com as cores da escola, cada célula leva a da sua disciplina', () => {
    const cores = new CoresDisciplinas([{ nome: 'Matemática', plano: 'x' }, { nome: 'Língua Portuguesa', plano: 'x' }]);
    const com = new FolhasHorario({ turmas, cores, aulas: [aula('m', 1, 1, 'mat', 'a')] });
    expect(com.porTurma('m')[0].blocos[0].linhas[0][0].cor).toEqual({ fundo: '#2e7d32', texto: '#ffffff' });
    expect(com.porProfessor('a')[0].blocos[0].linhas[0][0].cor).toEqual({ fundo: '#2e7d32', texto: '#ffffff' });
  });

  it('o PDF tem uma página por folha, mesmo com três turnos', async () => {
    const escola = { nome: 'Escola Teste', provincia: 'Luanda', director: 'Direcção Teste' };
    const base = { escola, anoLectivo: '2026/2027', hoje: '2026-12-28', titulo: 'Horário' };
    const paginas = (b) => b.toString('latin1').match(/\/Type \/Page\b/g).length;
    const pdf = await horario({ ...base, folhas: [...folhas.porTurma(), ...folhas.porProfessor()] });
    expect(paginas(pdf)).toBe(5);
    const texto = semEspacos(textoPdf(pdf));
    for (const t of ['HORÁRIO', 'LínguaPortuguesa', 'Sábado(manhã)', '6.ºtempo', '7h30', '8h15', '19h15', '19h55', '8h20', '9h05', 'DirecçãoTeste']) expect(texto).toContain(t);
  });
});
