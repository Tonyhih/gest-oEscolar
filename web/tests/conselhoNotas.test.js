import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { celulaDoTrimestre, colunasDoTrimestre, votoNecessario } from '@/util/conselho.js';

// Conselho de notas do director de turma (pedido do responsável, 25 dez): consulta antes, voto na coluna «Voto» no dia
// libertado, relatório em PDF no fim e a auditoria no painel do professor.
const api = vi.hoisted(() => ({
  obter: vi.fn(), listar: vi.fn(), libertar: vi.fn(), retirarLibertacao: vi.fn(), gravarVotos: vi.fn(), relatorio: vi.fn(async () => null), relatorioPdf: vi.fn(async () => true),
  resultados: vi.fn(), atribuicoes: vi.fn(async () => []), auditoria: vi.fn(), eu: vi.fn(),
}));
const sessao = vi.hoisted(() => ({ perfil: 'professor', mestre: false, utilizador: { professorId: 'p1' }, dirige: () => true }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace, push: vi.fn() }) }));
const notificar = vi.hoisted(() => vi.fn());
vi.mock('@/util/notificacoes.js', () => ({ notificar }));
vi.mock('@/stores/autenticacao.js', () => ({ useAutenticacao: () => sessao }));
vi.mock('@/api/recursos/conselho.js', () => ({ conselho: api }));
vi.mock('@/api/recursos/turmas.js', () => ({ turmas: { resultados: api.resultados, atribuicoes: api.atribuicoes } }));
vi.mock('@/api/recursos/notas.js', () => ({ notas: { miniPautaPdf: vi.fn() } }));
vi.mock('@/api/recursos/academico.js', () => ({ professores: { auditoria: api.auditoria, eu: api.eu } }));
const ConselhoView = (await import('@/views/ConselhoView.vue')).default;
const ConselhosView = (await import('@/views/ConselhosView.vue')).default;
const AuditoriaNotasView = (await import('@/views/AuditoriaNotasView.vue')).default;

const FIS = { id: 'd1', sigla: 'FIS', nome: 'Física', chave: false };
const painel = (mais = {}) => ({
  turma: { id: 't1', designacao: '8.ª A', escalaMaxima: 20, notaMinimaAprovacao: 10, classeDeExame: false, directorTurma: 'Beto Fictício' },
  estado: 'aberto', conselho: { data: '2026-12-25', presentes: [], observacoes: null, fechadoPor: null }, terceiroTrimestrePublicado: true,
  podeGerir: true, podeVotar: true, podeLibertar: false, podeReabrir: false,
  acessoMestre: { dia: '2026-12-25', libertadoPor: 'Ana Directora', libertadoEm: '2026-12-25T08:00:00Z', activo: true, hoje: '2026-12-25' },
  professores: [], disciplinas: [FIS], votos: [],
  linhas: [
    { matricula: 'm1', aluno: { nome: 'Aluno Oito' }, notas: { FIS: { calculada: 8, votos: 0, final: 8 } }, negativas: 1, situacao: 'transita', situacaoSemVotos: 'transita', motivos: [] },
    { matricula: 'm2', aluno: { nome: 'Aluna Doze' }, notas: { FIS: { calculada: 12, votos: 0, final: 12 } }, negativas: 0, situacao: 'transita', situacaoSemVotos: 'transita', motivos: [] },
  ],
  ...mais,
});
const tri = (n) => ({ mac: n, cpp: n, cp2: n, mt: n });
const linha = (matricula, nome, n, mais = {}) => ({ matricula, aluno: { nome }, avaliacoes: [1, 2, 3].map(() => [n, n, n, n, n]), trimestres: [tri(n), tri(n), tri(n)], mts: [n, n, n],
  mfd: n, exame: null, cf: null, notaCalculada: n, votos: 0, notaFinal: n, ajuste: null, ...mais });
