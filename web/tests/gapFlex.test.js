// @vitest-environment node
// Alternativa ao «gap» em flex (Chrome 64–83, iOS 12 a 14.0): as regras geradas no build (gap-flex.js).
import { describe, it, expect } from 'vitest';
import postcss from 'postcss';
import { gapFlexPostcss } from '../gap-flex.js';

const gerar = async (css, from = '/app/src/x.vue') => (await postcss([gapFlexPostcss()]).process(css, { from })).css.replace(/\s+/g, ' ').replace(/; }/g, ' }');

describe('regras sem gap em flex', () => {
  it('uma linha: os filhos a seguir ao primeiro levam a margem à esquerda', async () => {
    const css = await gerar('.botoes { display: flex; gap: .5rem; }');
    expect(css).toContain('.sem-gap-flex .botoes > * + * { margin-left: .5rem; --gap-pai: .5rem }');
    expect(css).toContain('--gap-flex-coluna: .5rem');
  });

  it('em coluna: a margem vai para cima', async () => {
    const css = await gerar('.lista { display: flex; flex-direction: column; gap: 1rem; }');
    expect(css).toContain('.sem-gap-flex .lista > * + * { margin-top: 1rem; --gap-pai-topo: 1rem }');
    expect(css).not.toContain('margin-left: 1rem');
  });

  it('várias linhas: todos os filhos levam a margem, compensada no próprio elemento (somando a do pai)', async () => {
    const css = await gerar('.etiquetas { display: flex; flex-wrap: wrap; gap: .25rem 1rem; }');
    expect(css).toContain('.sem-gap-flex.sem-gap-flex.sem-gap-flex .etiquetas { margin-left: calc(var(--gap-pai, 0px) - 1rem); margin-top: calc(var(--gap-pai-topo, 0px) - .25rem) }');
    expect(css).toContain('.sem-gap-flex .etiquetas > * { margin-left: 1rem; margin-top: .25rem; --gap-pai: 1rem; --gap-pai-topo: .25rem }');
  });

  it('com caixa visível (fundo ou borda), sem compensação: a caixa não se desloca', async () => {
    const css = await gerar('.cartao { display: flex; flex-wrap: wrap; gap: .5rem; border: 1px solid #ccc; }');
    expect(css).not.toContain('calc(var(--gap-pai, 0px) - .5rem)');
    expect(css).toContain('.sem-gap-flex .cartao > * + * { margin-left: .5rem; --gap-pai: .5rem }');
    expect(css).toContain('.sem-gap-flex .cartao > * { margin-top: .5rem; --gap-pai-topo: .5rem }');
  });

  it('um @media que muda a direcção põe a margem do outro eixo a 0', async () => {
    const css = await gerar('.d { display: flex; gap: .75rem; } @media (max-width: 991px) { .d { flex-direction: column; gap: .5rem; } }');
    expect(css).toContain('.sem-gap-flex .d > * + * { margin-left: .75rem; --gap-pai: .75rem }');
    expect(css).toMatch(/@media \(max-width: 991px\) \{ .* \.sem-gap-flex \.d > \* \+ \* \{ margin-left: 0; --gap-pai: 0px; margin-top: \.5rem; --gap-pai-topo: \.5rem \}/);
  });

  it('display: none num @media não desfaz as margens (outro selector pode voltar a mostrar o elemento)', async () => {
    const css = await gerar('.m { display: flex; flex-direction: column; gap: 1.5rem; } @media (max-width: 991px) { .m { display: none; } .aberto .m { display: flex; } }');
    expect(css).not.toContain('margin-top: 0');
  });

  it('o gap sem display (o flex vem das classes do Bootstrap) vale com d-flex, hstack, vstack…', async () => {
    const css = await gerar('.nav { gap: .25rem; }');
    expect(css).toContain('.sem-gap-flex .nav.d-flex > * + *');
    expect(css).toContain('.sem-gap-flex .nav.d-lg-flex > * + *');
    expect(css).toContain('.sem-gap-flex .nav.vstack > * + *');
  });

  it('a margem própria de um filho (margin-top: auto) vence a do gap', async () => {
    const css = await gerar('.cartao-utilizador { margin-top: auto; padding: 1rem; }');
    expect(css).toContain('.sem-gap-flex.sem-gap-flex.sem-gap-flex .cartao-utilizador { margin-top: auto }');
    expect(await gerar('.x { margin: 0; }')).not.toContain('sem-gap-flex');
  });

  it('o grid e o CSS do Bootstrap ficam de fora (as classes do Bootstrap estão em src/gapFlex.css)', async () => {
    expect(await gerar('.g { display: grid; gap: 1rem; }')).not.toContain('margin-left');
    expect(await gerar('.d-flex { display: flex; } .gap-2 { gap: .5rem; }', '/app/node_modules/bootstrap/dist/css/bootstrap.css')).not.toContain('sem-gap-flex');
  });
});
