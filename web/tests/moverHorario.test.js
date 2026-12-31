import { describe, it, expect } from 'vitest';
import { choques, destino, experimentar, porAcertar, porNoOposto, tirarDoOposto } from '@/dominio/horario/mover.js';
import { avaliar, horariosDaGrelha, montarProblema } from '@/dominio/horario/problema.js';
import { RegrasHorario } from '../../api/src/dominio/horario/index.js';

// Mudar aulas à mão (RF124). Ana dá Matemática e Física nas duas turmas da manhã; Rui dá o resto na 7.ª A, Eva na 7.ª B
// e na 9.ª A, que é da noite (e por isso tem aulas ao sábado de manhã).
const d = (id, nome, professor, carga) => ({ id, nome, sigla: id, carga, professor, ...RegrasHorario.daDisciplina(nome) });
const dados = {
  professores: ['Ana', 'Rui', 'Eva'].map((n) => ({ id: n, nome: n })),
  turmas: [
    { id: 'a', designacao: '7.ª A', turno: 'manha', disciplinas: [d('mat', 'Matemática', 'Ana', 2), d('fis', 'Física', 'Ana', 1), d('his', 'História', 'Rui', 3)] },
    { id: 'b', designacao: '7.ª B', turno: 'manha', disciplinas: [d('mat', 'Matemática', 'Ana', 2), d('geo', 'Geografia', 'Eva', 3), d('ing', 'Inglês', 'Eva', 2)] },
    { id: 'n', designacao: '9.ª A', turno: 'noite', disciplinas: [d('geo', 'Geografia', 'Eva', 2)] },
  ],
};
const problema = (indisponivel = {}) => montarProblema(dados, { aulasAoSabado: false, indisponivel });
const grelha = (...turmas) => turmas.map((aulas) => { const g = Array(66).fill(-1); for (const [l, k] of Object.entries(aulas)) g[l] = k; return g; });
// 7.ª A: segunda M M H H, terça F H · 7.ª B: segunda G G, terça I I M M G · 9.ª A: segunda G, sábado G
const inicial = () => grelha({ 0: 0, 1: 0, 2: 2, 3: 2, 6: 1, 7: 2 }, { 0: 1, 1: 1, 6: 2, 7: 2, 8: 0, 9: 0, 10: 1 }, { 0: 0, 30: 0 });