const ajustado = { ac: [12.5, 12.5, 12.5, 12.5, 12.5], mac: 12.5, cpp: 8, cp2: 8, mt: 9.5 };
const COM_VOTO = { votos: 2, notaFinal: 10, ajuste: { acrescimo: 4.5, mfd: 9.5, cf: null, trimestres: [ajustado, ajustado, ajustado] } };
const pauta = (...linhas) => ({ disciplina: FIS, classeDeExame: false, tecnico: false, nomeMedia: 'MFD', notaMinimaAprovacao: 10, linhas });

const global = { stubs: { RouterLink: RouterLinkStub, Teleport: true } };
async function abrirConselho(dados = painel()) {
  api.obter.mockResolvedValue(dados);
  const w = mount(ConselhoView, { props: { id: 't1' }, global });
  await flushPromises();
  return w;
}
async function abrirMini(w) { await w.find('#tab-mini').trigger('click'); await flushPromises(); }
const ligacao = (w, texto) => w.findAllComponents(RouterLinkStub).find((l) => l.text() === texto);
const botao = (w, texto) => w.findAll('button').find((b) => b.text() === texto);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(sessao, { perfil: 'professor', mestre: false });
  api.resultados.mockResolvedValue(pauta(linha('m1', 'Aluno Oito', 8), linha('m2', 'Aluna Doze', 12)));
});

describe('o voto e as colunas', () => {
  it('o voto é o que falta para a nota mínima; uma positiva ou sem média não se vota', () => {
    expect([8, 9, 10, 14, null].map((n) => votoNecessario(n, 10))).toEqual([2, 1, 0, 0, 0]);
    expect(votoNecessario(3, 5)).toBe(2);
  });

  it('as colunas do trimestre: NPP e NPT no geral, CP1 e CP2 no técnico, só MAC no 3.º das classes de exame', () => {
    const nomes = (p, k) => colunasDoTrimestre(p, k).map((c) => c.nome).slice(5);
    expect(nomes({}, 0)).toEqual(['MAC', 'NPP', 'NPT', 'MT']);
    expect(nomes({ tecnico: true, classeDeExame: true }, 2)).toEqual(['MAC', 'CP1', 'CP2', 'MT']);
    expect(nomes({ classeDeExame: true }, 2)).toEqual(['MAC', 'MT']);
  });

  it('a nota do professor fica sempre; a do voto só aparece onde mudou (as provas não mudam)', () => {
    const l = linha('m1', 'Aluno Oito', 8, COM_VOTO);
    expect(celulaDoTrimestre(l, 0, 'av1')).toEqual({ nota: 8, comVoto: 12.5 });
    expect(celulaDoTrimestre(l, 0, 'cpp')).toEqual({ nota: 8, comVoto: null });
    expect(celulaDoTrimestre({ ...l, trimestres: [null, null, null], avaliacoes: null, ajuste: null }, 1, 'av1')).toEqual({ nota: null, comVoto: null });
  });
});

