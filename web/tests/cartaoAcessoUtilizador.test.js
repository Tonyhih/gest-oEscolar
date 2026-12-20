import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import CartaoAcesso from '@/components/CartaoAcesso.vue';

// Encarregado sem telemóvel: o cartão mostra o utilizador gerado e a palavra-passe, sem QR nem WhatsApp.
const acesso = {
  tipo: 'utilizador', utilizador: 'LDA-101-0007-01', palavraPasse: 'Ab3dEf7hJk', nova: false, codigo: null, expiraEm: null,
  encarregado: { id: 'e1', nome: 'Rosa Lukeny', telefone: null, telefoneNormalizado: null, contaActiva: true },
  alunos: [{ nome: 'Graça Lukeny', turma: '7.ª A' }], escola: { nome: 'Escola Teste' },
};

describe('Cartão de acesso do encarregado sem telemóvel', () => {
  it('mostra o utilizador e a palavra-passe, e não oferece WhatsApp', () => {
    const w = mount(CartaoAcesso, { props: { acesso }, global: { stubs: { Teleport: true } } });
    const dados = w.find('[data-utilizador-encarregado]').text();
    expect(dados).toContain('LDA-101-0007-01');
    expect(dados).toContain('Ab3dEf7hJk');
    expect(w.text()).toContain('Utilizador criado para Rosa Lukeny');
    expect(w.text()).not.toContain('WhatsApp');
  });

  it('ao repor, diz que é uma palavra-passe nova', () => {
    const w = mount(CartaoAcesso, { props: { acesso: { ...acesso, nova: true } }, global: { stubs: { Teleport: true } } });
    expect(w.text()).toContain('Palavra-passe nova para Rosa Lukeny');
  });
});
