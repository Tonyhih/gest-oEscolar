import { describe, it, expect } from 'vitest';
import { mount, RouterLinkStub } from '@vue/test-utils';
import MenuLateral from '@/components/MenuLateral.vue';
import CartaoUtilizador from '@/components/CartaoUtilizador.vue';

// F5.6: os dois componentes de apresentação tirados de App.vue (o menu lateral e o cartão do utilizador).
const global = { stubs: { RouterLink: RouterLinkStub } };
const GRUPOS = [
  { itens: [{ nome: 'inicio', texto: 'Início' }] },
  { titulo: 'Escola', itens: [{ nome: 'mestre', texto: 'Acesso mestre' }, { nome: 'acessos-portal', texto: 'Pedidos de acesso' }] },
  { titulo: 'Portal', itens: [{ nome: 'portal-avisos', texto: 'Avisos' }] },
];

describe('Menu lateral (F5.6)', () => {
  it('mostra os grupos com os títulos e uma ligação por item', () => {
    const w = mount(MenuLateral, { props: { grupos: GRUPOS }, global });
    expect(w.findAll('.menu-grupo-titulo').map((t) => t.text())).toEqual(['Escola', 'Portal']);
    const ligacoes = w.findAllComponents(RouterLinkStub);
    expect(ligacoes.map((l) => l.props('to'))).toEqual([{ name: 'inicio' }, { name: 'mestre' }, { name: 'acessos-portal' }, { name: 'portal-avisos' }]);
    expect(w.find('#grupo-mestre').exists()).toBe(true);
    expect(w.find('ul[aria-labelledby="grupo-mestre"]').exists()).toBe(true);
  });

  it('sem números nem acesso mestre, não mostra marcas', () => {
    const w = mount(MenuLateral, { props: { grupos: GRUPOS }, global });
    expect(w.findAll('.badge')).toHaveLength(0);
  });

  it('marca o acesso mestre activo, os pedidos por tratar e os avisos por ler', () => {
    const w = mount(MenuLateral, { props: { grupos: GRUPOS, mestre: true, pedidosAcesso: 3, avisosPorLer: 2 }, global });
    const marcas = w.findAll('.badge');
    expect(marcas.map((m) => m.text())).toEqual(['Activo', '3', '2']);
    expect(marcas[1].attributes('aria-label')).toBe('3 por tratar');
    expect(marcas[2].attributes('aria-label')).toBe('2 por ler');
  });

  it('passos numerados (o número fica fora do nome acessível) e só o item activo marcado', () => {
    const grupos = [{ titulo: 'Criar uma turma', itens: [
      { id: 'passo-ano', nome: 'configuracao', query: { separador: 'anos' }, texto: 'Ano lectivo', passo: 1 },
      { id: 'passo-turma', nome: 'configuracao', query: { separador: 'turmas' }, texto: 'Turmas', passo: 2 },
    ] }];
    const w = mount(MenuLateral, { props: { grupos, activo: 'passo-turma' }, global });
    expect(w.findAll('.menu-passo').map((n) => [n.text(), n.attributes('aria-hidden')])).toEqual([['1', 'true'], ['2', 'true']]);
    expect(w.findAllComponents(RouterLinkStub).map((l) => l.props('to')))
      .toEqual([{ name: 'configuracao', query: { separador: 'anos' } }, { name: 'configuracao', query: { separador: 'turmas' } }]);
    const ligacoes = w.findAll('a.menu-ligacao');
    expect(ligacoes.map((a) => a.classes('activa'))).toEqual([false, true]);
    expect(ligacoes[1].attributes('aria-current')).toBe('page');
    expect(ligacoes[0].attributes('aria-current')).toBeUndefined();
    expect(w.find('#grupo-passo-ano').exists()).toBe(true);
  });
});

describe('Cartão do utilizador (F5.6)', () => {
  it('mostra as iniciais, o nome e o perfil, com a ligação ao perfil', () => {
    const w = mount(CartaoUtilizador, { props: { nome: 'Ana Maria Costa', perfil: 'Directora' }, global });
    expect(w.find('.avatar').text()).toBe('AM');
    expect(w.find('.utilizador-texto').text()).toContain('Ana Maria Costa');
    expect(w.find('.utilizador-texto').text()).toContain('Directora');
    expect(w.findAllComponents(RouterLinkStub)[0].props('to')).toEqual({ name: 'perfil' });
  });

  it('o botão «Palavra-passe» só aparece quando a palavra-passe não é gerida pela escola', () => {
    const comBotao = mount(CartaoUtilizador, { props: { nome: 'Rui' }, global });
    expect(comBotao.findAllComponents(RouterLinkStub).map((l) => l.props('to'))).toContainEqual({ name: 'trocar-palavra-passe' });
    const semBotao = mount(CartaoUtilizador, { props: { nome: 'Rui', senhaGerida: true }, global });
    expect(semBotao.findAllComponents(RouterLinkStub)).toHaveLength(1);
  });

  it('«Sair» só avisa App.vue, que é quem sai', async () => {
    const w = mount(CartaoUtilizador, { props: { nome: 'Rui' }, global });
    await w.find('button').trigger('click');
    expect(w.emitted('sair')).toHaveLength(1);
  });

  it('sem nome, o círculo fica vazio', () => {
    expect(mount(CartaoUtilizador, { props: {} , global }).find('.avatar').text()).toBe('');
  });
});
