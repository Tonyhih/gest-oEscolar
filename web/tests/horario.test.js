import { describe, it, expect } from 'vitest';
import { resolver } from '@/dominio/horario/resolver.js';
import { criarGerador, passosPara } from '@/dominio/horario/gerador.js';
import { causasDasTrancadas } from '@/dominio/horario/trancadas.js';
import { destino, experimentar, porNoOposto } from '@/dominio/horario/mover.js';
import { PROPOSTAS, aulasMudadas, avaliar, diagnosticar, feitoComRegrasAntigas, grelhaDosHorarios, horariosDaGrelha, lugaresNoEspaco, montarProblema, semanaDoProfessor, temposPorDia } from '@/dominio/horario/problema.js';
import { regrasDasTurmas, resumoDasRegras } from '@/dominio/horario/regras.js';
import { disciplinasParaEspacos, frasesDosCheios, paraEditar, paraGravar, resumoDosEspacos } from '@/dominio/horario/espacos.js';
import { EspacosHorario, RegrasHorario } from '../../api/src/dominio/horario/index.js';

// Horário automático (RF119): o gerador, a verificação e o formato que a API aceita (as regras são as da própria API)
const DISC = [['Matemática', 5], ['Física', 3], ['Química', 3], ['Língua Portuguesa', 5], ['Inglês', 3], ['Biologia', 3],
  ['Geografia', 2], ['História', 2], ['Educação Moral', 2], ['Educação Física', 2]];
function escola(turnos, grupos = 4) {
  const professores = DISC.flatMap(([n], d) => Array.from({ length: Math.ceil(turnos.length / grupos) }, (_, g) => ({ id: `p${d}-${g}`, nome: `Prof. ${n} ${g}` })));
  const turmas = turnos.map((turno, t) => ({ id: `t${t}`, designacao: `Turma ${t}`, turno,
    disciplinas: DISC.map(([nome, carga], d) => ({ id: `d${d}`, nome, sigla: nome.slice(0, 3), carga, professor: `p${d}-${Math.floor(t / grupos)}`, ...RegrasHorario.daDisciplina(nome) })) }));
  return { turmas, professores };
}
const vazio = (n) => Array.from({ length: n }, () => Array(66).fill(0));
const correr = (p, extra = {}) => resolver({ nProfessores: p.professores.length, turmas: p.turmas, espacos: p.espacos.map((e) => e.capacidade), livre: p.livre, fixas: vazio(p.turmas.length),
  base: null, ajustar: false, pesos: PROPOSTAS[0].pesos, passos: passosPara(p.turmas.length), semente: 7, ...extra });
/** Passa pelas regras da API, com o mesmo formato do PUT. */
const aceitePelaApi = (dados, p, g, { aulasAoSabado = false, indisponivel = {} } = {}) => RegrasHorario.exigirValido({
  turmas: dados.turmas, espacos: dados.espacos, horarios: horariosDaGrelha(p, g), aulasAoSabado,
  indisponiveis: new Map(Object.entries(indisponivel).map(([k, v]) => [k, new Set(v)])) });

describe('gerador do horário', { timeout: 60000 }, () => {
  const dados = escola(['manha', 'manha', 'manha', 'manha', 'tarde', 'tarde', 'noite', 'noite']);

  it('oito turmas em três turnos: cumpre tudo o que a API exige, com poucos furos', () => {
    const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
    const g = correr(p);
    const r = avaliar(p, g);
    expect(r).toMatchObject({ valido: true, choques: 0, nuncaNoFim: 0, maisDeDois: 0, porCumprir: 0 });
    expect(r.furos).toBeLessThan(15);
    expect(aceitePelaApi(dados, p, g)).toHaveLength(240);
    // 30 tempos cabem de segunda a sexta: ninguém vem ao sábado, nem as turmas da noite
    expect(g.every((x) => x.slice(30).every((d) => d < 0))).toBe(true);
  });

  it('dois tempos seguidos sempre que a carga deixa, e os professores em poucos dias e sem dias vazios', () => {
    const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
    let diasVazios = 0;
    for (const semente of [1, 2, 3]) {
      const r = avaliar(p, correr(p, { semente }));
      diasVazios += r.diasVazios;
      expect(r.valido).toBe(true);
      expect(r.isolados).toBe(0);              // antes: 188 em 240 tempos
      expect(r.dias / r.comAulas).toBeLessThan(3.2); // antes: 4,1
    }
    expect(diasVazios / 3).toBeLessThan(6);    // em média; antes: 13
  });

  it('as três propostas juntam os tempos', () => {
    const p = montarProblema(escola(['manha', 'manha', 'tarde']), { aulasAoSabado: false, indisponivel: {} });
    for (const { nome, pesos } of PROPOSTAS) expect([nome, avaliar(p, correr(p, { pesos })).isolados]).toEqual([nome, 0]);
  });

  it('com sábado para todos, e um professor que não pode à segunda', () => {
    const o = { aulasAoSabado: true, indisponivel: { 'p0-0': [1] } };
    const p = montarProblema(dados, o);
    const g = correr(p);
    expect(avaliar(p, g).valido).toBe(true);
    expect(() => aceitePelaApi(dados, p, g, o)).not.toThrow();
  });

  it('dois professores para duas turmas do mesmo turno: encontra os dias de tamanhos diferentes', () => {
    const d = (id, nome, professor) => ({ id, nome, sigla: id, carga: 4, professor, ...RegrasHorario.daDisciplina(nome) });
    const disciplinas = [d('f', 'Física', 'a'), d('m', 'Matemática', 'a'), d('g', 'Geografia', 'b'), d('h', 'História', 'b'), d('l', 'Língua Portuguesa', 'b')];
    const pequena = { professores: [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }],
      turmas: ['7.ª A', '9.ª A'].map((n) => ({ id: n, designacao: n, turno: 'tarde', disciplinas })) };
    const p = montarProblema(pequena, { aulasAoSabado: false, indisponivel: {} });
    expect(diagnosticar(p)).toEqual([]);
    const g = correr(p);
    expect(avaliar(p, g).valido).toBe(true);
    expect(() => aceitePelaApi(pequena, p, g)).not.toThrow();
  });

  it('ao ajustar por causa de um professor, muda poucas aulas e não mexe nas fixas', () => {
    const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
    const base = correr(p);
    const fixas = vazio(8);
    fixas[5][0] = 1;
    const novo = montarProblema(dados, { aulasAoSabado: false, indisponivel: { 'p6-0': [3] } });
    const g = correr(novo, { base, fixas, ajustar: true });
    expect(avaliar(novo, g).valido).toBe(true);
    expect(g[5][0]).toBe(base[5][0]);
    expect(aulasMudadas(base, g)).toBeLessThan(60);
    // Gerar de novo também respeita as fixas
    expect(correr(p, { base, fixas, semente: 99 })[5][0]).toBe(base[5][0]);
  });
});

