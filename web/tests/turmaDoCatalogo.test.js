import { describe, it, expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

// Nova turma: escolhe-se o curso (ou nível) e a classe do catálogo; a API cria a classe, o curso e o plano que
// faltam e a turma é criada com eles (pedido do responsável, 23 dez).
const preparar = vi.fn(async () => ({ classe: 'k12', curso: 'cur-enf', criado: { classe: false, curso: true, plano: true } }));
const criarTurma = vi.fn(async () => ({ id: 't1' }));
const notificar = vi.fn();
vi.mock('@/util/notificacoes.js', () => ({ notificar }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/stores/autenticacao.js', () => ({
  useAutenticacao: () => ({ perfil: 'director', temPerfil: (...p) => p.includes('director'), dirige: () => false }),
}));
vi.mock('@/api/recursos/estrutura.js', () => ({
  anosLectivos: { listar: vi.fn(async () => [{ id: 'ano1', designacao: '2026/2027', activo: true }]) },
  classes: { listar: vi.fn(async () => []) },
  cursos: { listar: vi.fn(async () => []) },
}));
vi.mock('@/api/recursos/academico.js', () => ({ professores: { listar: vi.fn(async () => []) } }));
vi.mock('@/api/recursos/escola.js', () => ({ escola: { obter: vi.fn(async () => ({})) } }));
vi.mock('@/api/recursos/turmas.js', () => ({ turmas: { listar: vi.fn(async () => []), criar: criarTurma, apagar: vi.fn(), actualizar: vi.fn() } }));
vi.mock('@/api/recursos/catalogo.js', () => ({
  cursosDoCatalogo: vi.fn(async () => [
    { codigo: 'c045', nome: 'Técnico de Enfermagem', area: 'Saúde', classes: [{ classe: '10' }, { classe: '12' }] },
    { codigo: 'c049', nome: 'Classe de Iniciação (Educação Pré-Escolar)', area: 'Educação Pré-Escolar', classes: [{ classe: 'INI' }] },
  ]),
  prepararTurmaDoCatalogo: preparar,
}));
const TurmasView = (await import('@/views/TurmasView.vue')).default;

describe('Nova turma a partir do catálogo', () => {
  it('pede só o curso e a classe e cria a turma com a classe e o curso que a API preparou', async () => {
    const w = mount(TurmasView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    await w.find('button.btn-primary.btn-sm').trigger('click');
    expect(w.find('#t-classe').exists()).toBe(false);
    const opcoes = w.findAll('#t-cat-curso optgroup').map((g) => g.attributes('label'));
    expect(opcoes).toEqual(['Saúde', 'Educação Pré-Escolar']);
    await w.find('#t-cat-curso').setValue('c045');
    await flushPromises();
    expect(w.findAll('#t-cat-classe option').map((o) => o.text())).toEqual(['—', '10.ª classe', '12.ª classe']);
    await w.find('#t-cat-classe').setValue('12');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(preparar).toHaveBeenCalledWith({ catalogoCurso: 'c045', classe: '12' });
    expect(criarTurma).toHaveBeenCalledWith(expect.objectContaining({ anoLectivo: 'ano1', classe: 'k12', curso: 'cur-enf', nome: 'A' }));
    expect(notificar).toHaveBeenCalledWith('Turma criada, com o plano curricular e as disciplinas do catálogo.');
  });

  it('com um só nível escolhe logo a classe e deixa voltar ao modo antigo', async () => {
    const w = mount(TurmasView, { global: { stubs: { RouterLink: true } } });
    await flushPromises();
    await w.find('button.btn-primary.btn-sm').trigger('click');
    await w.find('#t-cat-curso').setValue('c049');
    await flushPromises();
    expect(w.find('#t-cat-classe').element.value).toBe('INI');
    await w.find('[data-modo-turma]').trigger('click');
    expect(w.find('#t-classe').exists()).toBe(true);
    expect(w.find('#t-cat-curso').exists()).toBe(false);
  });
});
