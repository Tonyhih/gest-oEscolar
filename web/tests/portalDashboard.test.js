import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { routerKey } from 'vue-router';

// Início do portal: só o dashboard (números, gráficos e ranking). O resto está nas páginas do menu.
const quadro = {
  disponivel: true, periodo: 2, trimestresComNotas: [1, 2], limiar: 15, turmas: [{ id: 't1', designacao: '7.ª A' }],
  alunos: [{ posicao: 1, media: 17, escalaMaxima: 20, disciplinas: 3, aluno: { id: 'x', nome: 'Ana Silva' }, turma: { id: 't1', designacao: '7.ª A' } }],
  proprio: { posicao: 4, total: 28, media: 13.2, mediaTurma: 12.4 }, escalaMaxima: 20,
};
vi.mock('@/api/cliente.js', async (original) => ({
  ...(await original()),
  api: { get: vi.fn(async (url) => (url.includes('quadro-honra') ? quadro : url.includes('avisos') ? { naoLidos: 0, avisos: [] } : {})), post: vi.fn() },
  descarregar: vi.fn(),
}));

const { usePortal } = await import('@/stores/portal.js');
const { useAutenticacao } = await import('@/stores/autenticacao.js');
const PortalInicioView = (await import('@/views/portal/PortalInicioView.vue')).default;

const resumo = (extra = {}) => ({
  aluno: { id: 'a1', nome: 'Graça Lukeny', numeroProcesso: 'P-1' },
  matricula: { turma: '7.ª A', turno: 'manha', anoLectivo: '2026/2027', escalaMaxima: 20, notaMinimaAprovacao: 10, directorTurma: 'Adão' },
  trimestresPublicados: [1, 2], tipo: 'notas', classeDeExame: false, situacao: null,
  disciplinas: [
    { sigla: 'LP', nome: 'Língua Portuguesa', trimestres: [12, 9, null], alvo: null },
    { sigla: 'MAT', nome: 'Matemática', trimestres: [14, 15, null], alvo: null },
  ],
  faltas: [{ sigla: 'LP', nome: 'Língua Portuguesa', trimestre: 2, justificadas: 1, injustificadas: 2, disciplinares: 0 }],
  faltasLista: [
    { id: 'f1', data: '2027-01-10', estado: 'injustificada', tipo: 'normal' },
    { id: 'f2', data: '2027-02-03', estado: 'justificada', tipo: 'normal' },
  ],
  alertasFaltas: [], proximasProvas: [],
  financas: { totais: { pago: 20000, emAtraso: 5000, pendente: 15000 }, pendentes: [], pagamentos: [] },
  escola: { nome: 'Escola Teste' },
  ...extra,
});

function montar(r, perfil = 'aluno') {
  const auth = useAutenticacao();
  auth.token = 't';
  auth.utilizador = { id: 'u1', perfil, nome: 'X', turmasDirigidas: [] };
  const portal = usePortal();
  portal.escolhido = 'a1';
  portal.resumos = { a1: r };
  return mount(PortalInicioView, { global: { stubs: { RouterLink: RouterLinkStub } } });
}

describe('Início do portal (dashboard)', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('tem os números, os quatro gráficos e o ranking com a posição do próprio aluno', async () => {
    const w = montar(resumo());
    await flushPromises();
    for (const g of ['media', 'disciplinas', 'faltas', 'propinas']) expect(w.find(`[data-grafico-${g}]`).exists(), g).toBe(true);
    expect(w.find('[data-indicador="notas"]').text()).toContain('2.º trimestre');
    const posicao = w.find('[data-posicao-turma]').text();
    expect(posicao).toContain('A minha posição na turma: 4.º de 28');
    expect(posicao).toContain('média da turma 12,4');
    expect(w.text()).toContain('Ranking da turma');
    // O que passou para as páginas do menu já não está no início
    expect(w.find('[data-quanto-preciso]').exists()).toBe(false);
    expect(w.text()).not.toContain('Avisos');
  });

  it('para o encarregado, a posição é a do educando; sem propinas visíveis, não há gráfico de propinas', async () => {
    const w = montar(resumo({ financas: null }), 'encarregado');
    await flushPromises();
    expect(w.find('[data-posicao-turma]').text()).toContain('Posição de Graça na turma: 4.º de 28');
    expect(w.find('[data-grafico-propinas]').exists()).toBe(false);
    expect(w.find('[data-indicador="propinas"]').exists()).toBe(false);
  });

  it('avaliação descritiva: sem gráficos de notas nem ranking, ficam as faltas', async () => {
    const w = montar(resumo({ tipo: 'descritiva', disciplinas: undefined, descritivas: [] }));
    await flushPromises();
    expect(w.find('[data-grafico-faltas]').exists()).toBe(true);
    expect(w.find('[data-grafico-media]').exists()).toBe(false);
    expect(w.find('[data-posicao-turma]').exists()).toBe(false);
  });
});