describe('regras das disciplinas de cada escola (RF131)', { timeout: 60000 }, () => {
  const comRegras = (regras) => {
    const d = escola(['manha', 'manha', 'tarde']);
    for (const t of d.turmas) t.disciplinas = t.disciplinas.map((x) => ({ ...x, ...RegrasHorario.daDisciplina(x.nome, 'primario', regras[x.nome]) }));
    return d;
  };
  /** As disciplinas que acabam algum dia, em todas as turmas. */
  const noFim = (p, g) => new Set(g.flatMap((x, i) => [0, 1, 2, 3, 4].map((dia) => p.turmas[i].disciplinas[x.slice(dia * 6, dia * 6 + 6).filter((k) => k >= 0).at(-1)]?.nome)));

  it('uma escola que não mudou nada tem as regras de sempre', () => {
    const [a, b] = [comRegras({}), escola(['manha', 'manha', 'tarde'])].map((d) => montarProblema(d, { aulasAoSabado: false, indisponivel: {} }));
    expect(correr(a)).toEqual(correr(b));
  });

  it('o gerador nunca acaba o dia com o que a escola não quer, e a API aceita', () => {
    const dados = comRegras({ História: 'nunca', Inglês: 'nunca', Matemática: 'livre', Física: 'livre', Química: 'livre' });
    const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
    const vistas = new Set();
    for (const semente of [1, 2, 3]) {
      const g = correr(p, { semente });
      expect(avaliar(p, g)).toMatchObject({ valido: true, nuncaNoFim: 0, isolados: 0 });
      expect(() => aceitePelaApi(dados, p, g)).not.toThrow();
      for (const nome of noFim(p, g)) vistas.add(nome);
    }
    expect([vistas.has('História'), vistas.has('Inglês')]).toEqual([false, false]);
    expect(['Matemática', 'Física', 'Química'].some((n) => vistas.has(n))).toBe(true);
  });

  it('as mesmas regras valem ao arrastar uma aula', () => {
    const p = montarProblema(comRegras({ História: 'nunca', Matemática: 'livre' }), { aulasAoSabado: false, indisponivel: {} });
    const [mat, lp, his] = ['Matemática', 'Língua Portuguesa', 'História'].map((n) => p.turmas[0].disciplinas.findIndex((d) => d.nome === n));
    const g = p.turmas.map(() => Array(66).fill(-1));
    g[0][0] = his; g[0][1] = mat; g[0][2] = lp;
    expect(destino(p, g, { turma: 0, de: 1, para: 2 })).toEqual({ estado: 'pode', motivo: '' });
    expect(destino(p, g, { turma: 0, de: 0, para: 2 })).toEqual({ estado: 'aviso', motivo: 'Turma 0, segunda: História não pode ser a última aula do dia.' });
  });

  it('a lista da página: uma linha por nome, sem a que só se dá no período oposto', () => {
    const d = (id, nome, ciclo, escolhido) => ({ id, nome, ...RegrasHorario.daDisciplina(nome, ciclo, escolhido) });
    const lista = regrasDasTurmas([
      { disciplinas: [d('m', 'Matemática', 'i_ciclo', 'livre'), d('ef', 'Educação Física', 'i_ciclo'), d('a', 'Ética', 'i_ciclo')] },
      { disciplinas: [d('m', 'Matemática', 'ii_ciclo', 'livre'), d('m2', 'matemática ', 'ii_ciclo', 'livre'), d('f', 'Física', 'ii_ciclo')] }]);
    expect(lista.map((r) => [r.nome, r.ids, r.fimDoDia, r.fimDeOrigem])).toEqual([
      ['Ética', ['a'], 'livre', 'livre'], ['Física', ['f'], 'evitar', 'evitar'], ['Matemática', ['m', 'm2'], 'livre', 'nunca']]);
    expect(resumoDasRegras(lista)).toBe('Evitar no fim: Física.');
    expect(resumoDasRegras([])).toBe('Qualquer disciplina pode ficar no fim do dia.');
    expect(regrasDasTurmas([{ disciplinas: [{ id: 'x', nome: 'História', fimDoDia: 'livre' }] }])).toEqual([]); // uma API de antes
  });
});

