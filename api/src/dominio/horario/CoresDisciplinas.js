const ESCURO = '#16233a', BRANCO = '#ffffff';

/** A paleta, das cores mais fáceis de distinguir para as mais parecidas. O texto tem sempre contraste de 4,5:1 ou mais. */
export const PALETA = Object.freeze([
  { nome: 'azul', fundo: '#1565c0', texto: BRANCO },
  { nome: 'verde', fundo: '#2e7d32', texto: BRANCO },
  { nome: 'laranja', fundo: '#ff9800', texto: ESCURO },
  { nome: 'roxo', fundo: '#8e24aa', texto: BRANCO },
  { nome: 'vermelho', fundo: '#c62828', texto: BRANCO },
  { nome: 'amarelo', fundo: '#ffeb3b', texto: ESCURO },
  { nome: 'azul-claro', fundo: '#81d4fa', texto: ESCURO },
  { nome: 'castanho', fundo: '#6d4c41', texto: BRANCO },
  { nome: 'rosa', fundo: '#f8a5c2', texto: ESCURO },
  { nome: 'verde-lima', fundo: '#a5d64c', texto: ESCURO },
  { nome: 'bege', fundo: '#e3cda4', texto: ESCURO },
  { nome: 'lilás', fundo: '#b9a3f0', texto: ESCURO },
  { nome: 'ardósia', fundo: '#37474f', texto: BRANCO },
  { nome: 'magenta', fundo: '#d81b7a', texto: BRANCO },
  { nome: 'turquesa', fundo: '#12b5a6', texto: ESCURO },
  { nome: 'cinzento', fundo: '#cfd8dc', texto: ESCURO },
]);

/** As cores das disciplinas mais comuns, iguais em todas as escolas (o azul e o verde foram escolhidos pela direcção). */
const PREFERIDAS = /** @type {[RegExp, string][]} */ ([
  [/^(lingua portuguesa|portugues)\b/, 'azul'],
  [/^matematica\b/, 'verde'],
  [/^(lingua (estrangeira|inglesa|francesa)|ingles|frances)\b/, 'laranja'],
  [/^fisica\b/, 'roxo'],
  [/^quimica\b/, 'vermelho'],
  [/^historia\b/, 'amarelo'],
  [/^educacao fisica\b/, 'azul-claro'],
  [/^geografia\b/, 'castanho'],
  [/^educacao moral\b/, 'rosa'],
  [/^(biologia|ciencias|estudo do meio)\b/, 'verde-lima'],
  [/^(educacao laboral|empreendedorismo)\b/, 'bege'],
  [/^educacao (visual|manual|musical)\b/, 'lilás'],
  [/^(informatica|tecnologias de informacao)\b/, 'ardósia'],
]);

/** @param {string} s */
const chaveDe = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * A cor de cada disciplina nas tabelas do horário (RF125): a mesma em todas as turmas, no ecrã e no portal (o PDF é a preto e branco). Duas
 * disciplinas do mesmo plano não têm a mesma cor (há 16, e o maior plano do catálogo tem 16 disciplinas). Sai só dos planos da escola: não se grava.
 */
export class CoresDisciplinas {
  /** @type {Map<string, { fundo: string, texto: string }>} */
  #porNome = new Map();

  /** @param {{ nome: string, plano: string | null }[]} disciplinas  uma linha por disciplina de cada plano */
  constructor(disciplinas) {
    /** @type {Map<string, Set<string>>} */
    const planos = new Map();
    for (const { nome, plano } of disciplinas) {
      const chave = plano ?? `sem plano: ${nome}`;
      planos.set(chave, (planos.get(chave) ?? new Set()).add(chaveDe(nome)));
    }
    // Em quantos planos duas disciplinas estão juntas: é aí que as cores não se podem confundir
    /** @type {Map<string, Map<string, number>>} */
    const juntas = new Map();
    for (const nomes of planos.values()) {
      for (const n of nomes) {
        const m = juntas.get(n) ?? new Map();
        for (const v of nomes) if (v !== n) m.set(v, (m.get(v) ?? 0) + 1);
        juntas.set(n, m);
      }
    }
    /** @type {Map<string, number>} */
    const indices = new Map();
    /** Por cor, em quantos planos já a tem outra disciplina que lá está. @param {string} n */
    const repetidas = (n) => {
      const r = PALETA.map(() => 0);
      for (const [v, vezes] of juntas.get(n) ?? []) { const i = indices.get(v); if (i !== undefined) r[i] += vezes; }
      return r;
    };
    // Primeiro as cores de sempre (entre «Matemática» e «Matemática Financeira», a do nome mais curto); as outras a seguir
    const porOrdem = [...juntas.keys()].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
    for (const [regra, cor] of PREFERIDAS) {
      const i = PALETA.findIndex((c) => c.nome === cor);
      for (const n of porOrdem) if (regra.test(n) && !indices.has(n) && !repetidas(n)[i]) indices.set(n, i);
    }
    const resto = porOrdem.filter((n) => !indices.has(n));
    const usos = PALETA.map((_, i) => [...indices.values()].filter((x) => x === i).length);
    // Cada volta dá a cada disciplina a cor que menos se repete ao lado dela; quando nada muda, está feito
    for (let volta = 0, mudou = true; mudou && volta < 10; volta += 1) {
      mudou = false;
      for (const n of resto) {
        const r = repetidas(n);
        const antes = indices.get(n);
        let i = antes ?? 0;
        PALETA.forEach((_, k) => { if (r[k] < r[i] || (antes === undefined && r[k] === r[i] && usos[k] < usos[i])) i = k; });
        if (i === antes) continue;
        if (antes !== undefined) usos[antes] -= 1;
        usos[i] += 1;
        indices.set(n, i);
        mudou = true;
      }
    }
    // Se uma ainda repete, liberta-se uma cor: quem a tem ao lado dela passa para outra (menos o azul e o verde, que são fixos)
    for (const n of resto) {
      if (!repetidas(n)[/** @type {number} */ (indices.get(n))]) continue;
      for (let k = 2; k < PALETA.length; k += 1) {
        const donas = [...juntas.get(n) ?? []].map(([v]) => v).filter((v) => indices.get(v) === k).sort();
        const antes = new Map(donas.map((v) => [v, k]));
        const sairam = donas.every((v) => {
          const outra = repetidas(v).findIndex((x, j) => !x && j !== k);
          if (outra >= 0) indices.set(v, outra);
          return outra >= 0;
        });
        if (sairam) { indices.set(n, k); break; }
        for (const [v, i] of antes) indices.set(v, i);
      }
    }
    for (const [n, i] of indices) this.#porNome.set(n, { fundo: PALETA[i].fundo, texto: PALETA[i].texto });
  }

  /** @param {string} nome @returns {{ fundo: string, texto: string } | undefined} */
  de(nome) { return this.#porNome.get(chaveDe(nome)); }
}
