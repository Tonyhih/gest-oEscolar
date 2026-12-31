import { describe, it, expect } from 'vitest';
import { CoresDisciplinas, PALETA } from '../../src/dominio/horario/index.js';

const ICICLO = ['Língua Portuguesa', 'Língua Estrangeira (Inglês ou Francês)', 'Matemática', 'Biologia', 'Física', 'Química', 'Geografia', 'História',
  'Educação Física', 'Educação Moral e Cívica', 'Educação Visual e Plástica', 'Educação Laboral'];
const plano = (id, nomes) => nomes.map((nome) => ({ nome, plano: id }));
const nomeDaCor = (c) => PALETA.find((p) => p.fundo === c.fundo).nome;

describe('CoresDisciplinas (RF125)', () => {
  it('azul para Língua Portuguesa, verde para Matemática, e as doze do I Ciclo todas diferentes', () => {
    const cores = new CoresDisciplinas(plano('7', ICICLO));
    expect(nomeDaCor(cores.de('Língua Portuguesa'))).toBe('azul');
    expect(nomeDaCor(cores.de('matematica'))).toBe('verde');
    expect(new Set(ICICLO.map((n) => cores.de(n).fundo)).size).toBe(12);
    expect(cores.de('Astronomia')).toBeUndefined();
  });

  it('um curso com dezasseis disciplinas não repete nenhuma cor, e não muda as de sempre', () => {
    const curso = ['Língua Portuguesa', 'Matemática', 'Matemática Financeira', ...Array.from({ length: 13 }, (_, i) => `Disciplina técnica ${i}`)];
    const cores = new CoresDisciplinas([...plano('10', curso), ...plano('7', ICICLO)]);
    expect(new Set(curso.map((n) => cores.de(n).fundo)).size).toBe(16);
    expect(['Língua Portuguesa', 'Matemática'].map((n) => nomeDaCor(cores.de(n)))).toEqual(['azul', 'verde']);
    expect(new Set(ICICLO.map((n) => cores.de(n).fundo)).size).toBe(12);
  });

  it('não depende da ordem em que as disciplinas vêm, e aceita uma que saiu de todos os planos', () => {
    const linhas = [...plano('7', ICICLO), ...plano('10', ['Matemática', 'Sociologia', 'Informática', 'Física']), { nome: 'Latim', plano: null }];
    const [a, b] = [new CoresDisciplinas(linhas), new CoresDisciplinas([...linhas].reverse())];
    for (const { nome } of linhas) expect(b.de(nome)).toEqual(a.de(nome));
    expect(a.de('Latim')).toBeDefined();
  });

  it('o texto lê-se em todas as cores (contraste de 4,5:1 ou mais)', () => {
    const luz = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const { nome, fundo, texto } of PALETA) {
      const [a, b] = [luz(fundo), luz(texto)].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05), nome).toBeGreaterThanOrEqual(4.5);
    }
  });
});