describe('espaços da escola (RF132)', { timeout: 60000 }, () => {
  const o = { aulasAoSabado: false, indisponivel: {} };
  const espaco = (nome, capacidade, disciplinas) => ({ id: nome, nome, capacidade, disciplinas: Object.entries(disciplinas).map(([id, tempos]) => ({ id, nome: id, tempos })) });
  /** Cada turma com os seus professores: sem os espaços, nada as impedia de irem todas ao campo à mesma hora. EF: d9. */
  const comEspacos = (turnos, espacos) => {
    const d = escola(turnos, 1);
    for (const t of d.turmas) t.disciplinas = t.disciplinas.map((x) => ({ ...x, ...RegrasHorario.daDisciplina(x.nome, 'i_ciclo') }));
    return { ...d, espacos };
  };
  const turnos = ['manha', 'manha', 'manha', 'manha', 'tarde', 'tarde', 'noite', 'noite'];

  it('a escolha de que tempos são no espaço: primeiro os pares, pela ordem da semana, e igual à da API', () => {
    expect(lugaresNoEspaco([0, 7, 8], 2)).toEqual([7, 8]);          // o par, e não o tempo sozinho de segunda
    expect(lugaresNoEspaco([12, 13, 0, 1], 2)).toEqual([0, 1]);
    expect(lugaresNoEspaco([0, 1, 12], 1)).toEqual([12]);           // um só: o sozinho, sem partir o par
    expect(lugaresNoEspaco([0, 1, 12, 13, 24], 3)).toEqual([0, 1, 24]);
    expect(lugaresNoEspaco([5, 6], 1)).toEqual([5]);                // o fim de segunda e o princípio de terça não são um par
    expect(lugaresNoEspaco([42, 43, 12], 2)).toEqual([42, 43]);     // terça no período oposto vem antes de quarta
    let s = 1;
    const acaso = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    for (let i = 0; i < 300; i += 1) {
      const lugares = [...new Set(Array.from({ length: 1 + acaso(6) }, () => acaso(66)))];
      const n = 1 + acaso(6);
      expect(lugaresNoEspaco(lugares, n)).toEqual(EspacosHorario.lugaresNoEspaco(lugares, n));
    }
  });

  it('uma escola sem espaços tem o mesmo horário de sempre, também com uma API que ainda não os diz', () => {
    const d = comEspacos(['manha', 'tarde'], []);
    expect(correr(montarProblema(d, o))).toEqual(correr(montarProblema({ ...d, espacos: undefined }, o)));
  });

  it('o gerador nunca passa do número de turmas, com os turnos todos juntos, e a API aceita', () => {
    const d = comEspacos(turnos, [espaco('Campo', 1, { d9: null }), espaco('Laboratório', 2, { d1: 2, d2: 2, d5: null })]);
    const p = montarProblema(d, o);
    expect(p.turmas[0].disciplinas.map((x) => [x.espaco, x.noEspaco])).toEqual([[-1, 0], [1, 2], [1, 2], [-1, 0], [-1, 0], [1, 3], [-1, 0], [-1, 0], [-1, 0], [0, 2]]);
    expect(diagnosticar(p)).toEqual([]);
    for (const semente of [1, 2, 3]) {
      const g = correr(p, { semente });
      expect(avaliar(p, g)).toMatchObject({ valido: true, espacosCheios: 0, isolados: 0 });
      expect(() => aceitePelaApi(d, p, g)).not.toThrow();
    }
  });

  it('sem contar com os espaços, o mesmo horário punha turmas a mais: a página diz onde e a API recusa', () => {
    const d = comEspacos(turnos, [espaco('Campo', 1, { d9: null })]);
    const p = montarProblema(d, o);
    const g = correr(montarProblema({ ...d, espacos: [] }, o));
    // As turmas 0 e 1, da manhã, na terça à tarde, 1.º e 2.º tempos
    for (const i of [0, 1]) { const ef = p.turmas[i].disciplinas.findIndex((x) => x.oposto); for (let l = 36; l < 66; l += 1) g[i][l] = l === 42 || l === 43 ? ef : -1; }
    expect(avaliar(p, g).valido).toBe(false);
    expect(frasesDosCheios(p, g)).toContain('Campo (terça, 1.º tempo da tarde): Turma 0 e Turma 1. Só cabe 1 turma.');
    expect(() => aceitePelaApi(d, p, g)).toThrow(/Campo: .* ficam lá ao mesmo tempo .* só cabe 1 turma/);
  });

  it('quando não chegam para todas as aulas, diz qual é o espaço e quanto falta, sem tentar', () => {
    const d = comEspacos(Array(16).fill('manha'), [espaco('Campo', 1, { d9: null }), espaco('Laboratório', 1, { d1: 2 })]);
    expect(diagnosticar(montarProblema(d, o))).toEqual(['Campo leva 1 turma de cada vez: no período da tarde cabem lá 30 tempos por semana e são precisos 32. Nos «Espaços da escola», ponha mais turmas ao mesmo tempo ou menos tempos por semana.',
      'Laboratório leva 1 turma de cada vez: no período da manhã cabem lá 30 tempos por semana e são precisos 32. Nos «Espaços da escola», ponha mais turmas ao mesmo tempo ou menos tempos por semana.']);
    d.espacos[0].capacidade = 2;
    d.espacos[1].disciplinas[0].tempos = 1;
    expect(diagnosticar(montarProblema(d, o))).toEqual([]);
  });

  it('a arrastar, um lugar com o espaço cheio não aceita a aula e diz quem lá está; com mais lugar, aceita', () => {
    const d = comEspacos(['manha', 'manha'], [espaco('Campo', 1, { d9: null }), espaco('Laboratório', 1, { d1: 2 })]);
    const com = (capacidade) => montarProblema({ ...d, espacos: d.espacos.map((e) => ({ ...e, capacidade })) }, o);
    const p = com(1);
    const g = p.turmas.map(() => Array(66).fill(-1));
    g[0][36] = 9; g[0][37] = 9; g[1][42] = 9; g[1][43] = 9;
    expect(destino(p, g, { turma: 1, de: 42, para: 36 })).toEqual({ estado: 'nao', motivo: 'Campo já está cheio (segunda, 1.º tempo da tarde): Turma 0.' });
    expect(destino(com(2), g, { turma: 1, de: 42, para: 36 }).estado).toBe('pode');
    expect(destino(p, g, { turma: 1, de: 42, para: 38 }).estado).toBe('pode');
    // Física: dois dos três tempos no laboratório. Ao juntar dois tempos, o par novo passa a ser a aula de laboratório
    g[0][0] = 1; g[0][1] = 1; g[0][2] = 3; g[1][0] = 1; g[1][1] = 3; g[1][6] = 1; g[1][7] = 3; g[1][12] = 1; g[1][13] = 1;
    expect(avaliar(p, g).espacosCheios).toBe(0);
    expect(destino(p, g, { turma: 1, de: 6, para: 1 })).toEqual({ estado: 'nao', motivo: 'Laboratório já está cheio (segunda, 1.º tempo da manhã): Turma 0.' });
    // Um horário que já tinha turmas a mais não impede as outras mudanças
    const torto = g.map((x) => x.slice());
    torto[1][42] = -1; torto[1][36] = 9;
    expect(avaliar(p, torto).espacosCheios).toBe(1);
    expect(destino(p, torto, { turma: 0, de: 0, para: 2 }).motivo).not.toMatch(/Campo/);
  });

  it('pôr uma aula à mão no período oposto também conta, e duas turmas trancadas a mais num espaço dizem-se', () => {
    const d = comEspacos(['manha', 'manha', 'manha'], [espaco('Sala de Informática', 1, { d3: null })]);
    const p = montarProblema(d, o);
    const g = correr(p);
    const ocupado = g[0].findIndex((k) => k < 0 ? false : p.turmas[0].disciplinas[k].id === 'd3');
    const livreNoOposto = porNoOposto(p, g, { turma: 0, disciplina: 3, lugar: 36 });
    expect(livreNoOposto.motivo).toBe('');
    expect(porNoOposto(p, livreNoOposto.grelha, { turma: 1, disciplina: 3, lugar: 36 }).motivo).toBe('Sala de Informática já está cheio (segunda, 1.º tempo da tarde): Turma 0.');
    const iguais = g.with(1, g[0]);
    expect(causasDasTrancadas(p, iguais, [true, true, false])[0]).toMatch(/^Sala de Informática \(.*\): Turma 0 e Turma 1\. Só cabe 1 turma\. Estão todas trancadas: destranque uma\.$/);
    expect(causasDasTrancadas(p, g, [true, true, false])).toEqual([]);
    expect(ocupado).toBeGreaterThanOrEqual(0);
  });

  it('24 turmas com o campo e os laboratórios quase cheios: cumpre tudo, sem tempos sozinhos', () => {
    const d = comEspacos(Array.from({ length: 24 }, (_, t) => ['manha', 'tarde'][t % 2]), [espaco('Campo', 1, { d9: null }), espaco('Laboratórios', 2, { d1: 2, d2: 2 })]);
    const p = montarProblema(d, o);
    expect(diagnosticar(p)).toEqual([]);
    const g = correr(p);
    expect(avaliar(p, g)).toMatchObject({ valido: true, espacosCheios: 0, isolados: 0 });
    expect(() => aceitePelaApi(d, p, g)).not.toThrow();
  });

  it('as listas da página: as disciplinas do mesmo nome vão juntas, e vazio quer dizer todos os tempos', () => {
    const turmas = [{ disciplinas: [{ id: 'f', nome: 'Física', carga: 3 }, { id: 'e', nome: 'Educação Física', carga: 2 }] }, { disciplinas: [{ id: 'f2', nome: 'física ', carga: 4 }] }];
    const espacos = [{ id: 'x', nome: 'Laboratório', capacidade: 1, disciplinas: [{ id: 'f', nome: 'Física', tempos: 2 }, { id: 'f2', nome: 'física ', tempos: 2 }] },
      { id: 'y', nome: 'Campo', capacidade: 2, disciplinas: [{ id: 'd', nome: 'Dança', tempos: null }] }];
    const lista = disciplinasParaEspacos(turmas, espacos);
    expect(lista.map((d) => [d.nome, d.ids, d.carga])).toEqual([['Dança', ['d'], 0], ['Educação Física', ['e'], 2], ['Física', ['f', 'f2'], 4]]);
    const editar = paraEditar(espacos);
    expect(editar[0].disciplinas).toEqual([{ chave: 'fisica', tempos: 2 }]);
    expect(paraGravar(editar, lista)).toEqual({ espacos: [{ nome: 'Laboratório', capacidade: 1, disciplinas: [{ id: 'f', tempos: 2 }, { id: 'f2', tempos: 2 }] },
      { nome: 'Campo', capacidade: 2, disciplinas: [{ id: 'd', tempos: null }] }] });
    expect(resumoDosEspacos(espacos)).toBe('Laboratório (1 turma) e Campo (2 turmas).');
    expect(resumoDosEspacos([])).toMatch(/^Nenhum registado/);
  });
});

