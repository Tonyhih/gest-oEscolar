import { describe, it, expect } from 'vitest';
import { mount, RouterLinkStub } from '@vue/test-utils';
import SeccoesApresentacao from '@/components/entrada/SeccoesApresentacao.vue';
import EscolherPerfil from '@/components/entrada/EscolherPerfil.vue';
import AjudaAcesso from '@/components/entrada/AjudaAcesso.vue';
import { ORDEM_ENTRADA, ORDEM_PERFIS, PERFIS_ENTRADA } from '@/util/perfisEntrada.js';

// F5.6: os componentes de apresentação tirados de EntrarView.vue. A janela (JanelaModal) leva o conteúdo para o
// <body>; nos testes fica no sítio (Teleport desligado).
const global = { stubs: { RouterLink: RouterLinkStub, Teleport: true } };

describe('Secções da apresentação (F5.6)', () => {
  it('tem as secções a que o cabeçalho leva e as que aparecem ao descer', () => {
    const w = mount(SeccoesApresentacao, { global });
    expect(w.find('#perfis').exists()).toBe(true);
    expect(w.find('#funcionalidades').exists()).toBe(true);
    expect(w.find('#como-funciona').exists()).toBe(true);
    expect(w.findAll('.revelar').length).toBeGreaterThan(10);
  });

  it('um cartão por perfil, pela ordem da apresentação', () => {
    const w = mount(SeccoesApresentacao, { global });
    expect(w.findAll('.cartao-perfil h3').map((h) => h.text())).toEqual(ORDEM_PERFIS.map((c) => PERFIS_ENTRADA[c].nome));
    expect(w.findAll('.funcionalidade')).toHaveLength(8);
    expect(w.findAll('.facto')).toHaveLength(4);
    expect(w.findAll('.passos-landing li')).toHaveLength(3);
  });

  it('«Entrar como» e «Como aceder» só avisam a página, com o perfil', async () => {
    const w = mount(SeccoesApresentacao, { global });
    const cartao = w.findAll('.cartao-perfil')[1];
    await cartao.find('.btn-primary').trigger('click');
    await cartao.find('.btn-link').trigger('click');
    expect(w.emitted('entrar')).toEqual([[ORDEM_PERFIS[1]]]);
    expect(w.emitted('ajuda')).toEqual([[ORDEM_PERFIS[1]]]);
  });
});

describe('Escolher o perfil (F5.6)', () => {
  it('fechada não mostra nada; aberta tem um botão por perfil com o escolhido marcado', () => {
    expect(mount(EscolherPerfil, { props: { aberta: false }, global }).findAll('.opcao')).toHaveLength(0);
    const w = mount(EscolherPerfil, { props: { aberta: true, perfil: 'professor' }, global });
    const opcoes = w.findAll('.opcao');
    expect(opcoes).toHaveLength(ORDEM_ENTRADA.length);
    const escolhidas = opcoes.filter((o) => o.attributes('aria-pressed') === 'true');
    expect(escolhidas.map((o) => o.find('.opcao-nome').text())).toEqual(['Professor']);
  });

  it('carregar num perfil emite «escolher» com a chave', async () => {
    const w = mount(EscolherPerfil, { props: { aberta: true }, global });
    await w.findAll('.opcao')[0].trigger('click');
    expect(w.emitted('escolher')).toEqual([[ORDEM_ENTRADA[0]]]);
  });
});

describe('Como aceder (F5.6)', () => {
  it('sem perfil fica fechada', () => {
    expect(mount(AjudaAcesso, { props: { perfil: null }, global }).find('.passos').exists()).toBe(false);
  });

  it('mostra os passos do perfil, numerados', () => {
    const w = mount(AjudaAcesso, { props: { perfil: 'secretaria' }, global });
    const passos = w.findAll('.passos li');
    expect(passos).toHaveLength(PERFIS_ENTRADA.secretaria.passos.length);
    expect(passos[0].find('.numero').text()).toBe('1');
  });

  it('o encarregado tem as ligações de pedir acesso e de recuperar a palavra-passe', () => {
    const w = mount(AjudaAcesso, { props: { perfil: 'encarregado' }, global });
    expect(w.findAllComponents(RouterLinkStub).map((l) => l.props('to'))).toEqual([
      { name: 'pedir-acesso' }, { name: 'recuperar' }, { name: 'esqueci-palavra-passe' },
    ]);
  });

  it('o aluno recupera a palavra-passe como aluno', () => {
    const w = mount(AjudaAcesso, { props: { perfil: 'aluno' }, global });
    expect(w.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'recuperar', query: { quem: 'aluno' } });
  });

  it('«Entrar na minha conta» emite «entrar» com o perfil', async () => {
    const w = mount(AjudaAcesso, { props: { perfil: 'director' }, global });
    await w.find('[data-foco]').trigger('click');
    expect(w.emitted('entrar')).toEqual([['director']]);
  });
});
