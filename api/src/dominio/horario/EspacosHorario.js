import { regra } from '../partilhado/erros.js';

const DIAS = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const PERIODOS = { manha: 'da manhã', tarde: 'da tarde', noite: 'da noite' };
const LUGARES = 36;
const TEMPOS = 6;
/** O dia de um lugar (0 a 5); os lugares a partir de 36 são os do período oposto, de segunda a sexta. */
const diaDe = (lugar) => Math.floor((lugar % LUGARES) / TEMPOS);

/**
 * Os espaços da escola no horário (RF132): o campo, os laboratórios, a sala de informática. Sem SQL nem HTTP. Cada espaço
 * leva um número de turmas ao mesmo tempo, contadas em toda a escola: a Educação Física de uma turma da manhã é à tarde, à
 * mesma hora que as aulas das turmas da tarde.
 */
export class EspacosHorario {
  #espacos;

  /** @param {{ id?: string, nome: string, capacidade?: number, disciplinas: { id: string, tempos?: number|null }[] }[]} espacos  capacidade: só para exigirQueCaibam */
  constructor(espacos) { this.#espacos = espacos; }

  /**
   * Dos lugares de uma disciplina na semana de uma turma, os que são no espaço. Com menos tempos no espaço do que a carga
   * horária, são primeiro os pares de tempos seguidos, pela ordem da semana, e depois os sozinhos: uma aula de laboratório
   * não se parte ao meio. A página usa a mesma regra (web: horario/problema.js).
   * @param {number[]} lugares
   * @param {number|null} [tempos]  por semana; vazio: todos
   */
  static lugaresNoEspaco(lugares, tempos = null) {
    if (tempos == null || tempos >= lugares.length) return lugares;
    const ordem = [...lugares].sort((a, b) => diaDe(a) - diaDe(b) || a - b);
    const pares = [], sozinhos = [];
    for (let i = 0; i < ordem.length; i += 1) {
      if (ordem[i + 1] === ordem[i] + 1 && diaDe(ordem[i]) === diaDe(ordem[i + 1])) { pares.push([ordem[i], ordem[i + 1]]); i += 1; } else sozinhos.push(ordem[i]);
    }
    const quantos = Math.min(pares.length, Math.floor(tempos / 2));
    return [...pares.slice(0, quantos).flat(), ...sozinhos, ...pares.slice(quantos).flat()].slice(0, tempos);
  }

  /**
   * As aulas que são em cada espaço. De cada turma têm de vir todas as aulas das suas disciplinas: com menos tempos no
   * espaço do que a carga, quais são depende da semana inteira.
   * @template {{ turma: string, disciplina: string, lugar: number }} A
   * @param {A[]} aulas
   * @returns {{ espaco: object, aulas: A[] }[]}
   */
  distribuir(aulas) {
    return this.#espacos.map((espaco) => {
      const tempos = new Map(espaco.disciplinas.map((d) => [d.id, d.tempos ?? null]));
      const porDisciplina = new Map(); // as aulas de cada disciplina em cada turma
      for (const a of aulas) {
        if (!tempos.has(a.disciplina)) continue;
        const chave = `${a.turma},${a.disciplina}`;
        if (!porDisciplina.has(chave)) porDisciplina.set(chave, []);
        porDisciplina.get(chave).push(a);
      }
      return { espaco, aulas: [...porDisciplina.values()].flatMap((lista) => {
        const la = new Set(EspacosHorario.lugaresNoEspaco(lista.map((a) => a.lugar), tempos.get(lista[0].disciplina)));
        return lista.filter((a) => la.has(a.lugar));
      }) };
    });
  }

  /**
   * Nenhum espaço com mais turmas do que as que lá cabem.
   * @param {{ turma: string, designacao: string, disciplina: string, dia: number, tempo: number, periodo: string, lugar: number }[]} aulas  de toda a escola
   */
  exigirQueCaibam(aulas) {
    for (const { espaco: { nome, capacidade }, aulas: la } of this.distribuir(aulas)) {
      const ocupacao = new Map(); // a hora → as turmas que lá estão
      for (const a of la) {
        const hora = `${a.periodo},${a.dia},${a.tempo}`;
        const turmas = [...(ocupacao.get(hora) ?? []), a.designacao];
        ocupacao.set(hora, turmas);
        if (turmas.length > capacidade) {
          throw regra(`${nome}: ${turmas.join(' e ')} ficam lá ao mesmo tempo (${DIAS[a.dia]}, ${a.tempo}.º tempo ${PERIODOS[a.periodo]}) e só ${
            capacidade === 1 ? 'cabe 1 turma' : `cabem ${capacidade} turmas`}. Actualize a página e gere o horário de novo.`);
        }
      }
    }
  }
}