describe('borlas no fim de sexta-feira', { timeout: 60000 }, () => {
  it('os tempos que sobram ficam na sexta e depois na quinta; o sábado só se usa quando não cabem', () => {
    expect(temposPorDia(30, false)).toEqual([6, 6, 6, 6, 6, 0]);
    expect(temposPorDia(28, false)).toEqual([6, 6, 6, 6, 4, 0]);
    expect(temposPorDia(24, false)).toEqual([6, 6, 6, 4, 2, 0]);
    expect(temposPorDia(28, true)).toEqual([6, 6, 6, 6, 4, 0]);
    expect(temposPorDia(30, true)).toEqual([6, 6, 6, 6, 6, 0]);
    expect(temposPorDia(31, true)).toEqual([6, 6, 6, 6, 5, 2]); // nenhum dia com um tempo só
    expect(temposPorDia(34, true)).toEqual([6, 6, 6, 6, 6, 4]);
    expect(temposPorDia(21, false)).toEqual([6, 6, 6, 3, 0, 0]);
    expect(temposPorDia(7, false)).toEqual([5, 2, 0, 0, 0, 0]); // poucas aulas: a turma vem em menos dias
    expect(temposPorDia(0, true)).toEqual([0, 0, 0, 0, 0, 0]);
    for (const sabado of [false, true]) for (let n = 0; n <= (sabado ? 36 : 30); n += 1) expect(temposPorDia(n, sabado).reduce((a, b) => a + b, 0)).toBe(n);
  });

  it('com 28 tempos, todas as propostas deixam segunda a quinta cheias', () => {
    const d = escola(['manha', 'manha']);
    for (const t of d.turmas) t.disciplinas = t.disciplinas.filter((x) => x.nome !== 'Educação Física');
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: {} });
    for (const { nome, pesos } of PROPOSTAS) expect([nome, avaliar(p, correr(p, { pesos })).vaziosCedo]).toEqual([nome, 0]);
  });
});

