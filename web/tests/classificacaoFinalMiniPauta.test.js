import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { classificacaoFinal, mediaAnual } from '@/util/avaliacao.js';

// A classificação final (CF) na mini-pauta do 3.º trimestre: na grelha do professor e na da turma. Alunos fictícios.
const rec = vi.hoisted(() => ({ grelha: vi.fn(), miniPautaPdf: vi.fn(async () => true), miniPautaFinalPdf: vi.fn(async () => true), obter: vi.fn(), eu: vi.fn() }));
const rota = vi.hoisted(() => ({ query: {} }));
const sessao = vi.hoisted(() => ({ perfil: 'director', mestre: false, pedagogica: false, utilizador: { id: 'u1' }, dirige: () => false }));
vi.mock('vue-router', () => ({ useRoute: () => rota, useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }), onBeforeRouteLeave: vi.fn() }));
vi.mock('@/stores/autenticacao.js', () => ({ useAutenticacao: () => sessao }));
vi.mock('@/api/recursos/notas.js', () => ({ notas: rec, pautas: { trimestral: vi.fn(async () => ({ disciplinas: [] })) } }));
vi.mock('@/api/recursos/turmas.js', () => ({ turmas: { obter: rec.obter, atribuicoes: vi.fn(async () => []) } }));
vi.mock('@/api/recursos/academico.js', () => ({ professores: { eu: rec.eu } }));
vi.mock('@/api/recursos/estrutura.js', () => ({ anosLectivos: { listar: vi.fn(async () => [
  { id: 'a1', activo: true, designacao: '2026/2027', trimestres: [1, 2, 3].map((numero) => ({ numero, aberto: numero === 3 })) }]) } }));
vi.mock('@/offline/fila.js', () => ({ contarFila: async () => [] }));
vi.mock('@/offline/porEnviar.js', () => ({ notasPorEnviar: (_f, _t, _d, _n, linhas) => ({ linhas }) }));
const NotasView = (await import('@/views/NotasView.vue')).default;
const LancarNotasView = (await import('@/views/LancarNotasView.vue')).default;

const COLUNAS = [...[1, 2, 3, 4, 5].map((k) => ({ nome: `AV${k}`, campo: `ac${k}`, titulo: `AV ${k}` })),
  { nome: 'NPP', campo: 'npp', titulo: 'Prova do professor' }, { nome: 'NPT', campo: 'npt', titulo: 'Prova trimestral' }];
const turma = (mais = {}) => ({ id: 't1', designacao: '7.ª A', anoLectivoId: 'a1', avaliacao: {
  escalaMaxima: 20, notaMinimaAprovacao: 10, pesosAc: [20, 20, 20, 20, 20], tecnico: false, classeDeExame: false, nomeMedia: 'MFD',
  grelhas: [1, 2, 3].map((trimestre) => ({ trimestre, soMac: false, fimDoAno: false, colunas: COLUNAS })), ...mais } });
const linha = (mais = {}) => ({ id: 'n1', matricula: 'm1', aluno: { nome: 'Ana Fictícia' }, ac: [15, null, null, null, null], mac: 15, npp: 15, npt: 15, mt: 15,
  exame: null, mts: [12, 14, 15], cap: 41 / 3, cf: null, notaFinal: 14, votos: 0, aberto: true, publicada: false, ...mais });
const global = { stubs: { RouterLink: RouterLinkStub, DatasProvas: true, MiniPautaExcel: true, RegistosPorEnviar: true } };
const cabecalho = (w) => w.findAll('thead th').map((t) => t.text());
const cf = (w) => w.find('[data-coluna="cf"]');

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  rota.query = { turma: 't1', disciplina: 'd1', trimestre: '3', sigla: 'MAT' };
  Object.assign(sessao, { perfil: 'director', mestre: false });
  rec.obter.mockResolvedValue(turma());
  rec.grelha.mockResolvedValue([linha()]);
  rec.eu.mockResolvedValue({ nome: 'Professor Fictício', turmas: [{ id: 't1', designacao: '7.ª A', avaliacao: 'numerica',
    classe: { codigo: '7', ordem: 7, designacao: '7.ª classe' }, disciplinas: [{ id: 'd1', sigla: 'MAT', nome: 'Matemática' }] }] });
});

