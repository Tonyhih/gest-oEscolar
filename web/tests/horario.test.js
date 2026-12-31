import { describe, it, expect } from 'vitest';
import { resolver } from '@/dominio/horario/resolver.js';
import { criarGerador, passosPara } from '@/dominio/horario/gerador.js';
import { PROPOSTAS, aulasMudadas, avaliar, diagnosticar, grelhaDosHorarios, horariosDaGrelha, montarProblema, semanaDoProfessor, temposPorDia } from '@/dominio/horario/problema.js';
import { RegrasHorario } from '../../api/src/dominio/horario/index.js';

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
const correr = (p, extra = {}) => resolver({ nProfessores: p.professores.length, turmas: p.turmas, livre: p.livre, fixas: vazio(p.turmas.length),
  base: null, ajustar: false, pesos: PROPOSTAS[0].pesos, passos: passosPara(p.turmas.length), semente: 7, ...extra });
/** Passa pelas regras da API, com o mesmo formato do PUT. */
const aceitePelaApi = (dados, p, g, { aulasAoSabado = false, indisponivel = {} } = {}) => RegrasHorario.exigirValido({
  turmas: dados.turmas, horarios: horariosDaGrelha(p, g), aulasAoSabado,
  indisponiveis: new Map(Object.entries(indisponivel).map(([k, v]) => [k, new Set(v)])) });

describe('gerador do horário', { timeout: 60000 }, () => {
  const dados = escola(['manha', 'manha', 'manha', 'manha', 'tarde', 'tarde', 'noite', 'noite']);

  it('oito turmas em três turnos: cumpre tudo o que a API exige, com poucos furos', () => {
    const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
    const g = correr(p);
    const r = avaliar(p, g);
    expect(r).toMatchObject({ valido: true, choques: 0, matematicaNoFim: 0, maisDeDois: 0, porCumprir: 0 });
    expect(r.furos).toBeLessThan(15);
    expect(aceitePelaApi(dados, p, g)).toHaveLength(240);
    // As turmas da noite têm aulas ao sábado; as de dia não
    expect(g.map((x) => x.slice(30).some((d) => d >= 0))).toEqual([false, false, false, false, false, false, true, true]);
  });

  it('dois tempos seguidos sempre que a carga deixa, e os professores em poucos dias e sem dias vazios', () => {
    const p = montarProblema(dados, { aulasAoSabado: false, indisponivel: {} });
    for (const semente of [1, 2]) {
      const r = avaliar(p, correr(p, { semente }));
      expect(r.valido).toBe(true);
      expect(r.isolados).toBe(0);              // antes: 188 em 240 tempos
      expect(r.dias / r.comAulas).toBeLessThan(3.2); // antes: 4,1
      expect(r.diasVazios).toBeLessThan(6);    // antes: 13
    }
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

describe('borlas no fim de sexta-feira', { timeout: 60000 }, () => {
  it('os tempos que sobram ficam na sexta; com sábado, também no sábado; só depois se encurtam os outros dias', () => {
    expect(temposPorDia(30, false)).toEqual([6, 6, 6, 6, 6, 0]);
    expect(temposPorDia(28, false)).toEqual([6, 6, 6, 6, 4, 0]);
    expect(temposPorDia(24, false)).toEqual([6, 6, 5, 4, 3, 0]);
    expect(temposPorDia(32, true)).toEqual([6, 6, 6, 6, 3, 5]);
    expect(temposPorDia(30, true)).toEqual([6, 6, 6, 6, 3, 3]);
    expect(temposPorDia(7, false)).toEqual([4, 3, 0, 0, 0, 0]); // poucas aulas: a turma vem em menos dias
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
    d.professores.find((p) => p.id === 'p3-0').nome = 'Ana Tavares';
    d.professores.find((p) => p.id === 'p0-1').nome = ' ana  TAVARES';
    const p = montarProblema(d, { aulasAoSabado: false, indisponivel: { 'p0-1': [1] } });
    expect(p.homonimos).toEqual([{ nome: 'Ana Tavares', fichas: 2 }]);
    const g = correr(p);
    expect(avaliar(p, g).valido).toBe(true);
    expect(() => RegrasHorario.exigirValido({ turmas: d.turmas, professores: d.professores, horarios: horariosDaGrelha(p, g), aulasAoSabado: false,
      indisponiveis: new Map([['p3-0', new Set([1])]]) })).not.toThrow();
  });
});

describe('diagnóstico e formatos', () => {
  const com = (indisponivel, dados = escola(['manha', 'manha', 'manha', 'manha'])) => diagnosticar(montarProblema(dados, { aulasAoSabado: false, indisponivel }));

  it('diz a causa quando não cabe', () => {
    expect(com({})).toEqual([]);
    expect(com({ 'p0-0': [1, 2] })[0]).toMatch(/Prof\. Matemática 0 tem 20 tempos no turno da manhã.*só cabem 15.*último tempo/);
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
    expect(avaliar(p, g)).toMatchObject({ valido: false, choques: 1, indisponiveis: 2, matematicaNoFim: 1, maisDeDois: 1, furosTurma: 1 });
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