// Duas turmas com a carga de uma escola verdadeira (sem nomes): dez das 22 disciplinas têm carga ímpar, e o sábado está ligado
describe('com a carga de uma escola verdadeira', { timeout: 60000 }, () => {
  const d = (nome, carga, professor) => ({ id: nome, nome, sigla: nome.slice(0, 3), carga, professor, ...RegrasHorario.daDisciplina(nome, 'i_ciclo') });
  const real = {
    professores: Array.from({ length: 13 }, (_, i) => ({ id: `p${i + 1}`, nome: [2, 11].includes(i + 1) ? 'A mesma pessoa' : `Prof. ${i + 1}` })),
    turmas: [
      { id: 't7', designacao: '7.ª A', turno: 'manha', disciplinas: [d('Biologia', 2, 'p11'), d('Educação Física', 2, 'p12'), d('Educação Laboral', 2, 'p12'),
        d('Educação Moral e Cívica', 1, 'p6'), d('Educação Visual', 2, 'p13'), d('Física', 3, 'p2'), d('Geografia', 2, 'p5'), d('História', 3, 'p10'),
        d('Língua Estrangeira', 3, 'p1'), d('Língua Portuguesa', 4, 'p8'), d('Matemática', 4, 'p7'), d('Química', 2, 'p4')] },
      { id: 't10', designacao: '10.ª A', turno: 'manha', disciplinas: [d('Administração', 3, 'p1'), d('Contabilidade', 4, 'p6'), d('Documentação', 3, 'p9'),
        d('Educação Física', 2, 'p2'), d('Atitudes Integradoras', 2, 'p9'), d('Informática', 4, 'p3'), d('Língua Estrangeira', 3, 'p10'),
        d('Língua Portuguesa', 3, 'p9'), d('Matemática', 5, 'p2'), d('Sociologia', 3, 'p9')] },
    ],
  };
  const vaziosPorDia = (g) => Array.from({ length: 6 }, (_, dia) => g.slice(dia * 6, dia * 6 + 6).filter((k) => k < 0).length);

  it('só ficam sozinhos os tempos de carga ímpar, e os vazios só na sexta, mesmo com o sábado ligado', () => {
    const p = montarProblema(real, { aulasAoSabado: true, indisponivel: {} });
    for (const { nome, pesos } of PROPOSTAS) for (const semente of [1, 2, 3]) {
      const g = correr(p, { pesos, semente });
      expect([nome, avaliar(p, g).valido, avaliar(p, g).isolados]).toEqual([nome, true, 0]);
      // Os tempos de cada disciplina por dia: nunca mais de dois, e um sozinho só com carga ímpar
      p.turmas.forEach((t, i) => t.disciplinas.forEach((x, k) => {
        const porDia = Array.from({ length: 6 }, (_, dia) => [...g[i].slice(dia * 6, dia * 6 + 6), ...(dia < 5 ? g[i].slice(36 + dia * 6, 42 + dia * 6) : [])]
          .filter((y) => y === k).length).filter(Boolean).sort((a, b) => b - a);
        expect([x.nome, porDia]).toEqual([x.nome, { 1: [1], 2: [2], 3: [2, 1], 4: [2, 2], 5: [2, 2, 1] }[x.carga]]);
      }));
      expect(g.map(vaziosPorDia)).toEqual([[0, 0, 0, 0, 2, 6], [0, 0, 0, 0, 0, 6]]);
      expect(feitoComRegrasAntigas(p, g)).toBe(false);
    }
  });

  it('reconhece um horário feito com as regras antigas, com os tempos separados', () => {
    const p = montarProblema(real, { aulasAoSabado: true, indisponivel: {} });
    const antigo = [{ turma: 't7', disciplinas: [['Língua Portuguesa', [1, 12, 24, 33]], ['Matemática', [0, 6, 13, 20]], ['Biologia', [7, 34]], ['História', [10, 15, 22]]]
      .map(([disciplina, lugares]) => ({ disciplina, lugares })) }];
    expect(feitoComRegrasAntigas(p, grelhaDosHorarios(p, antigo))).toBe(true);
    expect(feitoComRegrasAntigas(p, grelhaDosHorarios(p, []))).toBe(false);
    // E um com três tempos da mesma disciplina no mesmo dia, mesmo que o terceiro seja no período oposto
    const historia = (lugares) => grelhaDosHorarios(p, [{ turma: 't7', disciplinas: [{ disciplina: 'História', lugares }] }]);
    expect([[0, 1, 2], [0, 1, 36], [0, 1, 6]].map((l) => feitoComRegrasAntigas(p, historia(l)))).toEqual([true, true, false]);
  });
});