describe('páginas do portal no menu', () => {
  beforeEach(() => setActivePinia(createPinia()));
  const PAGINAS = ['PortalNotasView', 'PortalFaltasView', 'PortalPropinasView', 'PortalProvasView', 'PortalQuadroHonraView', 'PortalAvisosView', 'PortalEscolaView'];

  it.each(PAGINAS)('%s abre sem avisos do Vue', async (nome) => {
    const avisos = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Pagina = (await import(`@/views/portal/${nome}.vue`)).default;
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'encarregado', nome: 'X', turmasDirigidas: [] };
    const portal = usePortal();
    portal.escolhido = 'a1';
    portal.resumos = { a1: resumo({ proximasProvas: [{ data: '2027-03-01', sigla: 'MAT', prova: 'npp', disciplina: 'Matemática', nome: 'Prova do professor' }],
      alertasFaltas: [{ sigla: 'LP', nome: 'Língua Portuguesa', injustificadas: 2, limite: 3, faltam: 1 }] }) };
    const w = mount(Pagina, { global: { stubs: { RouterLink: RouterLinkStub, BloqueioAparelho: true, QuadroHonraEspecial: true },
      provide: { [routerKey]: { push: vi.fn() } } } });
    await flushPromises();
    expect(w.text().length).toBeGreaterThan(10);
    expect(avisos.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('[Vue warn]'))).toEqual([]);
    avisos.mockRestore();
  });

  it('as propinas dão a factura e a nota de crédito, dizem o que mudou, e não dão uma recusada (facturação, entrega 11)', async () => {
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'encarregado', nome: 'X', turmasDirigidas: [] };
    const portal = usePortal();
    portal.escolhido = 'a1';
    const pagamento = (id, factura) => ({ id, numeroTexto: `${id}/2027`, total: 1500, data: '2027-02-05', metodo: 'numerario', estado: 'valido', itens: [{ descricao: 'Propina de Fevereiro' }], factura });
    portal.resumos = { a1: resumo({ financas: { totais: { pendente: 0, emAtraso: 0 }, cobrancas: [], proximas: [], pagamentos: [
      pagamento('1', { id: 'f1', numero: 'FR FRA1/1', estado: 'anulado', notasCredito: [{ id: 'n1', numero: 'NC NCA1/1', estado: 'valido', total: 1500 }] }),
      pagamento('2', { id: 'f2', numero: 'FR FRA1/2', estado: 'rejeitado' }),
      pagamento('3', { id: 'f3', numero: 'FR FRA1/3', estado: 'valido', substitui: 'FR FRA1/2' })] } }) };
    const Propinas = (await import('@/views/portal/PortalPropinasView.vue')).default;
    const w = mount(Propinas, { global: { stubs: { RouterLink: RouterLinkStub } } });
    expect(w.findAll('button').map((b) => b.attributes('aria-label')).filter((t) => /em PDF/.test(t ?? ''))).toEqual(
      ['Factura FR FRA1/1 em PDF', 'Nota de crédito NC NCA1/1 em PDF', 'Factura FR FRA1/3 em PDF']);
    expect(w.findAll('[data-situacao-factura]').map((s) => s.text())).toEqual(['Anulada por uma nota de crédito.',
      expect.stringMatching(/não a aceitou/), 'Substitui a FR FRA1/2, que a AGT não aceitou.']);
  });

  it('as faltas mostram o aviso do limite; as provas, a lista', async () => {
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'aluno', nome: 'X', turmasDirigidas: [] };
    const portal = usePortal();
    portal.escolhido = 'a1';
    portal.resumos = { a1: resumo({ alertasFaltas: [{ sigla: 'LP', nome: 'Língua Portuguesa', injustificadas: 2, limite: 3, faltam: 1 }] }) };
    const Faltas = (await import('@/views/portal/PortalFaltasView.vue')).default;
    const w = mount(Faltas, { global: { stubs: { RouterLink: RouterLinkStub } } });
    expect(w.find('[data-alerta-faltas]').text()).toContain('Estás a 1 falta do limite em Língua Portuguesa');
    expect(w.findAll('[data-falta]')).toHaveLength(2);
  });
});

