import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { RegrasHorario } from '../../api/src/dominio/horario/index.js';

const falsos = vi.hoisted(() => ({ obter: vi.fn(), gravar: vi.fn(), pdf: vi.fn(), publicar: vi.fn(), retirar: vi.fn(), gravarHoras: vi.fn(), gravarRegras: vi.fn(), gravarEspacos: vi.fn() }));
const actualizarTurma = vi.hoisted(() => vi.fn());
vi.mock('@/api/recursos/turmas.js', () => ({ turmas: { actualizar: actualizarTurma } }));
vi.mock('@/api/recursos/estrutura.js', () => ({ anosLectivos: { listar: async () => [{ id: 'ano', designacao: '2026/2027', activo: true }] } }));
vi.mock('@/api/recursos/academico.js', () => ({ horario: falsos }));
vi.mock('vue-router', async (original) => ({ ...(await original()), onBeforeRouteLeave: (fn) => { sair = fn; } }));

const notificar = vi.hoisted(() => vi.fn());
vi.mock('@/util/notificacoes.js', async (original) => ({ ...(await original()), notificar }));

let sair;

// O gerador corre num Web Worker; no teste, corre logo, com o mesmo código
const pedidos = [];
vi.stubGlobal('Worker', class {
  terminate() {}
  async postMessage(p) {
    pedidos.push(p);
    const { resolver } = await import('@/dominio/horario/resolver.js');
    this.onmessage({ data: resolver({ ...p, passos: 60000, semente: pedidos.length }) });
  }
});
const { default: HorarioView } = await import('@/views/HorarioView.vue');
const { useAutenticacao } = await import('@/stores/autenticacao.js');

const disciplina = (id, nome, professor, carga = 4) => ({ id, nome, sigla: id.toUpperCase(), carga, professor, ...RegrasHorario.daDisciplina(nome) });
const turno = (inicio, duracao = 45) => ({ inicio, duracao, pausa: 5, intervalo: 20, intervaloDepois: 3 });
const dados = (extra = {}) => ({
  horas: { manha: turno('07:30'), tarde: turno('13:00'), noite: turno('18:30', 40) }, horasSugeridas: true,
  anoLectivo: { id: 'ano', designacao: '2026/2027' }, aulasAoSabado: false, horarios: [],
  professores: [{ id: 'a', nome: 'Ana', indisponivel: [] }, { id: 'b', nome: 'Beto', indisponivel: [] }, { id: 'c', nome: 'Carla', indisponivel: [] }],
  turmas: [{ id: 't1', designacao: '7.ª A – Manhã', turno: 'manha', disciplinas: [
    disciplina('mat', 'Matemática', 'a'), disciplina('lp', 'Língua Portuguesa', 'b'), disciplina('his', 'História', 'b'), disciplina('geo', 'Geografia', 'c'), disciplina('ing', 'Inglês', null)] }],
  ...extra,
});
async function assentar() { for (let i = 0; i < 12; i += 1) { await flushPromises(); await new Promise((r) => setTimeout(r)); } }
async function abrir(d = dados()) {
  falsos.obter.mockResolvedValue(d);
  const w = mount(HorarioView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } });
  await assentar();
  return w;
}
const gravado = () => falsos.gravar.mock.calls.at(-1)[0];

