import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { rotular, vRotulos } from '../src/directivas/rotulos.js';

function caixa(html) {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

describe('listas em cartões: o nome da coluna em cada célula', () => {
  it('escreve em cada célula o nome da sua coluna e marca a do título', () => {
    const el = caixa('<table><thead><tr><th>Escola</th><th>Director</th><th></th></tr></thead>'
      + '<tbody><tr><td>Escola A</td><td>Ana</td><td><button class="btn">Editar</button></td></tr></tbody></table>');
    rotular(el);
    const [escola, director, botoes] = el.querySelectorAll('td');
    expect(escola.hasAttribute('data-titulo')).toBe(true);
    expect(director.dataset.rotulo).toBe('Director');
    expect(director.hasAttribute('data-titulo')).toBe(false);
    expect(botoes.dataset.rotulo).toBe('');
  });

  it('a coluna do título pode ser outra', () => {
    const el = caixa('<table><thead><tr><th>N.º</th><th>Nome</th></tr></thead><tbody><tr><td>1</td><td>Ana</td></tr></tbody></table>');
    rotular(el, 1);
    expect(el.querySelectorAll('td')[1].hasAttribute('data-titulo')).toBe(true);
    expect(el.querySelectorAll('td')[0].dataset.rotulo).toBe('N.º');
  });

  it('uma célula de várias colunas não leva nome, nem uma coluna de botões com cabeçalho só para leitores de ecrã', () => {
    const el = caixa('<table><thead><tr><th>Disciplina</th><th>Tempos</th><th><span class="visually-hidden">Retirar</span></th></tr></thead><tbody>'
      + '<tr><td>Física</td><td>3</td><td><button class="btn">Retirar</button></td></tr><tr><td>Total</td><td colspan="2">3 tempos</td></tr></tbody></table>');
    rotular(el);
    expect(el.querySelectorAll('td')[2].dataset.rotulo).toBe('');
    expect(el.querySelector('[colspan]').hasAttribute('data-rotulo')).toBe(false);
  });

  it('mantém os papéis de tabela para os leitores de ecrã', () => {
    const el = caixa('<table><thead><tr><th>Nome</th></tr></thead><tbody><tr><td>Ana</td></tr></tbody></table>');
    rotular(el);
    expect(el.querySelector('table').getAttribute('role')).toBe('table');
    expect(el.querySelector('tbody tr').getAttribute('role')).toBe('row');
    expect(el.querySelector('td').getAttribute('role')).toBe('cell');
  });

  it('as linhas que chegam depois também ficam com nome', async () => {
    const pagina = mount({
      directives: { rotulos: vRotulos },
      props: { nomes: { type: Array, required: true } },
      template: '<div v-rotulos><table><thead><tr><th>N.º</th><th>Nome</th></tr></thead><tbody><tr v-for="(n, i) in nomes" :key="n"><td>{{ i }}</td><td>{{ n }}</td></tr></tbody></table></div>',
    }, { props: { nomes: ['Ana'] } });
    await pagina.setProps({ nomes: ['Ana', 'Bento'] });
    expect(pagina.findAll('tbody tr')[1].findAll('td')[1].attributes('data-rotulo')).toBe('Nome');
  });

  it('sem cabeçalho não faz nada', () => {
    const el = caixa('<table><tbody><tr><td>Ana</td></tr></tbody></table>');
    expect(() => rotular(el)).not.toThrow();
    expect(el.querySelector('td').hasAttribute('data-rotulo')).toBe(false);
  });
});