describe('Educação Física no período oposto (RF126)', { timeout: 60000 }, () => {
  const comEF = (turnos) => {
    const d = escola(turnos);
    for (const t of d.turmas) t.disciplinas = t.disciplinas.map((x) => ({ ...x, ...RegrasHorario.daDisciplina(x.nome, 'i_ciclo') }));
    return d;
  };

  it('manhã vai para a tarde, tarde e noite vão para a manhã; dois tempos seguidos, sem choques entre turnos', () => {
    const d = comEF(['manha', 'tarde', 'noite']);
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: {} });
    const g = correr(p);
    expect(avaliar(p, g)).toMatchObject({ valido: true, choques: 0, foraDoPeriodo: 0, isolados: 0 });
    const ef = p.turmas[0].disciplinas.findIndex((x) => x.oposto);
    expect(g.map((x) => x.flatMap((k, l) => (k === ef ? [l >= 36] : [])))).toEqual([[true, true], [true, true], [true, true]]);
    expect(g.map((x) => x.slice(36).filter((k) => k >= 0).length)).toEqual([2, 2, 2]); // mais nenhuma lá vai sozinha
    expect(() => aceitePelaApi(d, p, g)).not.toThrow();
    // O mesmo professor dá as três: na semana dele, uma aula à tarde e duas de manhã
    expect(semanaDoProfessor(p, g, p.turmas[0].disciplinas[ef].professor).map((b) => [b.turno, b.lugares.filter(Boolean).length])).toEqual([[0, 4], [1, 2]]);
  });

  it('uma aula posta à mão no período oposto não sai de lá ao gerar de novo, e o resto da semana encolhe na sexta', async () => {
    const d = comEF(['manha']);
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: {} });
    const base = correr(p);
    const lp = p.turmas[0].disciplinas.findIndex((x) => x.nome === 'Língua Portuguesa');
    const de = base[0].indexOf(lp);
    base[0][de] = -1;
    base[0][64] = lp;
    const fixas = vazio(1);
    fixas[0][64] = 1;
    const gerador = criarGerador({ criar: () => ({ terminate() {}, postMessage(x) { setTimeout(() => this.onmessage({ data: resolver(x) })); } }) });
    const g = await gerador.gerar(p, { pesos: PROPOSTAS[0].pesos, fixas, base });
    expect(g[0][64]).toBe(lp);
    expect(avaliar(p, g)).toMatchObject({ valido: true, porCumprir: 0 });
    expect(g[0].slice(0, 36).filter((k) => k >= 0)).toHaveLength(27);
    // O professor deixa de poder nesse dia: diz qual é a aula
    expect(diagnosticar(montarProblema(d, { aulasAoSabado: false, indisponivel: { 'p3-0': [5] } }), g)[0]).toMatch(/Língua Portuguesa no período oposto, na sexta/);
  });
});

describe('duas fichas com o mesmo nome', { timeout: 60000 }, () => {
  it('nunca dão aulas à mesma hora, mesmo em turmas diferentes', () => {
    const d = escola(['manha', 'manha'], 1); // cada turma com os seus professores
    d.professores.find((p) => p.id === 'p0-1').nome = 'Ana Tavares';
    d.professores.find((p) => p.id === 'p3-0').nome = ' ana  TAVARES';
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: { 'p0-1': [1] } });
    expect(p.homonimos).toEqual([{ nome: 'Ana Tavares', fichas: 2 }]);
    const g = correr(p);
    expect(avaliar(p, g).valido).toBe(true);
    expect(() => RegrasHorario.exigirValido({ turmas: d.turmas, professores: d.professores, horarios: horariosDaGrelha(p, g), aulasAoSabado: false,
      indisponiveis: new Map([['p3-0', new Set([1])]]) })).not.toThrow();
  });
});

// Uma escola grande (RF129): cada professor enche a sua carga com turmas do mesmo turno, como numa escola verdadeira
describe('escolas grandes', { timeout: 120000 }, () => {
  const grande = (n) => escola(Array.from({ length: n }, (_, t) => ['manha', 'tarde', 'noite'][Math.floor(t / 4) % 3]));
  const problemaDe = (d) => montarProblema(d, { aulasAoSabado: false, indisponivel: {} });

  it('o cálculo cresce com o número de turmas, sem parar nas 42', () => {
    expect([2, 24, 50, 100].map(passosPara)).toEqual([1e6, 7.68e6, 16e6, 32e6]);
    expect(passosPara(300)).toBe(64e6);
  });

  it('48 turmas: cumpre as regras, sem tempos sozinhos que se pudessem juntar e sem vazios de segunda a quarta', () => {
    const d = grande(48);
    for (const t of d.turmas) t.disciplinas = t.disciplinas.filter((x) => x.nome !== 'Educação Física'); // 28 tempos: sobram dois
    const p = problemaDe(d);
    const g = correr(p);
    expect(avaliar(p, g)).toMatchObject({ valido: true, choques: 0, isolados: 0 });
    expect(g.reduce((n, x) => n + x.slice(0, 18).filter((k) => k < 0).length, 0)).toBe(0);
    expect(aceitePelaApi(d, p, g)).toHaveLength(48 * 28);
  });

  it('diz o avanço, e pode acabar-se depressa a partir do que já está feito', () => {
    const p = problemaDe(grande(24));
    const avancos = [];
    resolver({ nProfessores: p.professores.length, turmas: p.turmas, livre: p.livre, fixas: vazio(24), base: null, ajustar: false, pesos: PROPOSTAS[0].pesos, passos: 1e6, semente: 7 }, (x) => avancos.push(x));
    expect(avancos.length).toBe(99);
    expect(avancos.every((x, i) => !i || (x.feito > avancos[i - 1].feito && x.calor <= avancos[i - 1].calor))).toBe(true);
    const { grelha: partida, calor } = avancos[30];
    expect(avaliar(p, partida).porCumprir).toBe(0);
    expect(avaliar(p, correr(p, { partida, calor, passos: 24 * 40000 }))).toMatchObject({ valido: true, choques: 0 });
  });

  it('«Parar» troca o trabalhador por um que acaba a partir do último avanço, e não procura mais', async () => {
    const d = escola(['manha']);
    const p = problemaDe(d);
    const pedidos = [];
    let acabados = 0;
    const gerador = criarGerador({ criar: () => ({ terminate() { acabados += 1; },
      postMessage(x) {
        pedidos.push(x);
        if (x.acabar) setTimeout(() => this.onmessage({ data: resolver(x) }));
        else this.onmessage({ data: { feito: 0.4, calor: 20, grelha: correr(p, { passos: 1000 }) } });
      } }) });
    const avancos = [];
    const espera = gerador.gerar(p, { pesos: PROPOSTAS[0].pesos, fixas: vazio(1) }, (x) => avancos.push(x));
    gerador.acabar();
    expect(avaliar(p, await espera).valido).toBe(true);
    expect(avancos).toEqual([{ feito: 0.4, tentativa: 1 }]);
    expect(pedidos.map((x) => [Boolean(x.acabar), x.calor, Boolean(x.partida)])).toEqual([[false, undefined, false], [true, 20, true]]);
    expect(acabados).toBe(2);
  });
});

