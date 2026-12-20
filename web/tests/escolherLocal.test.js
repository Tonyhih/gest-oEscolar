import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import EscolherLocal from '@/components/EscolherLocal.vue';
import { localNaLista, municipiosDe, PROVINCIAS } from '@/util/angola.js';
import { escolherLogotipo, MAX_LOGOTIPO } from '@/util/logotipo.js';

/** Monta com v-model:provincia e v-model:municipio ligados às props, como numa página. */
function montar(props = {}) {
  const w = mount(EscolherLocal, {
    props: {
      provincia: '', municipio: '', ...props,
      'onUpdate:provincia': (v) => w.setProps({ provincia: v }),
      'onUpdate:municipio': (v) => w.setProps({ municipio: v }),
    },
  });
  return w;
}
const opcoes = (w, sel) => w.findAll(`${sel} option`).map((o) => o.text());

describe('Escolher a província e o município', () => {
  it('a lista tem as 21 províncias e o município depende da província', async () => {
    const w = montar({ obrigatorio: true });
    expect(opcoes(w, '#local-provincia')).toHaveLength(22); // 21 + «Escolha…»
    expect(w.find('#local-municipio').attributes('disabled')).toBeDefined();
    await w.find('#local-provincia').setValue('Huíla');
    expect(opcoes(w, '#local-municipio').slice(1)).toEqual(municipiosDe('Huíla'));
    await w.find('#local-municipio').setValue('Lubango');
    expect(w.props()).toMatchObject({ provincia: 'Huíla', municipio: 'Lubango' });
  });

  it('ao mudar de província, o município de outra província sai', async () => {
    const w = montar({ provincia: 'Huíla', municipio: 'Lubango' });
    await w.find('#local-provincia').setValue('Benguela');
    expect(w.props()).toMatchObject({ provincia: 'Benguela', municipio: '' });
  });

  it('um valor antigo fora da lista continua a aparecer até se escolher outro', () => {
    const w = montar({ provincia: 'HUILA', municipio: 'Bairro X' });
    expect(opcoes(w, '#local-provincia')[1]).toBe('HUILA (fora da lista: escolha outra)');
    expect(w.find('#local-provincia').element.value).toBe('HUILA');
  });

  it('na naturalidade, «Fora de Angola» deixa escrever à mão', async () => {
    const w = montar({ provincia: 'Lisboa', municipio: 'Lisboa', permitirOutro: true });
    expect(w.find('#local-provincia-fora').element.value).toBe('Lisboa');
    expect(w.find('input#local-municipio').element.value).toBe('Lisboa');
    await w.find('#local-provincia').setValue('Namibe');
    expect(w.props()).toMatchObject({ provincia: 'Namibe', municipio: '' });
    expect(w.find('select#local-municipio').exists()).toBe(true);
  });
});

describe('Lista oficial e logótipo (web)', () => {
  it('sabe se um local já está na lista', () => {
    expect(PROVINCIAS).toHaveLength(21);
    expect(localNaLista('Huíla', 'Lubango')).toBe(true);
    expect(localNaLista('HUILA', 'Lubango')).toBe(false);
    expect(localNaLista('Huíla', 'Lobito')).toBe(false);
  });

  it('escolhe o primeiro formato que o navegador fez e que cabe no limite', () => {
    const grande = `data:image/png;base64,${'A'.repeat(Math.ceil((MAX_LOGOTIPO + 10) * 4 / 3))}`;
    const jpeg = 'data:image/jpeg;base64,/9j/AAAA';
    // Sem WebP, o navegador devolve PNG em vez de WebP
    expect(escolherLogotipo([grande, grande, jpeg])).toBe(jpeg);
    expect(escolherLogotipo(['data:,', grande])).toBeNull();
  });
});