describe('mudar uma aula à mão (RF124)', () => {
  it('troca os dois lugares da turma, e a grelha de antes fica como estava', () => {
    const g = inicial();
    const r = experimentar(problema(), g, { turma: 0, de: 3, para: 6 });
    expect(r.motivo).toBe('');
    expect([r.grelha[0][3], r.grelha[0][6]]).toEqual([1, 2]);
    expect(g).toEqual(inicial());
    expect(avaliar(problema(), r.grelha).choques).toBe(0);
  });

  it('recusa quando um dos dois professores já está noutra turma a essa hora, e diz qual', () => {
    // Matemática da 7.ª A para terça, 3.º: a Ana está na 7.ª B
    expect(experimentar(problema(), inicial(), { turma: 0, de: 0, para: 8 }).motivo).toBe('Ana já tem aula com 7.ª B (terça, 3.º tempo).');
    // Aqui choca a aula que vem em troca: a Geografia da 7.ª B podia ir, mas a Matemática (Ana) vinha para a hora da 7.ª A
    expect(experimentar(problema(), inicial(), { turma: 1, de: 0, para: 8 }).motivo).toBe('Ana já tem aula com 7.ª A (segunda, 1.º tempo).');
  });

  it('recusa o dia em que o professor não pode, o sábado de quem não o tem e a troca que não muda nada', () => {
    expect(experimentar(problema({ Rui: [3] }), inicial(), { turma: 0, de: 3, para: 12 }).motivo).toBe('Rui não pode vir na quarta.');
    expect(experimentar(problema(), inicial(), { turma: 0, de: 3, para: 30 }).motivo).toBe('7.ª A não tem aulas ao sábado.');
    expect(experimentar(problema(), inicial(), { turma: 0, de: 2, para: 3 }).motivo).toBe('Já há História nesse tempo: ficava tudo igual.');
  });

  it('ao sábado conta a hora da manhã, também para a turma da noite', () => {
    const comSabado = montarProblema(dados, { aulasAoSabado: true, indisponivel: {} });
    // A Eva está na 9.ª A ao sábado, 1.º tempo
    expect(experimentar(comSabado, inicial(), { turma: 1, de: 1, para: 30 }).motivo).toBe('Eva já tem aula com 9.ª A (sábado, 1.º tempo).');
  });

  it('na semana de um professor, se ele já tem aula no destino, as duas turmas trocam ao mesmo tempo', () => {
    // Ana: Matemática da 7.ª A em segunda 1.º, Matemática da 7.ª B em terça 3.º
    const g = grelha({ 0: 0, 1: 2, 8: 2 }, { 0: 1, 8: 0, 9: 1 }, {});
    const m = { turma: 0, de: 0, para: 8 };
    expect(experimentar(problema(), g, m).motivo).not.toBe('');
    const r = experimentar(problema(), g, { ...m, professor: 0 });
    expect(r.motivo).toBe('');
    expect(r.trocas).toEqual([{ turma: 0, a: 0, b: 8 }, { turma: 1, a: 8, b: 0 }]);
    expect([r.grelha[0][8], r.grelha[1][0], r.grelha[0][0], r.grelha[1][8]]).toEqual([0, 0, 2, 1]);
  });

  it('diz para onde pode ir e o que fica por acertar antes de gravar', () => {
    const p = problema(), g = inicial();
    expect(destino(p, g, { turma: 0, de: 3, para: 6 })).toEqual({ estado: 'pode', motivo: '' });
    expect(destino(p, g, { turma: 0, de: 0, para: 8 }).estado).toBe('nao');
    expect(destino(p, g, { turma: 0, de: 2, para: 12 })).toEqual({ estado: 'aviso', motivo: '7.ª A, segunda: o 3.º tempo ficou vazio no meio das aulas.' });
    expect(destino(p, g, { turma: 0, de: 1, para: 3 })).toEqual({ estado: 'aviso', motivo: '7.ª A, segunda: Matemática não pode ser a última aula do dia.' });
  });

  it('uma aula arrastada para um lugar vazio do período oposto não deixa furo: a última do dia ocupa-lhe o lugar (RF127)', () => {
    const r = experimentar(problema(), inicial(), { turma: 0, de: 0, para: 42 }); // Matemática para terça à tarde
    expect(r.motivo).toBe('');
    expect([r.grelha[0][42], ...r.grelha[0].slice(0, 6)]).toEqual([0, 2, 0, 2, -1, -1, -1]);
    expect(porAcertar(problema(), r.grelha, 0)).toEqual([]);
  });

  it('pôr e tirar uma aula do período oposto deixa o horário certo, sem chocar com quem lá dá aulas (RF127)', () => {
    const p = problema(), g = inicial();
    const r = porNoOposto(p, g, { turma: 0, disciplina: 2, lugar: 36 });
    expect(r.motivo).toBe('');
    expect(avaliar(p, r.grelha)).toMatchObject({ valido: true, choques: 0, porCumprir: 0 });
    expect(r.grelha[0].filter((k) => k === 2)).toHaveLength(3);
    const volta = tirarDoOposto(p, r.grelha, { turma: 0, lugar: 36 });
    expect(volta.grelha[0].slice(36).every((k) => k < 0)).toBe(true);
    expect(avaliar(p, volta.grelha).valido).toBe(true);
    // A 9.ª A, da noite, tem o período oposto de manhã, e a Eva está de manhã na 7.ª B (segunda, 1.º)
    expect(porNoOposto(p, g, { turma: 2, disciplina: 0, lugar: 36 }).motivo).toBe('Eva já tem aula com 7.ª B (segunda, 1.º tempo do período oposto).');
    expect(porNoOposto(p, g, { turma: 1, disciplina: 1, lugar: 36 }).motivo).toBe('');
  });

  it('no período oposto, não aceita um quarto tempo da mesma disciplina no mesmo dia: gerar de novo nunca o resolvia', () => {
    const mais = { ...dados, turmas: dados.turmas.map((t) => ({ ...t, disciplinas: t.disciplinas.map((x) => (x.id === 'his' ? { ...x, carga: 5 } : x)) })) };
    const p = montarProblema(mais, { aulasAoSabado: false, indisponivel: {} });
    let g = inicial();
    for (const lugar of [36, 37]) g = porNoOposto(p, g, { turma: 0, disciplina: 2, lugar }).grelha;
    expect(porNoOposto(p, g, { turma: 0, disciplina: 2, lugar: 38 }).motivo).toBe('História já tem 2 tempos na segunda. O máximo é de 2 por dia.');
    const r = porNoOposto(p, g, { turma: 0, disciplina: 2, lugar: 42 });
    expect(r.motivo).toBe('');
    // Nem a arrastar, de um dia para o outro
    expect(destino(p, r.grelha, { turma: 0, de: 42, para: 39 }).estado).toBe('nao');
  });

  it('a arrastar, não aceita um terceiro tempo da mesma disciplina no mesmo dia, com os dois períodos juntos', () => {
    const p = problema(), g = inicial(); // História da 7.ª A: segunda 3.º e 4.º, terça 2.º
    const cheio = 'História já tem 2 tempos na segunda. O máximo é de 2 por dia.';
    expect(destino(p, g, { turma: 0, de: 7, para: 4 })).toEqual({ estado: 'nao', motivo: cheio });
    expect(destino(p, g, { turma: 0, de: 7, para: 38 })).toEqual({ estado: 'nao', motivo: cheio });
    // Também quando é a aula que vem em troca
    expect(destino(p, g, { turma: 0, de: 0, para: 7 }).motivo).toBe(cheio);
    // Uma da segunda para a tarde do mesmo dia pode ser: continuam a ser duas
    expect(destino(p, g, { turma: 0, de: 3, para: 38 }).estado).toBe('pode');
  });

  it('diz que professor está em duas turmas num horário antigo', () => {
    const g = grelha({ 0: 0, 1: 2 }, { 0: 0, 1: 1 }, {});
    expect(choques(problema(), g)).toEqual(['Ana está em 7.ª A e em 7.ª B à mesma hora (segunda, 1.º tempo).']);
  });

  it('porAcertar vazio quer dizer que a API aceita', () => {
    const g = inicial(), p = problema();
    const aceita = (x) => RegrasHorario.exigirValido({ turmas: dados.turmas, horarios: horariosDaGrelha(p, x), indisponiveis: new Map(), aulasAoSabado: false });
    expect([0, 1, 2].flatMap((t) => porAcertar(p, g, t))).toEqual([]);
    expect(() => aceita(g)).not.toThrow();
    const furo = experimentar(p, g, { turma: 0, de: 2, para: 12 }).grelha;
    expect(porAcertar(p, furo, 0)).toHaveLength(1);
    expect(() => aceita(furo)).toThrow(/furo/);
    // Três tempos seguidos podem ser; quatro não
    const tres = experimentar(p, g, { turma: 0, de: 7, para: 4 }).grelha;
    expect(porAcertar(p, tres, 0)).toEqual([]);
    expect(() => aceita(tres)).not.toThrow();
    const quatro = tres.map((x) => [...x]);
    quatro[0][5] = 2;
    expect(porAcertar(p, quatro, 0)).toEqual(['7.ª A, segunda: História tem mais de 3 tempos no mesmo dia.']);
  });
});
