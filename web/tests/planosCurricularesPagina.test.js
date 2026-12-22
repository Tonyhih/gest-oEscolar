import { describe, it, expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

// Página Configuração › Planos curriculares: sem o bloco da fonte da grelha nem o parágrafo de instruções
// (pedido do responsável, 22 dez). A fonte continua nos dados do catálogo, só não aparece.
const grelha = {
  curso: { codigo: 'c020' }, classe: '13', completo: true, totalFonte: null, nota: null, cursoDaEscola: null,
  fonte: { titulo: 'Planos dos cursos técnicos revistos e actualizados (cópia de documento do MED)', url: 'https://exemplo.ao/x', oficial: false, nota: 'Cópia no Scribd, sem data.' },
  disciplinas: [
    { codigo: 'd090', nome: 'Projecto Tecnológico', sigla: 'PT', cargaHorariaSemanal: 8, componente: 'tecnica', disciplinaDaEscola: null },
    { codigo: 'd091', nome: 'Estágio Curricular Supervisionado', sigla: 'ECS', cargaHorariaSemanal: 20, componente: 'tecnica', disciplinaDaEscola: null },
  ],
};
vi.mock('@/api/recursos/estrutura.js', () => ({
  classes: { listar: vi.fn(async () => [{ id: 'k13', codigo: '13', ramo: 'tecnico_profissional', ciclo: 'ii_ciclo', designacao: '13.ª classe – Técnico-Profissional' }]) },
  cursos: { listar: vi.fn(async () => []) },
  disciplinas: { listar: vi.fn(async () => []), criar: vi.fn() },
  planosCurriculares: { listar: vi.fn(async () => []), criar: vi.fn(), gravar: vi.fn(), apagar: vi.fn() },
}));
vi.mock('@/api/recursos/catalogo.js', () => ({
  cursosDoCatalogo: vi.fn(async () => [{ codigo: 'c020', nome: 'Técnico de Electrónica Industrial e Automação', ramo: 'tecnico_profissional',
    ciclo: 'ii_ciclo', area: 'Electricidade', comCurso: true, cursoDaEscola: null, classes: [{ classe: '13', completo: true, oficial: false }] }]),
  disciplinasDoCatalogo: vi.fn(async () => []),
  grelhaDoCatalogo: vi.fn(async () => grelha),
  gravarPlanoDoCatalogo: vi.fn(),
}));
const PlanosCurriculares = (await import('@/views/configuracao/PlanosCurriculares.vue')).default;

describe('Página Planos curriculares', () => {
  it('mostra as disciplinas do curso sem o texto da fonte nem as instruções', async () => {
    const w = mount(PlanosCurriculares);
    await flushPromises();
    await w.find('#p-classe').setValue('k13');
    await flushPromises();
    await w.find('#p-curso').setValue('cat:c020');
    await flushPromises();
    const texto = w.text();
    expect(texto).toContain('Projecto Tecnológico');
    expect(texto).toContain('Estágio Curricular Supervisionado');
    for (const fora of ['Fonte não oficial', 'Fonte oficial', 'Scribd', 'cópia de documento do MED', 'Ainda não há plano',
      'Retire uma disciplina', 'só ficam depois de', 'disciplinas-chave impedem', 'agrupa as disciplinas no certificado']) {
      expect(texto, fora).not.toContain(fora);
    }
    expect(w.find('a[href="https://exemplo.ao/x"]').exists()).toBe(false);
  });
});