describe('a conta', () => {
  it('a média das três MT, arredondada só no fim (9,5 → 10); sem um trimestre não há', () => {
    expect(classificacaoFinal(mediaAnual([12, 14, 15]))).toBe(14);
    expect(classificacaoFinal(mediaAnual([9, 9.5, 10]))).toBe(10);
    expect(classificacaoFinal(mediaAnual([12, null, 15]))).toBeNull();
    expect(classificacaoFinal(mediaAnual(undefined))).toBeNull();
  });
  it('nas classes de exame, CAP × 0,4 + PF × 0,6; sem a PF não há', () => {
    expect(classificacaoFinal(12, { classeDeExame: true, pf: 15 })).toBe(14);
    expect(classificacaoFinal(12, { classeDeExame: true, pf: null })).toBeNull();
    expect(classificacaoFinal(12, { classeDeExame: true, pf: Number.NaN })).toBeNull();
  });
});

describe('Notas da turma', () => {
  const abrir = async () => { const w = mount(NotasView, { props: { id: 't1', disciplina: 'd1' }, global }); await flushPromises(); return w; };

  it('no 3.º trimestre mostra a CF gravada; no 1.º não há coluna', async () => {
    let w = await abrir();
    expect(cabecalho(w)).toContain('CF');
    expect(cf(w).text()).toBe('14');
    rota.query = { trimestre: '1' };
    w = await abrir();
    expect(cabecalho(w)).not.toContain('CF');
    expect(cf(w).exists()).toBe(false);
  });

  it('com o acesso mestre, a CF acompanha as notas por gravar', async () => {
    sessao.mestre = true;
    const w = await abrir();
    expect(cf(w).text()).toBe('14');
    await w.find('input[aria-label="NPT de Ana Fictícia"]').setValue('0'); // MT 10; (12 + 14 + 10) / 3 = 12
    expect(cf(w).text()).toBe('12');
    await w.find('input[aria-label="NPT de Ana Fictícia"]').setValue('');
    expect(cf(w).text()).toBe('—');
  });

  it('no técnico chama-se MF', async () => {
    rec.obter.mockResolvedValue(turma({ tecnico: true, nomeMedia: 'MF' }));
    expect(cabecalho(await abrir())).toContain('MF');
  });

  it('na classe de exame, a prova final já gravada traz a CAP e a CF ao abrir a página', async () => {
    sessao.mestre = true;
    rec.obter.mockResolvedValue(turma({ classeDeExame: true, nomeMedia: 'CAP' }));
    rec.grelha.mockResolvedValue([linha({ exame: 15, cap: 12, notaFinal: 14, mts: [12, 12, 12] })]);
    const w = await abrir();
    const celulas = w.findAll('form').find((f) => f.text().includes('Prova final (PF)')).findAll('tbody td').map((t) => t.text());
    expect(celulas.slice(2)).toEqual(['12,0', '14']);
  });

  it('o Excel leva as MT dos três trimestres, a prova final e os votos, para a CF', async () => {
    const m = (await abrir()).findComponent({ name: 'MiniPautaExcel' }).props('modelo')();
    expect(m).toMatchObject({ trimestre: 3, classeDeExame: false, linhas: [{ mts: [12, 14, 15], exame: null, votos: 0, notaFinal: 14 }] });
    expect(m.linhas[0].ed).toEqual(['15', '', '', '', '', '15', '15']);
  });

  it('descarrega a mini-pauta final', async () => {
    const w = await abrir();
    await w.findAll('button').find((b) => b.text() === 'Mini-pauta final (PDF)').trigger('click');
    expect(rec.miniPautaFinalPdf).toHaveBeenCalledWith('t1', 'd1', 'mini-pauta-final-MAT.pdf');
  });
});

describe('Lançar notas', () => {
  const abrir = async () => { const w = mount(LancarNotasView, { global }); await flushPromises(); await flushPromises(); return w; };

  it('no 3.º trimestre mostra a CF e actualiza-a enquanto se escreve', async () => {
    const w = await abrir();
    expect(cabecalho(w).slice(-2)).toEqual(['MT', 'CF']);
    expect(cf(w).text()).toBe('14');
    await w.find('input[aria-label="Prova trimestral de Ana Fictícia"]').setValue('0');
    expect(cf(w).text()).toBe('12');
  });

  it('no 2.º trimestre não há CF', async () => {
    rota.query = { ...rota.query, trimestre: '2' };
    expect(cabecalho(await abrir()).slice(-1)).toEqual(['MT']);
  });

  it('marca a CF que inclui votos do conselho', async () => {
    rec.grelha.mockResolvedValue([linha({ votos: 2, notaFinal: 10, publicada: true, aberto: false })]);
    expect(cf(await abrir()).text()).toBe('10v');
  });
});