describe('Conselho de notas do director de turma', () => {
  it('antes de o acesso ser libertado: vê as mini-pautas, sem votar nem editar', async () => {
    const w = await abrirConselho(painel({ podeVotar: false, acessoMestre: { dia: null, activo: false, hoje: '2026-12-25' } }));
    expect(w.find('[data-acesso-dt]').text()).toContain('Só para consulta.');
    await abrirMini(w);
    expect(w.find('table.grelha').text()).toContain('Aluno Oito');
    expect(w.findAll('button').some((b) => b.text().startsWith('Votar'))).toBe(false);
    expect(ligacao(w, 'Editar notas')).toBeUndefined();
  });

  it('com o acesso libertado hoje: a coluna Voto mostra o que falta e «Editar notas» abre a mini-pauta da disciplina', async () => {
    const w = await abrirConselho();
    expect(w.find('[data-acesso-dt]').text()).toContain('Acesso mestre activo hoje.');
    await abrirMini(w);
    expect(w.findAll('table.grelha thead th').map((t) => t.text())).toEqual(['Aluno', 'AV1', 'AV2', 'AV3', 'AV4', 'AV5', 'MAC', 'NPP', 'NPT', 'MT', 'MFD', 'Média final', 'Voto', 'Final']);
    expect(w.findAll('table.grelha button').map((b) => b.text())).toEqual(['Votar +2']);
    expect(ligacao(w, 'Editar notas').props('to')).toMatchObject({ name: 'notas', params: { id: 't1', disciplina: 'd1' } });
  });

  it('votar: o valor não se escreve; grava 2 e a mini-pauta mostra a nota do professor e a do voto', async () => {
    const w = await abrirConselho();
    await abrirMini(w);
    await w.find('table.grelha button').trigger('click');
    const janela = w.find('[role=dialog]');
    expect(janela.findAll('dd').map((d) => d.text())).toEqual(['8', '2', '10']);
    expect(janela.find('input[type=number]').exists()).toBe(false);
    api.gravarVotos.mockResolvedValue(painel({ votos: [{ matricula: 'm1', disciplina: 'd1', valores: 2, acrescimo: 4.5 }] }));
    api.resultados.mockResolvedValue(pauta(linha('m1', 'Aluno Oito', 8, COM_VOTO), linha('m2', 'Aluna Doze', 12)));
    await janela.find('form').trigger('submit');
    await flushPromises();
    expect(api.gravarVotos).toHaveBeenCalledWith('t1', [{ matricula: 'm1', disciplina: 'd1', valores: 2 }]);
    expect(w.find('[role=dialog]').exists()).toBe(false);
    const celulas = w.findAll('table.grelha tbody tr')[0].findAll('td').map((t) => t.text().replace(/\s+/g, ' '));
    expect(celulas[0]).toContain('8,0');
    expect(celulas[0]).toContain('12,5');
    expect(celulas[6]).toBe('8,0');
    expect(celulas.slice(-2)).toEqual(['+2', '10']);
    expect(notificar).toHaveBeenCalledWith('Voto registado: FIS de Aluno Oito passa de 8 a 10.');
  });

  it('retirar o voto grava 0; um erro da API aparece na janela, que fica aberta', async () => {
    api.resultados.mockResolvedValue(pauta(linha('m1', 'Aluno Oito', 8, COM_VOTO)));
    const w = await abrirConselho();
    await abrirMini(w);
    await w.find('table.grelha button').trigger('click');
    api.gravarVotos.mockRejectedValue(new Error('A acta está fechada.'));
    await botao(w, 'Retirar o voto').trigger('click');
    await flushPromises();
    expect(api.gravarVotos).toHaveBeenCalledWith('t1', [{ matricula: 'm1', disciplina: 'd1', valores: 0 }]);
    expect(w.find('[role=dialog] [role=alert]').text()).toBe('A acta está fechada.');
  });

  it('depois do conselho: baixa o relatório em PDF e já não vota', async () => {
    const w = await abrirConselho(painel({ estado: 'fechado', podeVotar: false, conselho: { data: '2026-12-25', presentes: [], fechadoPor: 'Beto Fictício' } }));
    expect(w.find('[data-acesso-dt]').exists()).toBe(false);
    await botao(w, 'Baixar relatório (PDF)').trigger('click');
    expect(api.relatorioPdf).toHaveBeenCalledWith('t1', expect.stringMatching(/\.pdf$/), { formato: 'pdf' });
  });
});