describe('página Horário (RF119)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useAutenticacao().$patch({ token: 't', utilizador: { perfil: 'director' } });
    pedidos.length = 0;
    falsos.gravar.mockReset().mockResolvedValue({ turmas: 1, aulas: 16 });
  });

  it('sem horário gravado, gera sozinha, avisa do que ficou de fora e grava o que a API aceita', async () => {
    const w = await abrir();
    expect(pedidos.length).toBeGreaterThanOrEqual(3);
    expect(w.findAll('[data-proposta]')).toHaveLength(3);
    expect(w.findAll('button.aula')).toHaveLength(16);
    expect(w.text()).toContain('1 disciplina ficou fora do horário');
    expect(w.text()).toContain('Inglês (sem professor)');
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    const c = gravado();
    expect(falsos.gravar.mock.calls[0][2]).toEqual({ fila: false });
    expect(RegrasHorario.exigirValido({ turmas: dados().turmas, horarios: c.horarios, indisponiveis: new Map(), aulasAoSabado: c.aulasAoSabado })).toHaveLength(16);
    expect(notificar).toHaveBeenCalledWith('Horário gravado.');
    expect(w.find('[data-gravar]').attributes('disabled')).toBeDefined();
  });

  it('ao sair sem gravar, só pergunta a quem mexeu no horário', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const w = await abrir();
    expect(sair()).toBe(true);
    expect(confirmar).not.toHaveBeenCalled();
    await w.findAll('[data-proposta]')[1].trigger('click');
    expect(sair()).toBe(false);
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    expect(sair()).toBe(true);
    confirmar.mockRestore();
  });

  it('publicar é um passo à parte: só com o horário gravado, e avisa quando há mudanças por publicar', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    falsos.publicar.mockResolvedValue({ em: '2027-01-20T10:00:00Z', actual: true });
    const w = await abrir();
    const estado = () => w.find('[data-publicacao]').text();
    expect(estado()).toContain('Por gravar');
    expect(w.find('[data-grave-primeiro]').exists()).toBe(true);
    expect(w.find('[data-publicar]').attributes('disabled')).toBeDefined();
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    expect([estado(), w.find('[data-estado]').attributes('title')]).toEqual(['PublicarRascunho', 'Só a direcção vê este horário.']);
    await w.find('[data-publicar]').trigger('click');
    await assentar();
    expect(confirmar.mock.calls.at(-1)[0]).toContain('Manhã: 7h30–12h40');
    expect(falsos.publicar).toHaveBeenCalledWith({ anoLectivo: 'ano' }, { fila: false });
    expect(estado()).toContain('Publicado');
    expect(w.find('[data-publicar]').exists()).toBe(false);
    await w.findAll('[data-proposta]')[1].trigger('click');
    expect(estado()).toContain('Por gravar');
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    expect(estado()).toContain('Por publicar');
    expect(w.find('[data-publicar]').attributes('disabled')).toBeUndefined();
    await w.find('[data-retirar]').trigger('click');
    await assentar();
    expect(falsos.retirar).toHaveBeenCalledWith('ano');
    expect(estado()).toContain('Rascunho');
    confirmar.mockRestore();
  });

  it('as horas vêm sugeridas, vêem-se na grelha e mudam sem mexer no horário por gravar', async () => {
    const w = await abrir();
    expect(w.find('[data-horas]').text()).toContain('sugeridas');
    expect(w.find('.grelha-horario tbody th').text()).toContain('7h30');
    await w.find('#ht-manha-inicio').setValue('07:00');
    expect(w.find('[data-resultado="manha"] li').text()).toBe('7h00–7h45');
    falsos.gravarHoras.mockImplementation(async (horas) => ({ horas, horasSugeridas: false }));
    const aulas = w.findAll('button.aula').map((b) => b.attributes('title'));
    await w.find('[data-horas] form').trigger('submit');
    await assentar();
    expect(falsos.gravarHoras.mock.calls[0][0].manha.inicio).toBe('07:00');
    expect(w.find('.grelha-horario tbody th').text()).toContain('7h00');
    expect(w.findAll('button.aula').map((b) => b.attributes('title'))).toEqual(aulas);
    expect(w.find('[data-horas]').text()).not.toContain('sugeridas');
  });

  it('as regras das disciplinas vêm preenchidas; mudá-las só envia o que mudou e pede para gerar de novo (RF131)', async () => {
    falsos.gravarRegras.mockReset().mockImplementation(async (c) => c);
    const w = await abrir();
    const regras = () => w.find('[data-regras]');
    expect(regras().find('summary').text()).toBe('Regras das disciplinas. Nunca no fim: Matemática.');
    const campo = (nome) => w.find(`#${regras().findAll('label').find((l) => l.text() === nome).attributes('for')}`);
    expect(regras().findAll('label').map((l) => l.text())).toEqual(['Geografia', 'História', 'Inglês', 'Língua Portuguesa', 'Matemática']);
    expect([campo('Matemática').element.value, campo('História').element.value]).toEqual(['nunca', 'livre']);
    expect(w.find('[data-gravar-regras]').attributes('disabled')).toBeDefined();
    expect(w.find('[data-repor-regras]').exists()).toBe(false);

    const aulas = () => w.findAll('button.aula').map((b) => b.attributes('title'));
    const antes = aulas();
    await campo('Matemática').setValue('livre');
    await campo('História').setValue('nunca');
    await regras().find('form').trigger('submit');
    await assentar();
    expect(falsos.gravarRegras).toHaveBeenCalledWith({ disciplinas: [{ id: 'his', fimDoDia: 'nunca' }, { id: 'mat', fimDoDia: 'livre' }] }, undefined, { fila: false });
    expect(aulas()).toEqual(antes); // o horário à vista não muda sozinho
    expect(w.find('[data-regras-novas]').text()).toMatch(/As regras das disciplinas mudaram\..*Carregue em «Gerar de novo»/);
    expect(w.findAll('[data-proposta]')).toHaveLength(0);
    expect(regras().find('summary').text()).toContain('Nunca no fim: História.');

    pedidos.length = 0;
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    expect(pedidos[0].turmas[0].disciplinas.map((d) => d.fimDoDia)).toEqual(['livre', 'livre', 'nunca', 'livre']);
    expect(w.find('[data-regras-novas]').exists()).toBe(false);
    expect(w.findAll('[data-proposta]')).toHaveLength(3);

    await w.find('[data-repor-regras]').trigger('click');
    expect([campo('Matemática').element.value, campo('História').element.value]).toEqual(['nunca', 'livre']);
  });

  it('se as regras não deixam ninguém acabar o dia, diz porquê e não perde o horário à vista', async () => {
    falsos.gravarRegras.mockReset().mockImplementation(async (c) => c);
    const w = await abrir();
    for (const s of w.findAll('[data-regras] select')) await s.setValue('nunca');
    await w.find('[data-regras] form').trigger('submit');
    await assentar();
    expect(w.find('[data-regras-novas]').text()).toContain('já não se pode gravar');
    expect(w.find('[data-gravar]').attributes('disabled')).toBeDefined();
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    expect(w.find('[data-causas]').text()).toMatch(/nenhum tempo de disciplinas que podem ficar no último tempo do dia\. Mude as regras/);
    expect(w.findAll('button.aula')).toHaveLength(16);
  });

  it('os espaços da escola: regista-se um, o horário à vista fica, a página diz o que não cabe e gerar de novo resolve (RF132)', async () => {
    // A Ana dá Matemática à 7.ª A e a Dora à 7.ª B: sem espaços, podem estar na mesma hora
    const nomes = { mat: 'Matemática', lp: 'Língua Portuguesa', his: 'História', geo: 'Geografia' };
    const turma = (id, nome, prof) => ({ id, designacao: nome, turno: 'manha', disciplinas: Object.entries(nomes).map(([d, n], i) => disciplina(d, n, `${prof}${i % 2}`)) });
    const lugares = { mat: [0, 1, 6, 7], lp: [2, 3, 8, 9], his: [4, 5, 10, 11], geo: [12, 13, 18, 19] };
    const horarios = ['t1', 't2'].map((id) => ({ turma: id, disciplinas: Object.entries(lugares).map(([d, l]) => ({ disciplina: d, lugares: l })) }));
    const inicio = dados({ espacos: [], horarios, publicado: { em: '2027-01-20T10:00:00Z', actual: true }, professores: ['a0', 'a1', 'b0', 'b1'].map((x) => ({ id: x, nome: `Prof. ${x}`, indisponivel: [] })), turmas: [turma('t1', '7.ª A', 'a'), turma('t2', '7.ª B', 'b')] });
    falsos.gravarEspacos.mockReset().mockImplementation(async ({ espacos }) => ({ espacos: espacos.map((e, i) => ({ id: `e${i}`, ...e, disciplinas: e.disciplinas.map((d) => ({ ...d, nome: nomes[d.id] })) })) }));
    const w = await abrir(inicio);
    const cartao = () => w.find('[data-espacos]');
    expect(cartao().find('summary').text()).toBe('Espaços da escola. Nenhum registado: o horário não conta com o campo nem com os laboratórios.');
    expect(w.find('[data-gravar-espacos]').attributes('disabled')).toBeDefined();

    await w.find('[data-juntar-espaco]').trigger('click');
    await w.find('#espaco-nome-0').setValue('Laboratório');
    await w.find('[data-juntar-disciplina]').setValue('historia');
    expect(w.find('#espaco-0-0').findAll('option').map((o) => o.text())).toEqual(['Todos os tempos', '1 tempo por semana', '2 tempos por semana', '3 tempos por semana']);
    expect(w.find('[data-juntar-disciplina]').findAll('option').map((o) => o.text())).not.toContain('História'); // só num espaço
    const aulas = () => w.findAll('button.aula').map((b) => b.attributes('data-lugar'));
    const antes = aulas();
    expect(w.find('[data-estado]').text()).toBe('Publicado');
    await cartao().find('form').trigger('submit');
    await assentar();
    expect(falsos.gravarEspacos).toHaveBeenCalledWith({ espacos: [{ nome: 'Laboratório', capacidade: 1, disciplinas: [{ id: 'his', tempos: null }] }] }, undefined, { fila: false });
    expect(aulas()).toEqual(antes);
    expect(cartao().find('summary').text()).toContain('Laboratório (1 turma).');
    expect(w.find('[data-estado]').text()).toBe('Por publicar'); // os professores e os alunos ainda não vêem o espaço
    expect(w.find('[data-espacos-cheios]').text()).toMatch(/Carregue em «Gerar de novo»\..*Laboratório \(segunda, 5\.º tempo da manhã\): 7\.ª A e 7\.ª B\. Só cabe 1 turma\./);
    expect(w.find('button.aula[data-lugar="4"]').attributes('title')).toContain('Laboratório');

    pedidos.length = 0;
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    expect([pedidos[0].espacos, pedidos[0].turmas[0].disciplinas.map((d) => d.espaco)]).toEqual([[1], [-1, -1, 0, -1]]);
    expect(w.find('[data-espacos-cheios]').exists()).toBe(false);
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    const espacos = [{ nome: 'Laboratório', capacidade: 1, disciplinas: [{ id: 'his', tempos: null }] }];
    expect(RegrasHorario.exigirValido({ turmas: inicio.turmas, horarios: gravado().horarios, indisponiveis: new Map(), aulasAoSabado: false, espacos })).toHaveLength(32);

    await w.find('[data-tirar-espaco]').trigger('click');
    await cartao().find('form').trigger('submit');
    await assentar();
    expect(falsos.gravarEspacos).toHaveBeenLastCalledWith({ espacos: [] }, undefined, { fila: false });
    expect(cartao().find('summary').text()).toContain('Nenhum registado');
  });

  it('um espaço que não chega para todas as aulas: diz qual é e não perde o horário à vista (RF132)', async () => {
    const espacos = [{ id: 'e', nome: 'Campo', capacidade: 1, disciplinas: [{ id: 'his', nome: 'História', tempos: null }] }];
    const turmas = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, designacao: `7.ª ${i}`, turno: 'manha', disciplinas: [disciplina('his', 'História', `p${i}`)] }));
    const horarios = turmas.map((t) => ({ turma: t.id, disciplinas: [{ disciplina: 'his', lugares: [0, 1, 6, 7] }] }));
    const w = await abrir(dados({ espacos, turmas, horarios, professores: turmas.map((_, i) => ({ id: `p${i}`, nome: `Prof. ${i}`, indisponivel: [] })) }));
    expect(w.find('[data-espacos-cheios]').exists()).toBe(true);
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    expect(w.find('[data-causas]').text()).toMatch(/Campo leva 1 turma de cada vez: no período da manhã cabem lá 30 tempos por semana e são precisos 36\./);
    expect(w.findAll('button.aula')).toHaveLength(4);
    expect(w.find('[data-gravar]').attributes('disabled')).toBeDefined();
  });

  it('duas turmas na mesma sala ao sábado: avisa, sugere uma livre e muda-a', async () => {
    actualizarTurma.mockResolvedValue({ id: 'n' });
    const t = (id, nome, turnoT, sala, prof) => ({ id, designacao: nome, turno: turnoT, sala, disciplinas: ['x', 'y', 'z', 'k', 'l', 'm'].map((d, i) => disciplina(d, `Disciplina ${d}`, prof[i % prof.length])) });
    const p = (id) => ({ id, nome: id, indisponivel: [] });
    // Um horário já gravado, com aulas ao sábado: o gerador só as põe lá quando não cabem de segunda a sexta
    const horarios = ['m', 'v', 'n'].map((turma) => ({ turma, disciplinas: ['x', 'y', 'z', 'k', 'l', 'm'].map((id, i) => {
      const par = [6, 7, 8, 15, 16, 17][i];
      return { disciplina: id, lugares: [2 * i, 2 * i + 1, 2 * par, 2 * par + 1] };
    }) }));
    const w = await abrir(dados({ aulasAoSabado: true, horarios, professores: ['a', 'b', 'c', 'd', 'e', 'f'].map(p),
      turmas: [t('m', '7.ª A – Manhã', 'manha', '3', ['a', 'b']), t('v', '8.ª A – Tarde', 'tarde', '9', ['e', 'f']), t('n', '10.ª A – Noite', 'noite', '3', ['c', 'd'])] }));
    const aviso = w.find('[data-choques-sala]');
    expect(aviso.text()).toContain('Sala 3 (sábado): 7.ª A – Manhã e 10.ª A – Noite.');
    await w.find('#sala-n').setValue('12');
    await aviso.find('form').trigger('submit');
    await assentar();
    expect(actualizarTurma).toHaveBeenCalledWith('n', { sala: '12' });
    expect(w.find('[data-choques-sala]').exists()).toBe(false);
  });

  it('um horário gravado com as regras antigas refaz-se ao abrir, sem gravar, e dá para ver o gravado', async () => {
    // Segunda a quinta: Matemática, Português, História e Geografia, um tempo de cada por dia
    const horarios = [{ turma: 't1', disciplinas: ['mat', 'lp', 'his', 'geo'].map((disciplina, i) => ({ disciplina, lugares: [0, 6, 12, 18].map((l) => l + i) })) }];
    const w = await abrir(dados({ horarios }));
    const nomes = () => w.findAll('button.aula').map((b) => `${b.attributes('data-lugar')} ${b.find('strong').text()}`);
    expect(w.find('[data-antiga]').text()).toContain('Este horário é novo');
    expect(w.find('[data-estado]').text()).toBe('Por gravar');
    expect(falsos.gravar).not.toHaveBeenCalled();
    const novo = nomes();
    expect(novo).toHaveLength(16);
    expect(sair()).toBe(true); // ninguém mexeu em nada: sai sem perguntas
    await w.find('[data-antiga] button').trigger('click');
    expect(nomes()).not.toEqual(novo);
    expect(w.find('[data-antiga]').exists()).toBe(false);
    expect(w.find('[data-estado]').text()).toBe('Rascunho');
    // Quem gera de novo e grava fica com o novo
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    const c = gravado();
    expect(RegrasHorario.exigirValido({ turmas: dados().turmas, horarios: c.horarios, indisponiveis: new Map(), aulasAoSabado: false })).toHaveLength(16);
    // Dois tempos seguidos em todas: cada disciplina ocupa dois pares
    for (const { lugares } of c.horarios[0].disciplinas) expect(lugares.filter((l) => lugares.includes(l + 1) || lugares.includes(l - 1))).toHaveLength(4);
  });

  it('um horário gravado com três tempos da mesma disciplina no mesmo dia também se refaz, e diz porquê', async () => {
    const d = dados();
    for (const [i, carga] of [[1, 3], [2, 3], [3, 2]]) d.turmas[0].disciplinas[i].carga = carga;
    d.horarios = [{ turma: 't1', disciplinas: [['lp', [0, 1, 2]], ['his', [3, 4, 5]], ['mat', [6, 7, 12, 13]], ['geo', [8, 9]]].map(([disciplina, lugares]) => ({ disciplina, lugares })) }];
    const w = await abrir(d);
    expect(w.find('[data-antiga]').text()).toContain('O gravado tinha mais de 2 tempos da mesma disciplina no mesmo dia.');
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    for (const { disciplina: id, lugares } of gravado().horarios[0].disciplinas) {
      for (let dia = 0; dia < 6; dia += 1) expect([id, lugares.filter((l) => Math.floor(l / 6) === dia).length <= 2]).toEqual([id, true]);
    }
  });

  it('diz que disciplinas ficam com um tempo sozinho por a carga ser ímpar', async () => {
    const d = dados();
    d.turmas[0].disciplinas[2].carga = 3;
    const w = await abrir(d);
    expect(w.find('[data-impares]').text()).toBe('Com número ímpar de tempos, um fica sozinho: História.');
    expect((await abrir()).find('[data-impares]').exists()).toBe(false);
  });

  it('uma aula fixa fica no lugar ao gerar de novo', async () => {
    const w = await abrir();
    const aula = w.find('button.aula');
    const { lugar } = aula.element.dataset;
    const texto = aula.text();
    await aula.trigger('click');
    await w.find('[data-fixar]').trigger('click');
    expect(w.find(`[data-lugar="${lugar}"]`).attributes('data-fixa')).toBe('true');
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    expect(w.find(`[data-lugar="${lugar}"]`).text()).toBe(texto);
  });

  // Duas turmas com horário gravado: a Ana dá Matemática nas duas, em tempos diferentes
  const lugares = (disciplina, l) => ({ disciplina, lugares: l });
  const duas = () => dados({
    turmas: [['t1', '7.ª A – Manhã', 'b'], ['t2', '7.ª B – Manhã', 'c']].map(([id, designacao, p]) => ({ id, designacao, turno: 'manha',
      disciplinas: [{ ...disciplina('mat', 'Matemática', 'a', 2), cor: { fundo: '#2e7d32', texto: '#ffffff' } }, disciplina('his', 'História', p, 2), disciplina('geo', 'Geografia', p, 2)] })),
    horarios: [{ turma: 't1', disciplinas: [lugares('mat', [0, 1]), lugares('his', [2, 3]), lugares('geo', [6, 7])] },
      { turma: 't2', disciplinas: [lugares('mat', [2, 3]), lugares('his', [0, 1]), lugares('geo', [4, 5])] }],
  });
  const em = (w, l) => w.find(`[data-lugar="${l}"]`);

  it('mudar uma aula com dois toques: mostra para onde pode ir, troca, fica fixa e grava o que a API aceita (RF124)', async () => {
    const w = await abrir(duas());
    expect(pedidos).toHaveLength(0);
    expect(em(w, 0).attributes('style')).toMatch(/background: (rgb\(46, 125, 50\)|#2e7d32)/);
    await em(w, 2).trigger('click');
    expect(w.find('[data-mao]').text()).toContain('História, 7.ª A – Manhã, segunda, 3.º tempo.');
    // A Matemática da 7.ª A não pode vir para o 3.º tempo: a Ana está na 7.ª B
    expect(em(w, 0).classes()).toContain('nao');
    await em(w, 0).trigger('click');
    expect(w.find('[data-mao]').text()).toContain('Não dá: Ana já tem aula com 7.ª B – Manhã (segunda, 3.º tempo).');
    expect(em(w, 2).text()).toContain('História');
    expect(em(w, 6).classes()).toContain('pode');
    await em(w, 6).trigger('click');
    expect(em(w, 6).text()).toContain('História');
    expect(em(w, 2).text()).toContain('Geografia');
    expect(em(w, 6).attributes('data-fixa')).toBe('true');
    expect(w.find('[data-mudanca]').text()).toBe('História da 7.ª A – Manhã passou para terça, 1.º tempo, e Geografia para segunda, 3.º tempo.');
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    const c = gravado();
    expect(c.horarios[0].disciplinas).toEqual([lugares('mat', [0, 1]), lugares('his', [3, 6]), lugares('geo', [2, 7])]);
    expect(RegrasHorario.exigirValido({ turmas: duas().turmas, horarios: c.horarios, indisponiveis: new Map(), aulasAoSabado: false })).toHaveLength(12);
  });

  it('uma mudança que deixa um furo não se grava até se acertar; «Anular» volta atrás', async () => {
    const w = await abrir(duas());
    await em(w, 2).trigger('click');
    expect(em(w, 12).classes()).toContain('aviso');
    await em(w, 12).trigger('click');
    expect(w.find('[data-acertar]').text()).toContain('7.ª A – Manhã, segunda: o 3.º tempo ficou vazio no meio das aulas.');
    expect(w.find('[data-gravar]').attributes('disabled')).toBeDefined();
    await w.find('[data-anular]').trigger('click');
    expect(w.find('[data-acertar]').exists()).toBe(false);
    expect(em(w, 2).text()).toContain('História');
    expect(w.findAll('[data-fixa]')).toHaveLength(0);
    expect(w.find('[data-gravar]').attributes('disabled')).toBeUndefined();
  });

  describe('arrastar', () => {
    let alvo;
    beforeEach(() => { document.elementFromPoint = () => alvo; });
    afterEach(() => { delete document.elementFromPoint; vi.useRealTimers(); });
    const ponteiro = (onde, tipo, x, toque) => {
      const e = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: 0, button: 0 });
      Object.assign(e, { pointerId: 1, pointerType: toque ? 'touch' : 'mouse' });
      onde.dispatchEvent(e);
      return flushPromises();
    };

    it('com o rato: larga-se no lugar novo; num lugar que choca, fica como estava e diz porquê', async () => {
      const w = await abrir(duas());
      await ponteiro(em(w, 2).element, 'pointerdown', 0);
      alvo = em(w, 0).element;
      await ponteiro(window, 'pointermove', 40);
      expect(w.find('.fantasma').exists()).toBe(true);
      expect(w.find('[data-mao]').text()).toContain('Não dá: Ana já tem aula');
      await ponteiro(window, 'pointerup', 40);
      expect(w.find('.fantasma').exists()).toBe(false);
      expect(em(w, 2).text()).toContain('História');
      await w.find('[data-largar]').trigger('click');

      await ponteiro(em(w, 2).element, 'pointerdown', 0);
      alvo = em(w, 6).element;
      await ponteiro(window, 'pointermove', 40);
      await ponteiro(window, 'pointerup', 40);
      expect(em(w, 6).text()).toContain('História');
    });

    it('com o dedo: só depois de um toque demorado; mexer logo é deslizar a página', async () => {
      const w = await abrir(duas());
      vi.useFakeTimers();
      alvo = em(w, 6).element;
      await ponteiro(em(w, 2).element, 'pointerdown', 0, true);
      await ponteiro(window, 'pointermove', 40, true);
      await ponteiro(window, 'pointerup', 40, true);
      expect(em(w, 2).text()).toContain('História');

      await ponteiro(em(w, 2).element, 'pointerdown', 0, true);
      vi.advanceTimersByTime(350);
      await flushPromises();
      expect(w.find('.fantasma').exists()).toBe(true);
      const deslizar = new Event('touchmove', { bubbles: true, cancelable: true });
      em(w, 2).element.dispatchEvent(deslizar);
      expect(deslizar.defaultPrevented).toBe(true);
      await ponteiro(window, 'pointermove', 40, true);
      await ponteiro(window, 'pointerup', 40, true);
      expect(em(w, 6).text()).toContain('História');
    });
  });

  it('também se mudam aulas na semana de um professor', async () => {
    const w = await abrir(duas());
    await w.find('#h-vista').setValue('p0');
    await em(w, 0).trigger('click');
    // No 3.º tempo a Ana tem a 7.ª B: as duas turmas trocam, mas a História da 7.ª B e a da 7.ª A são de outros professores, livres
    expect(em(w, 2).classes()).toContain('pode');
    await em(w, 2).trigger('click');
    expect(em(w, 2).text()).toContain('7.ª A');
    expect(em(w, 0).text()).toContain('7.ª B');
    expect(w.find('[data-mudanca]').text()).toContain('A 7.ª B – Manhã trocou também.');
  });

  it('desmarcar um dia de um professor refaz o horário e grava esse dia; se não couber, diz porquê e não deixa gravar', async () => {
    const w = await abrir();
    await w.find('#h-vista').setValue('p0');
    await w.find('#h-dia-0').setValue(false);
    await assentar();
    expect(pedidos.at(-1).ajustar).toBe(true);
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    expect(gravado().indisponibilidades).toEqual([{ professor: 'a', dias: [1] }]);
    for (const d of [1, 2, 3]) { await w.find(`#h-dia-${d}`).setValue(false); await assentar(); }
    expect(w.find('[data-causas]').text()).toMatch(/Ana tem de dar 4 tempos de Matemática.*precisa de 2 dias e tem 1/);
    expect(w.find('[data-gravar]').attributes('disabled')).toBeDefined();
  });

  it('com horário gravado, mostra-o sem gerar; se a distribuição mudou, avisa', async () => {
    const primeira = await abrir();
    await primeira.find('[data-gravar]').trigger('click');
    await assentar();
    const { horarios } = gravado();
    pedidos.length = 0;
    const igual = await abrir(dados({ horarios }));
    expect(pedidos).toHaveLength(0);
    expect(igual.find('[data-desactualizado]').exists()).toBe(false);
    const mudou = dados({ horarios });
    mudou.turmas[0].disciplinas[4].professor = 'c';
    expect((await abrir(mudou)).find('[data-desactualizado]').exists()).toBe(true);
  });

  it('o PDF só sai com o horário gravado: uma folha ou todas, por turma ou por professor', async () => {
    const w = await abrir();
    expect(w.findAll('[data-pdf] button').map((b) => [b.element.disabled, b.attributes('title')])).toEqual(Array(2).fill([true, 'Grave o horário para o imprimir.']));
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    await w.findAll('[data-pdf] button')[0].trigger('click');
    await assentar();
    expect(falsos.pdf).toHaveBeenLastCalledWith('horario-7-A-Manha.pdf', { anoLectivo: 'ano', vista: 'turmas', id: 't1' });
    await w.find('#h-vista').setValue('p1');
    await w.findAll('[data-pdf] button')[1].trigger('click');
    await assentar();
    expect(falsos.pdf).toHaveBeenLastCalledWith('horario-professores.pdf', { anoLectivo: 'ano', vista: 'professores' });
  });

  describe('período oposto (RF126, RF127)', () => {
    // A Educação Física da 7.ª A é à tarde; o resto está gravado de manhã
    const comEF = () => {
      const d = duas();
      d.turmas[0].disciplinas.push({ ...disciplina('ef', 'Educação Física', 'c', 2), ...RegrasHorario.daDisciplina('Educação Física', 'i_ciclo') });
      d.horarios[0].disciplinas.push(lugares('ef', [36, 37]));
      return d;
    };
    const aceite = (d) => RegrasHorario.exigirValido({ turmas: d.turmas, horarios: gravado().horarios, indisponiveis: new Map(), aulasAoSabado: false }).length;

    it('a Educação Física aparece num bloco à parte, com a hora da tarde, e não se tira de lá', async () => {
      const w = await abrir(comEF());
      expect(w.find('[data-oposto]').text()).toBe('Período oposto: tarde');
      expect(w.findAll('.grelha-horario tbody')[1].find('th').text()).toContain('13h00');
      expect(em(w, 36).text()).toContain('Educação Física');
      expect(w.find('[data-abrir-oposto]').exists()).toBe(false);
      await em(w, 36).trigger('click');
      expect(w.find('[data-tirar]').exists()).toBe(false);
      expect(em(w, 0).classes()).toContain('nao');
      expect(em(w, 48).classes()).toContain('pode');
    });

    it('um horário gravado com a Educação Física no turno da turma pede para gerar de novo', async () => {
      const d = comEF();
      d.horarios[0].disciplinas.at(-1).lugares = [8, 9];
      const w = await abrir(d);
      expect(w.find('[data-desactualizado]').exists()).toBe(true);
    });

    it('põe-se uma aula num quadrado novo, grava-se o que a API aceita, e «Gerar de novo» não a perde', async () => {
      const w = await abrir(duas());
      expect(w.find('[data-oposto]').exists()).toBe(false);
      await w.find('[data-abrir-oposto]').trigger('click');
      expect(w.findAll('[data-mais]')).toHaveLength(30);
      await w.find('[data-mais="43"]').trigger('click');
      expect(w.find('[data-escolha]').text()).toContain('terça, 2.º tempo do período oposto (tarde).');
      expect(w.find('[data-por]').attributes('disabled')).toBeDefined();
      await w.find('#gh-disciplina').setValue(1); // História
      await w.find('[data-escolha]').trigger('submit');
      await assentar();
      expect(em(w, 43).text()).toContain('História');
      expect(em(w, 43).attributes('data-fixa')).toBe('true');
      expect(w.find('[data-mudanca]').text()).toContain('História da 7.ª A – Manhã passou para terça, 2.º tempo do período oposto.');
      expect(w.find('[data-acertar]').exists()).toBe(false);
      await w.find('[data-gravar]').trigger('click');
      await assentar();
      expect(aceite(duas())).toBe(12);
      expect(gravado().horarios[0].disciplinas[1].lugares).toContain(43);
      // Mesmo gravada e solta, continua lá ao gerar de novo
      const depois = await abrir({ ...duas(), horarios: gravado().horarios });
      expect(depois.findAll('[data-fixa]')).toHaveLength(0);
      await depois.find('[data-gerar]').trigger('click');
      await assentar();
      expect(em(depois, 43).text()).toContain('História');
    });

    it('não põe um professor em duas turmas à mesma hora, e «Tirar» devolve a aula ao turno da turma', async () => {
      const d = duas();
      d.turmas[1].turno = 'tarde'; // a Ana tem a 7.ª B à tarde, segunda, 3.º e 4.º tempos
      const w = await abrir(d);
      await w.find('[data-abrir-oposto]').trigger('click');
      await w.find('[data-mais="38"]').trigger('click');
      await w.find('#gh-disciplina').setValue(0);
      expect(w.find('[data-escolha]').text()).toContain('Não dá: Ana já tem aula com 7.ª B – Manhã');
      expect(w.find('[data-por]').attributes('disabled')).toBeDefined();
      await w.find('#gh-disciplina').setValue(1);
      await w.find('[data-escolha]').trigger('submit');
      await assentar();
      await em(w, 38).trigger('click');
      await w.find('[data-tirar]').trigger('click');
      await assentar();
      expect(w.find('[data-mudanca]').text()).toContain('voltou para');
      expect(w.find('[data-oposto]').exists()).toBe(true); // continua aberto, para pôr outra
      expect(w.find('[data-gravar]').attributes('disabled')).toBeUndefined();
    });
  });

  it('duas fichas de professor com o mesmo nome contam como uma pessoa: avisa e mostra o choque de um horário antigo', async () => {
    const d = duas();
    d.professores = [{ id: 'a', nome: 'Ana Dias', indisponivel: [] }, { id: 'b', nome: 'Beto', indisponivel: [] }, { id: 'c', nome: 'ana  dias', indisponivel: [2] }];
    const w = await abrir(d);
    expect(w.find('[data-homonimos]').text()).toContain('Ana Dias tem 2 fichas de professor com aulas.');
    // Segunda, 1.º: a Ana dá Matemática na 7.ª A e, com a outra ficha, História na 7.ª B
    expect(w.find('[data-choques]').text()).toContain('Ana Dias está em 7.ª A – Manhã e em 7.ª B – Manhã à mesma hora (segunda, 1.º tempo).');
    expect(w.findAll('#h-vista option').map((o) => o.text())).toEqual(['7.ª A – Manhã', '7.ª B – Manhã', 'Ana Dias', 'Beto']);
    await w.find('[data-gerar]').trigger('click');
    await assentar();
    await w.find('[data-gravar]').trigger('click');
    await assentar();
    expect(w.find('[data-choques]').exists()).toBe(false);
    expect(gravado().indisponibilidades).toEqual([{ professor: 'a', dias: [2] }]);
    expect(() => RegrasHorario.exigirValido({ turmas: d.turmas, professores: d.professores, horarios: gravado().horarios, aulasAoSabado: false,
      indisponiveis: new Map([['a', new Set([2])]]) })).not.toThrow();
  });

  describe('turmas trancadas (RF130)', () => {
    const em = (w, l) => w.find(`[data-lugar="${l}"]`);
    const daTurma = (w) => w.findAll('button.aula').map((b) => `${b.attributes('data-lugar')} ${b.find('strong').text()}`);

    it('tranca-se uma turma, as aulas dela não saem do lugar ao gerar de novo, e fica gravado', async () => {
      const w = await abrir(duas());
      const antes = daTurma(w);
      await w.find('[data-trancar]').trigger('click');
      expect(w.find('[data-trancar]').text()).toBe('Destrancar');
      expect(w.find('#h-vista option').text()).toBe('7.ª A – Manhã (trancada)');
      expect(em(w, 0).attributes('disabled')).toBeDefined();
      pedidos.length = 0;
      await w.find('[data-gerar]').trigger('click');
      await assentar();
      expect(pedidos.every((p) => p.fixas[0].every(Boolean) && !p.fixas[1].some(Boolean))).toBe(true);
      expect(daTurma(w)).toEqual(antes);
      falsos.gravar.mockResolvedValue({ turmas: 2, aulas: 24, publicado: { em: '2027-01-20T10:00:00Z', actual: true } });
      await w.find('[data-gravar]').trigger('click');
      await assentar();
      expect(gravado().trancadas).toEqual(['t1']);
      expect(w.find('[data-estado]').text()).toBe('Publicado'); // a API diz que as aulas são as mesmas que se publicaram
      // Noutro dia continua trancada
      const d = duas();
      d.turmas[0].trancada = true;
      const outroDia = await abrir(d);
      expect(outroDia.find('[data-trancar]').text()).toBe('Destrancar');
      await outroDia.find('[data-trancar]').trigger('click');
      expect(em(outroDia, 0).attributes('disabled')).toBeUndefined();
    });

    it('na semana de um professor, uma aula de uma turma trancada não muda, e diz porquê', async () => {
      const d = duas();
      d.turmas[1].trancada = true;
      const w = await abrir(d);
      await w.find('#h-vista').setValue('p0');
      await em(w, 0).trigger('click');
      expect(em(w, 2).classes()).toContain('nao');
      await em(w, 2).trigger('click');
      expect(w.find('[data-mao]').text()).toContain('7.ª B – Manhã está trancada.');
    });

    it('com todas trancadas não gera e diz porquê; «Destrancar as 2 turmas» solta-as', async () => {
      const d = duas();
      for (const t of d.turmas) t.trancada = true;
      const w = await abrir(d);
      pedidos.length = 0;
      await w.find('[data-gerar]').trigger('click');
      await assentar();
      expect(pedidos).toHaveLength(0);
      expect(w.find('[data-causas]').text()).toContain('As turmas estão todas trancadas.');
      await w.find('[data-destrancar-todas]').trigger('click');
      expect(w.find('[data-causas]').exists()).toBe(false);
      expect(w.find('[data-trancar]').text()).toBe('Trancar turma');
    });
  });

  it('numa escola grande mostra o avanço, pergunta antes de sair e deixa parar com o que já está feito (RF129)', async () => {
    const trabalhadores = [];
    const verdadeiro = globalThis.Worker;
    vi.stubGlobal('Worker', class {
      terminate() { this.fim = true; }
      postMessage(p) { trabalhadores.push({ p, w: this }); }
    });
    const nomes = Array.from({ length: 24 }, (_, i) => i);
    const w = await abrir(dados({
      professores: nomes.flatMap((i) => ['a', 'b', 'c'].map((x) => ({ id: `${x}${i}`, nome: `Prof. ${x}${i}`, indisponivel: [] }))),
      turmas: nomes.map((i) => ({ id: `t${i}`, designacao: `Turma ${i}`, turno: 'manha', disciplinas: dados().turmas[0].disciplinas.map((d) => (d.professor ? { ...d, professor: `${d.professor}${i}` } : d)) })),
    }));
    expect(w.find('[data-avanco]').text()).toContain('A fazer o horário de 24 turmas.');
    expect(trabalhadores).toHaveLength(3);
    const grelha = trabalhadores[0].p.turmas.map(() => Array(66).fill(-1));
    for (const [i, feito] of [[0, 0.5], [1, 0.25], [2, 0.75]]) trabalhadores[i].w.onmessage({ data: { feito, calor: 10, grelha } });
    await assentar();
    expect(w.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('25'); // a proposta mais atrasada
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(sair()).toBe(false);
    expect(confirmar.mock.calls[0][0]).toContain('ainda está a ser feito');
    confirmar.mockRestore();
    await w.find('[data-acabar]').trigger('click');
    expect(trabalhadores.slice(0, 3).every((t) => t.w.fim)).toBe(true);
    expect(trabalhadores.slice(3).map((t) => [t.p.acabar, t.p.calor])).toEqual(Array(3).fill([true, 10]));
    const { resolver } = await import('@/dominio/horario/resolver.js');
    for (const t of trabalhadores.slice(3)) t.w.onmessage({ data: resolver({ ...t.p, partida: null, calor: 80, semente: 5 }) });
    await assentar();
    expect(w.find('[data-avanco]').exists()).toBe(false);
    expect(w.findAll('button.aula')).toHaveLength(16);
    expect(w.find('[data-gravar]').attributes('disabled')).toBeUndefined();
    vi.stubGlobal('Worker', verdadeiro);
  }, 30000);

  it('sem nada para pôr no horário, leva à Distribuição', async () => {
    const d = dados();
    d.turmas[0].disciplinas = [disciplina('ing', 'Inglês', null)];
    expect((await abrir(d)).text()).toContain('Ainda não há disciplinas com professor e carga horária');
  });
});