describe('página Notas', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('a mini pauta (tabela das notas) vem primeiro; a situação, «Quanto preciso?» e a evolução vêm por baixo', async () => {
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil: 'aluno', nome: 'X', turmasDirigidas: [] };
    const portal = usePortal();
    portal.escolhido = 'a1';
    const alvo = { estado: 'folga', precisa: 9, quando: 'no 3.º trimestre', faltam: 1 };
    const r = resumo({ situacao: { situacao: 'pendente', motivos: [] } });
    r.disciplinas = r.disciplinas.map((d) => ({ ...d, alvo }));
    portal.resumos = { a1: r };
    const Notas = (await import('@/views/portal/PortalNotasView.vue')).default;
    const w = mount(Notas, { global: { stubs: { RouterLink: RouterLinkStub } } });
    const blocos = w.find('.vstack').element.children;
    expect(blocos[0].getAttribute('aria-labelledby')).toBe('t-notas');
    const ordem = [...blocos].map((b) => b.getAttribute('aria-labelledby') ?? (b.classList.contains('alert') ? 'situacao' : '?'));
    expect(ordem.indexOf('t-notas')).toBeLessThan(ordem.indexOf('situacao'));
    expect(ordem.indexOf('situacao')).toBeLessThan(ordem.indexOf('t-quanto'));
    expect(ordem.indexOf('t-quanto')).toBeLessThan(ordem.indexOf('t-evolucao'));
  });
});

