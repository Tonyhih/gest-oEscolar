import { describe, it, expect } from 'vitest';
import { FolhasHorario } from '../../src/dominio/horario/index.js';
import { horario } from '../../src/pdf/documentos/horario.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

const disciplinas = [{ id: 'mat', nome: 'Matemática' }, { id: 'lp', nome: 'Língua Portuguesa' }];
const turmas = [
  { id: 'm', designacao: '7.ª A – Manhã', turno: 'manha', sala: '3', directorTurma: 'Rui', disciplinas },
  { id: 't', designacao: '8.ª A – Tarde', turno: 'tarde', disciplinas },
  { id: 'n', designacao: '9.ª A – Noite', turno: 'noite', disciplinas },
  { id: 'v', designacao: 'Sem aulas', turno: 'manha', disciplinas }];
const professores = [{ id: 'a', nome: 'Ana' }, { id: 'b', nome: 'Beto' }, { id: 'c', nome: 'Carla' }];
const aula = (turma, dia, tempo, disciplina, professor) => ({ turma, dia, tempo, disciplina, professor });
const folhas = new FolhasHorario({ turmas, professores, aulas: [
  aula('m', 1, 1, 'mat', 'a'), aula('m', 1, 2, 'lp', 'b'), aula('t', 2, 1, 'mat', 'a'), aula('n', 3, 1, 'mat', 'a'), aula('n', 6, 2, 'mat', 'a')] });

describe('FolhasHorario', () => {
  it('por turma: uma folha por turma com aulas; o sábado só aparece quando há aulas', () => {
    const r = folhas.porTurma();
    expect(r.map((f) => [f.titulo, f.dias])).toEqual([['7.ª A – Manhã', 5], ['8.ª A – Tarde', 5], ['9.ª A – Noite', 6]]);
    expect(r[0].blocos[0].linhas[1][0]).toEqual({ linha1: 'Língua Portuguesa', linha2: 'Beto' });
    expect(r[2].blocos).toHaveLength(1);
    expect(r[2].blocos[0].linhas[1][5]).toEqual({ linha1: 'Matemática', linha2: 'Ana' });
    expect(folhas.porTurma('t')).toHaveLength(1);
    expect(folhas.porTurma('v')).toEqual([]);
  });

  it('por professor: um bloco por turno, com a aula de sábado da turma da noite no bloco da manhã', () => {
    expect(folhas.porProfessor().map((f) => f.titulo)).toEqual(['Ana', 'Beto']);
    const [ana] = folhas.porProfessor('a');
    expect(ana.blocos.map((b) => b.turno)).toEqual(['Manhã', 'Tarde', 'Noite']);
    expect(ana.blocos.map((b) => b.linhas[0].length)).toEqual([6, 5, 5]);
    expect(ana.blocos[0].linhas[1][5]).toEqual({ linha1: '9.ª A – Noite', linha2: 'Matemática' });
  });

  it('o PDF tem uma página por folha, mesmo com três turnos', async () => {
    const escola = { nome: 'Escola Teste', provincia: 'Luanda', director: 'Direcção Teste' };
    const base = { escola, anoLectivo: '2026/2027', hoje: '2026-12-28', titulo: 'Horário' };
    const paginas = (b) => b.toString('latin1').match(/\/Type \/Page\b/g).length;
    const pdf = await horario({ ...base, folhas: [...folhas.porTurma(), ...folhas.porProfessor()] });
    expect(paginas(pdf)).toBe(5);
    const texto = semEspacos(textoPdf(pdf));
    for (const t of ['HORÁRIO', 'LínguaPortuguesa', 'Sábado(manhã)', '6.ºtempo', 'DirecçãoTeste']) expect(texto).toContain(t);
  });
});