describe('turmas trancadas (RF130)', { timeout: 60000 }, () => {
  const dados = escola(['manha', 'manha', 'manha', 'manha', 'tarde', 'tarde']);
  const o = { aulasAoSabado: false, indisponivel: {} };
  const p = montarProblema(dados, o);
  const base = correr(p);
  const trancar = (...quais) => p.turmas.map((_, i) => quais.includes(i));
  const fixasDe = (trancadas) => trancadas.map((t) => Array(66).fill(t ? 1 : 0));

  it('gerar de novo não mexe numa aula das trancadas, muda as outras, e não há choques entre elas', () => {
    const g = correr(p, { base, fixas: fixasDe(trancar(0, 2, 4)), semente: 99 });
    expect([0, 2, 4].map((i) => g[i])).toEqual([0, 2, 4].map((i) => base[i]));
    // As outras voltam a fazer-se (uma delas pode dar no mesmo, se já era a melhor maneira)
    expect(aulasMudadas([1, 3, 5].map((i) => base[i]), [1, 3, 5].map((i) => g[i]))).toBeGreaterThan(10);
    expect(avaliar(p, g)).toMatchObject({ valido: true, choques: 0 });
    expect(() => aceitePelaApi(dados, p, g)).not.toThrow();
  });

  it('os tempos sozinhos de uma turma trancada não fazem repetir o cálculo', async () => {
    const torta = base.map((g) => g.slice());
    const livre = (i) => montarProblema({ ...dados, turmas: [dados.turmas[i]] }, o);
    // Na turma 5 trocam-se aulas até ficar um tempo sozinho, ainda dentro das regras
    fora: for (let a = 0; a < 30; a += 1) for (let b = a + 1; b < 30; b += 1) {
      const x = base[5].slice(); [x[a], x[b]] = [x[b], x[a]];
      const r = avaliar(livre(5), [x]);
      if (r.valido && r.isolados && avaliar(p, base.with(5, x)).valido) { torta[5] = x; break fora; }
    }
    expect(avaliar(p, torta).isolados).toBeGreaterThan(0);
    let n = 0;
    const gerador = criarGerador({ criar: () => ({ terminate() {}, postMessage(x) { n += 1; setTimeout(() => this.onmessage({ data: resolver({ ...x, semente: 3 }) })); } }) });
    const g = await gerador.gerar(p, { pesos: PROPOSTAS[0].pesos, fixas: fixasDe(trancar(5)), base: torta });
    expect([g[5], n]).toEqual([torta[5], 1]);
  });

  it('diz porque é que não dá: todas trancadas, distribuição mudada, professor que não pode, choque entre duas', () => {
    expect(causasDasTrancadas(p, base, trancar())).toEqual([]);
    expect(causasDasTrancadas(p, base, trancar(0, 1))).toEqual([]);
    expect(causasDasTrancadas(p, base, p.turmas.map(() => true))[0]).toMatch(/todas trancadas/);
    const outra = montarProblema({ ...dados, turmas: dados.turmas.map((t, i) => (i ? t : { ...t, disciplinas: t.disciplinas.map((d, k) => (k ? d : { ...d, carga: 4 })) })) }, o);
    expect(causasDasTrancadas(outra, base, trancar(0))).toEqual(['Turma 0 está trancada, mas a distribuição ou a carga horária mudou depois. Destranque-a.']);
    const dia = Math.floor(base[0].indexOf(3) / 6) + 1; // a Língua Portuguesa
    const semDia = montarProblema(dados, { ...o, indisponivel: { 'p3-0': [dia] } });
    expect(causasDasTrancadas(semDia, base, trancar(0))).toEqual(['Turma 0 está trancada, mas tem aulas num dia em que Prof. Língua Portuguesa 0 não pode vir. Destranque-a.']);
    const iguais = base.with(1, base[0]);
    expect(causasDasTrancadas(p, iguais, trancar(0, 1))[0]).toMatch(/à mesma hora .* As duas turmas estão trancadas: destranque uma\.$/);
  });

  it('também não se mexe nelas à mão', () => {
    const comTrancas = { ...p, trancadas: trancar(0) };
    expect(experimentar(comTrancas, base, { turma: 0, de: 0, para: 8 }).motivo).toBe('Turma 0 está trancada. Destranque-a para mudar aulas.');
    expect(porNoOposto(comTrancas, base, { turma: 0, disciplina: 3, lugar: 40 }).motivo).toMatch(/está trancada/);
    expect(experimentar(comTrancas, base, { turma: 1, de: 0, para: 8 }).motivo).not.toMatch(/trancada/);
  });
});

it('um choque nunca compensa: sem outra maneira, a turma vem mais um dia', () => {
  // A Ana dá oito dos doze tempos das duas turmas, e cada turma cabia toda na segunda-feira
  const d = (id, nome, professor) => ({ id, nome, sigla: id, carga: 2, professor, ...RegrasHorario.daDisciplina(nome) });
  const duas = { professores: [{ id: 'a', nome: 'Ana' }, { id: 'b', nome: 'Beto' }], turmas: [['t1', 'b'], ['t2', 'a']].map(([id, p]) => ({ id, designacao: id, turno: 'manha',
    disciplinas: [d('m', 'Matemática', 'a'), d('h', 'História', p), d('g', 'Geografia', p)] })) };
  const p = montarProblema(duas, { aulasAoSabado: false, indisponivel: { a: [2] } });
  for (const semente of [1, 2, 3, 4, 5]) expect(avaliar(p, correr(p, { semente })).valido).toBe(true);
});

