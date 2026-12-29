import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reactive } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';

// Página «Alunos»: escolher os alunos pela turma, em todos os perfis que têm a página (pedido do responsável, 24 dez).
const TURMAS = [{ id: 't7', designacao: '7.ª A – Manhã' }, { id: 't10', designacao: '10.ª A – Tarde' }];
const ALUNOS = [
  { id: 'a1', nome: 'Abel Cardoso', numeroProcesso: 'HLA-0041', turma: '7.ª A', turmaId: 't7', estado: 'activo' },
  { id: 'a2', nome: 'Adelaide Neto', numeroProcesso: 'HLA-0081', turma: '10.ª A', turmaId: 't10', estado: 'activo' },
];
const responder = async ({ turma, pesquisa, pagina, limite }) => {
  const dados = ALUNOS.filter((a) => (!turma || a.turmaId === turma) && (!pesquisa || a.nome.includes(pesquisa)));
  return { dados, total: dados.length, pagina, limite };
};
const listarAlunos = vi.fn(responder);
const listarTurmas = vi.fn(async () => TURMAS);
const rota = reactive({ name: 'alunos', query: {} });
const replace = vi.fn(async ({ query }) => { rota.query = query; });
let perfil = 'secretaria';
let sair;
vi.mock('vue-router', () => ({ useRoute: () => rota, useRouter: () => ({ replace, push: vi.fn() }), onBeforeRouteLeave: (guarda) => { sair = guarda; } }));
vi.mock('@/stores/autenticacao.js', () => ({ useAutenticacao: () => ({ temPerfil: (...p) => p.includes(perfil) }) }));
vi.mock('@/api/recursos/alunos.js', () => ({ alunos: { listar: listarAlunos, criar: vi.fn() } }));
vi.mock('@/api/recursos/turmas.js', () => ({ turmas: { listar: listarTurmas } }));
const AlunosView = (await import('@/views/AlunosView.vue')).default;

const abrir = async () => {
  const w = mount(AlunosView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } });
  await flushPromises();
  return w;
};
const nomes = (w) => w.findAll('.list-group-item strong').map((e) => e.text());

beforeEach(() => {
  vi.useRealTimers();
  listarAlunos.mockReset().mockImplementation(responder);
  replace.mockClear();
  rota.name = 'alunos'; rota.query = {};
  perfil = 'secretaria';
});

describe('filtro por turma na página Alunos', () => {
  for (const p of ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador']) {
    it(`${p}: começa com todas as turmas e mostra só os alunos da turma escolhida`, async () => {
      perfil = p;
      const w = await abrir();
      expect(w.findAll('#filtro-turma option').map((o) => o.text())).toEqual(['Todas as turmas', '7.ª A – Manhã', '10.ª A – Tarde']);
      expect(nomes(w)).toEqual(['Abel Cardoso', 'Adelaide Neto']);
      await w.find('#filtro-turma').setValue('t10');
      await flushPromises();
      expect(nomes(w)).toEqual(['Adelaide Neto']);
      expect(rota.query).toEqual({ turma: 't10' });
      await w.find('#filtro-turma').setValue('');
      await flushPromises();
      expect(nomes(w)).toHaveLength(2);
      expect(rota.query).toEqual({});
    });
  }

  it('junta-se à pesquisa e explica quando não há resultados', async () => {
    const w = await abrir();
    await w.find('#filtro-turma').setValue('t7');
    await flushPromises();
    vi.useFakeTimers();
    await w.find('#pesquisa').setValue('Adelaide');
    await vi.advanceTimersByTimeAsync(350);
    vi.useRealTimers();
    await flushPromises();
    expect(listarAlunos).toHaveBeenLastCalledWith({ pesquisa: 'Adelaide', turma: 't7', pagina: 1, limite: 20 });
    expect(w.text()).toContain('Nenhum aluno desta turma corresponde à pesquisa.');
    expect(rota.query).toEqual({ pesquisa: 'Adelaide', turma: 't7' });
  });

  it('abrir um aluno logo depois de escrever: a pesquisa em espera não anula a abertura da ficha', async () => {
    const w = await abrir();
    const pedidos = listarAlunos.mock.calls.length;
    vi.useFakeTimers();
    await w.find('#pesquisa').setValue('Abel');
    await vi.advanceTimersByTimeAsync(100);
    expect(sair()).not.toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    vi.useRealTimers();
    expect(replace).not.toHaveBeenCalled();
    expect(listarAlunos).toHaveBeenCalledTimes(pedidos);
  });

  it('ao voltar da ficha, o endereço traz a turma e a lista abre logo filtrada', async () => {
    rota.query = { turma: 't7' };
    const w = await abrir();
    expect(w.find('#filtro-turma').element.value).toBe('t7');
    expect(nomes(w)).toEqual(['Abel Cardoso']);
  });

  it('a pesquisa rápida do menu procura em todas as turmas', async () => {
    rota.query = { turma: 't7' };
    const w = await abrir();
    rota.query = { pesquisa: 'Adelaide' };
    await flushPromises();
    expect(w.find('#filtro-turma').element.value).toBe('');
    expect(nomes(w)).toEqual(['Adelaide Neto']);
  });

  it('uma turma que já não existe volta a «Todas as turmas»', async () => {
    rota.query = { turma: 'antiga' };
    const w = await abrir();
    expect(w.find('#filtro-turma').element.value).toBe('');
    expect(nomes(w)).toHaveLength(2);
  });

  it('numa rede lenta, a resposta atrasada de outra turma não aparece por cima da escolhida', async () => {
    const w = await abrir();
    let soltar;
    listarAlunos.mockImplementationOnce((q) => new Promise((r) => { soltar = () => r(responder(q)); }));
    await w.find('#filtro-turma').setValue('t7');
    await w.find('#filtro-turma').setValue('t10');
    await flushPromises();
    soltar();
    await flushPromises();
    expect(nomes(w)).toEqual(['Adelaide Neto']);
  });
});