describe('mini pauta na página Notas', () => {
  beforeEach(() => setActivePinia(createPinia()));

  function montarNotas(extra = {}, perfil = 'encarregado') {
    const auth = useAutenticacao();
    auth.token = 't';
    auth.utilizador = { id: 'u1', perfil, nome: 'X', turmasDirigidas: [] };
    const portal = usePortal();
    portal.escolhido = 'a1';
    const r = resumo({ nomesProvas: ['NPP', 'NPT'], ...extra });
    r.disciplinas = [
      { sigla: 'LP', nome: 'Língua Portuguesa', trimestres: [12, 9, null], alvo: null,
        avaliacoes: [{ ac: [11, 11, null, null, null], mac: 11, npp: 13, npt: 12, mt: 12, soMac: false }, { ac: [8, 7, 9, null, null], mac: 8, npp: 10, npt: 9, mt: 9, soMac: false }, null] },
    ];
    portal.resumos = { a1: r };
    return import('@/views/portal/PortalNotasView.vue').then((m) => mount(m.default, { global: { stubs: { RouterLink: RouterLinkStub } } }));
  }

  const celulas = (tr) => [tr.find('th').text().replace(/^\d+/, ''), ...tr.findAll('td').map((td) => td.text())];

  it('é a grelha do professor: AV1–AV5, MAC, NPP, NPT e MT; abre no último trimestre publicado; «Ano» mostra os três', async () => {
    const w = await montarNotas();
    const t = w.find('[data-mini-pauta-trimestre]');
    expect(t.classes()).toEqual(expect.arrayContaining(['mini-pauta', 'grelha-cartao']));
    expect(t.findAll('thead th').map((th) => th.text())).toEqual(['Disciplina', 'AV1', 'AV2', 'AV3', 'AV4', 'AV5', 'MAC', 'NPP', 'NPT', 'MT']);
    const linha = t.find('tbody tr');
    expect(celulas(linha)).toEqual(['Língua Portuguesa', '8,0', '7,0', '9,0', '—', '—', '8,0', '10,0', '9,0', '9,0']);
    const tds = linha.findAll('td');
    expect(tds[5].classes()).toEqual(expect.arrayContaining(['calc', 'negativa']));
    expect(tds[6].classes()).toContain('prova');
    expect(tds[8].classes()).toEqual(expect.arrayContaining(['calc', 'mt', 'negativa']));
    expect(t.find('.barra').text()).toContain('1/1');
    expect(w.find('[data-boletim]').text()).toContain('2.º T');
    await w.find('#vista-1').setValue(true);
    expect(celulas(w.find('[data-mini-pauta-trimestre] tbody tr')).slice(6)).toEqual(['11,0', '13,0', '12,0', '12,0']);
    await w.find('#vista-ano').setValue(true);
    expect(w.find('[data-mini-pauta-ano]').exists()).toBe(true);
    // O ano usa o mesmo desenho: disciplina fixa com o número, Final em destaque como a MT, negativas marcadas
    const ano = w.find('[data-mini-pauta-ano]');
    expect(ano.element.closest('.mini-pauta')).not.toBeNull();
    const linhaAno = ano.find('tbody tr');
    expect(linhaAno.find('th.aluno .numero').text()).toBe('1');
    expect(linhaAno.findAll('td').map((td) => td.text()).slice(0, 3)).toEqual(['12,0', '9,0', '—']);
    expect(linhaAno.findAll('td')[1].find('.negativa').exists()).toBe(true);
    expect(ano.find('thead th.mt').text()).toBe('Final');
    expect(w.find('[data-mini-pauta-trimestre]').exists()).toBe(false);
  });

  it('no técnico, as provas chamam-se CP1 e CP2', async () => {
    const w = await montarNotas({ nomesProvas: ['CP1', 'CP2'] });
    expect(w.findAll('[data-mini-pauta-trimestre] thead th').map((th) => th.text()).slice(7, 9)).toEqual(['CP1', 'CP2']);
  });

  it('no telemóvel, um cartão por disciplina, como os cartões do professor', async () => {
    const antes = window.matchMedia;
    window.matchMedia = (q) => ({ matches: q.includes('575.98'), addEventListener() {}, removeEventListener() {} });
    try {
      const w = await montarNotas();
      const t = w.find('[data-mini-pauta-trimestre]');
      expect(t.find('table').exists()).toBe(false);
      const cartao = t.find('[data-cartao-disciplina]');
      expect(cartao.find('.cartao-nome').text()).toContain('Língua Portuguesa');
      expect(cartao.findAll('.campo-nome').map((n) => n.text())).toEqual(['AV1', 'AV2', 'AV3', 'AV4', 'AV5', 'NPP', 'NPT']);
      expect(cartao.findAll('.cartao-medias dd').map((d) => d.text())).toEqual(['8,0', '9,0']);
    } finally {
      window.matchMedia = antes;
    }
  });

  it.each([['computador', false], ['telemóvel', true]])('no %s, o aluno vê exactamente a pauta que o encarregado vê', async (_, telemovel) => {
    const antes = window.matchMedia;
    window.matchMedia = (q) => ({ matches: telemovel && q.includes('575.98'), addEventListener() {}, removeEventListener() {} });
    try {
      const pautas = async (perfil) => {
        setActivePinia(createPinia());
        const w = await montarNotas({}, perfil);
        usePortal().resumos.a1.disciplinas[0].alvo = { precisa: 9, quando: 'trimestres', faltam: 1, estado: 'folga' }; // a coluna «Preciso»
        await flushPromises();
        const html = {};
        for (const v of ['1', '2', 'ano']) {
          await w.find(`#vista-${v}`).setValue(true);
          html[v] = w.find('section[aria-labelledby="t-notas"]').html();
        }
        return html;
      };
      const encarregado = await pautas('encarregado');
      expect(encarregado['1']).toContain('Língua Portuguesa');
      expect(encarregado['1']).not.toBe(encarregado['2']);
      expect(encarregado.ano).toContain('Precisa de pelo menos 9 no 3.º trimestre.');
      expect(await pautas('aluno')).toEqual(encarregado);
    } finally {
      window.matchMedia = antes;
    }
  });
});