describe('diagnóstico e formatos', () => {
  const com = (indisponivel, dados = escola(['manha', 'manha', 'manha', 'manha'])) => diagnosticar(montarProblema(dados, { aulasAoSabado: false, indisponivel }));

  it('diz a causa quando não cabe', () => {
    expect(com({})).toEqual([]);
    expect(com({ 'p0-0': [1, 2] })[0]).toMatch(/Prof\. Matemática 0 tem 20 tempos de Matemática no turno da manhã.*só cabem 15.*último tempo/);
    expect(com({ 'p0-0': [1, 2, 3] })[0]).toMatch(/com o máximo de 2 por dia precisa de 3 dias e tem 2/);
    const cheia = escola(['manha']);
    cheia.turmas[0].disciplinas[3].carga = 9;
    expect(com({}, cheia)[0]).toMatch(/34 tempos por semana e em 5 dias só cabem 30\. Pode ligar as aulas ao sábado/);
    // Com mais de 36, o sábado não chega: não se sugere
    cheia.turmas[0].disciplinas[3].carga = 23;
    for (const aulasAoSabado of [false, true]) {
      const [causa] = diagnosticar(montarProblema(cheia, { aulasAoSabado, indisponivel: {} }));
      expect(causa).toMatch(/tem 48 tempos .* Reduza a carga horária: o máximo é de 36 tempos, com sábado\.$/);
      expect(causa).not.toContain('Pode ligar');
    }
  });

  it('com as regras da escola, diz quando não sobra quem acabe o dia e quando um professor não cabe (RF131)', () => {
    const regras = (quais) => {
      const d = escola(['manha']);
      for (const x of d.turmas[0].disciplinas) x.fimDoDia = quais.includes(x.nome) ? 'nunca' : 'livre';
      return d;
    };
    const todas = escola(['manha']).turmas[0].disciplinas.map((x) => x.nome);
    expect(com({}, regras([]))).toEqual([]);
    expect(com({}, regras(todas))[0]).toMatch(/^Turma 0 tem aulas em 5 dias, pelo menos, e nenhum tempo de disciplinas que podem ficar no último tempo.*Mude as regras das disciplinas/);
    // Um professor com duas disciplinas, e só uma nunca no fim: contam as dela
    const dados = escola(['manha', 'manha', 'manha', 'manha']);
    for (const t of dados.turmas) for (const x of t.disciplinas) { if (x.nome === 'Física') { x.professor = 'p0-0'; x.carga = 1; } }
    expect(com({ 'p0-0': [5] }, dados)).toEqual([]);           // 20 de Matemática e 4 de Física em quatro dias: à justa
    expect(com({ 'p0-0': [4, 5] }, dados)[0]).toMatch(/tem 20 tempos de Matemática no turno da manhã.*só cabem 15, porque não podem ficar no último tempo/);
  });

  it('uma disciplina sem professor ou sem carga fica de fora, com o motivo', () => {
    const d = escola(['manha']);
    d.turmas[0].disciplinas[0].professor = null;
    d.turmas[0].disciplinas[1].carga = null;
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: {} });
    expect(p.turmas[0].disciplinas).toHaveLength(8);
    expect(p.deFora.map((x) => x.motivo)).toEqual(['sem professor', 'sem carga horária']);
  });

  it('avaliar apanha cada regra quebrada', () => {
    const p = montarProblema(escola(['manha', 'noite']), { aulasAoSabado: true, indisponivel: { 'p3-0': [6] } });
    const g = vazio(2).map((x) => x.map(() => -1));
    g[0][30] = 3; g[1][30] = 3; // sábado: a mesma hora para a manhã e a noite
    g[0][0] = 0;                // Matemática sozinha: é a última
    g[0][6] = 4; g[0][7] = 4; g[0][8] = 4;
    g[0][13] = 5;               // furo no 1.º tempo
    expect(avaliar(p, g)).toMatchObject({ valido: false, choques: 1, indisponiveis: 2, nuncaNoFim: 1, maisDeDois: 1, furosTurma: 1 });
  });

  it('avaliar conta os tempos sozinhos que se podiam juntar e os dias vazios pelo meio', () => {
    const p = montarProblema(escola(['manha']), { aulasAoSabado: false, indisponivel: {} });
    const g = vazio(1).map((x) => x.map(() => -1));
    g[0][0] = 3; g[0][1] = 3; g[0][6] = 3; g[0][8] = 3; g[0][24] = 3; // Português (5): um par, dois partidos na terça e um na sexta
    expect(avaliar(p, g)).toMatchObject({ isolados: 2, dias: 3, diasVazios: 2, furos: 1 });
  });

  it('a grelha vai para a API e volta igual; a semana do professor junta os turnos', () => {
    const p = montarProblema(escola(['manha', 'noite']), { aulasAoSabado: false, indisponivel: {} });
    const g = vazio(2).map((x) => x.map(() => -1));
    g[0][0] = 3; g[1][0] = 3; g[1][31] = 3;
    expect(grelhaDosHorarios(p, horariosDaGrelha(p, g))).toEqual(g);
    const semana = semanaDoProfessor(p, g, p.turmas[0].disciplinas[3].professor);
    expect(semana.map((b) => b.turno)).toEqual([0, 2]);
    expect(semana[0].lugares[31].turma).toBe('Turma 1');
  });

  it('o gerador tenta outra vez quando o resultado não serve, e pára quando lhe pedem', async () => {
    const d = escola(['manha']);
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: {} });
    const bom = correr(p);
    const mau = bom.map((x) => x.map(() => -1));
    let n = 0;
    const falso = (respostas) => () => ({ terminate() {}, postMessage() { const r = respostas[Math.min(n++, respostas.length - 1)]; if (r) setTimeout(() => this.onmessage({ data: r })); } });
    const o = { pesos: PROPOSTAS[0].pesos, fixas: vazio(1) };
    expect(await criarGerador({ criar: falso([mau, bom]) }).gerar(p, o)).toEqual(bom);
    expect(n).toBe(2);
    expect(await criarGerador({ criar: falso([mau]) }).gerar(p, o)).toBeNull();
    const parado = criarGerador({ criar: falso([null]) });
    const espera = parado.gerar(p, o);
    parado.parar();
    await expect(espera).rejects.toMatchObject({ name: 'AbortError' });
  });
});