describe('a direcção pedagógica liberta o acesso', () => {
  it('no conselho da turma: liberta para o dia escolhido e retira', async () => {
    sessao.perfil = 'subdirector_pedagogico';
    const w = await abrirConselho(painel({ podeLibertar: true, acessoMestre: { dia: null, activo: false, hoje: '2026-12-25' } }));
    await w.find('#acesso-dia').setValue('2026-12-27');
    api.libertar.mockResolvedValue(painel({ podeLibertar: true, acessoMestre: { dia: '2026-12-27', libertadoPor: 'Ana', libertadoEm: '2026-12-25T08:00:00Z', activo: false, hoje: '2026-12-25' } }));
    await w.find('section[aria-labelledby=acesso-dt] form').trigger('submit');
    await flushPromises();
    expect(api.libertar).toHaveBeenCalledWith('t1', { dia: '2026-12-27' });
    expect(w.find('section[aria-labelledby=acesso-dt]').text()).toContain('Libertado para 27/12/2026');
    api.retirarLibertacao.mockResolvedValue(painel({ podeLibertar: true, acessoMestre: { dia: null, activo: false, hoje: '2026-12-25' } }));
    await botao(w, 'Retirar').trigger('click');
    expect(api.retirarLibertacao).toHaveBeenCalledWith('t1');
  });

  const t = (id, mais = {}) => ({ id, designacao: `Turma ${id}`, directorTurma: 'Beto', terceiroTrimestrePublicado: true, estado: 'por_abrir', data: null, votos: 0, acessoMestre: { dia: null, activo: false }, ...mais });

  it('no menu, todas as turmas: «Libertar hoje» só com o 3.º trimestre publicado e a acta por fechar', async () => {
    api.listar.mockResolvedValue({ podeLibertar: true, hoje: '2026-12-25', turmas: [t('1'), t('2', { terceiroTrimestrePublicado: false }), t('3', { estado: 'fechado' }), t('4', { acessoMestre: { dia: '2026-12-25', activo: true } })] });
    const w = mount(ConselhosView, { global });
    await flushPromises();
    expect(w.findAll('tbody tr').map((l) => l.findAll('button').length)).toEqual([1, 0, 0, 0]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.libertar.mockResolvedValue({});
    await w.find('tbody button').trigger('click');
    await flushPromises();
    expect(api.libertar).toHaveBeenCalledWith('1', {});
    expect(replace).not.toHaveBeenCalled();
  });

  it('o director de turma com uma só turma vai logo para ela; com duas, escolhe', async () => {
    api.listar.mockResolvedValue({ podeLibertar: false, hoje: '2026-12-25', turmas: [t('1')] });
    mount(ConselhosView, { global });
    await flushPromises();
    expect(replace).toHaveBeenCalledWith({ name: 'conselho', params: { id: '1' } });
    replace.mockClear();
    api.listar.mockResolvedValue({ podeLibertar: false, hoje: '2026-12-25', turmas: [t('1'), t('2')] });
    const w = mount(ConselhosView, { global });
    await flushPromises();
    expect(replace).not.toHaveBeenCalled();
    expect(w.findAll('tbody tr')).toHaveLength(2);
    expect(w.findAll('tbody button')).toHaveLength(0);
  });
});

describe('Auditoria no painel do professor', () => {
  const registo = (mais) => ({ id: '1', data: '2026-12-25T10:00:00Z', utilizador: 'Beto Fictício', proprio: false, accao: 'lancar_conselho', justificacao: 'Decisão do conselho de notas',
    turma: { id: 't1', designacao: '8.ª A' }, disciplina: { id: 'd1', sigla: 'FIS', nome: 'Física' }, trimestre: 3, alunosGravados: null, alteracoes: [], ...mais });
  it('mostra quem mudou, porquê e cada nota antes e depois; filtra por turma', async () => {
    api.eu.mockResolvedValue({ turmas: [{ id: 't1', designacao: '8.ª A', disciplinas: [FIS] }] });
    api.auditoria.mockResolvedValue({ total: 2, pagina: 1, limite: 20, dados: [
      registo({ alteracoes: [{ aluno: 'Aluno Oito', nota: 'AV1', de: 8, para: 9 }] }),
      registo({ id: '2', accao: 'votar', trimestre: null, justificacao: null, alteracoes: [{ aluno: 'Aluno Oito', nota: 'Voto', de: 0, para: 2, notaCalculada: 8, acrescimo: 4.5 }] })] });
    const w = mount(AuditoriaNotasView, { global });
    await flushPromises();
    const [edicao, voto] = w.findAll('article').map((a) => a.text().replace(/\s+/g, ' '));
    expect(edicao).toContain('por Beto Fictício');
    expect(edicao).toContain('Decisão do conselho de notas');
    expect(edicao).toMatch(/AV1: 8,0 → 9,0/);
    expect(voto).toContain('Voto +2');
    expect(voto).toContain('média 8 → 10');
    await w.find('#an-turma').setValue('t1');
    await flushPromises();
    expect(api.auditoria).toHaveBeenLastCalledWith({ turma: 't1', disciplina: undefined, pagina: 1 });
  });
});
