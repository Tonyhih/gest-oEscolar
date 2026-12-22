import { regra } from '../partilhado/erros.js';

/**
 * Estados da acta do conselho de notas (padrão State, Fase 4, F4.6): aberta (recebe dados, votos e o fecho) ou
 * fechada (só a direcção pedagógica a reabre; quem pode reabrir verifica-se com ConselhoNotas.exigirReabertura).
 * Cada estado diz o que se pode fazer nele; o que não pode, recusa. A base de dados tem a mesma regra para os votos
 * num gatilho (migração 011, votos_so_com_conselho_aberto).
 */
export class EstadoConselho {
  /** @type {Map<string, EstadoConselho>} */
  static #estados = new Map();

  static de(valor) {
    const e = EstadoConselho.#estados.get(valor);
    if (!e) throw new TypeError(`Estado do conselho de notas desconhecido: ${valor}`);
    return e;
  }

  static registar(estado) { EstadoConselho.#estados.set(estado.valor, estado); return estado; }

  /** Os estados possíveis. */
  static get valores() { return [...EstadoConselho.#estados.keys()]; }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoConselho sem valor.'); }
  /** Recebe alterações (dados, votos, fecho)? */
  get aberto() { return false; }

  /** @returns {never} */
  static #fechada() { throw regra('A acta do conselho de notas está fechada. Só o director a pode reabrir.'); }
  /** @returns {void} */
  exigirAberto() { EstadoConselho.#fechada(); }
  /** @returns {EstadoConselho} */
  fechar() { return EstadoConselho.#fechada(); }
  /** @returns {EstadoConselho} */
  reabrir() { throw regra('A acta do conselho de notas já está aberta.'); }
  toString() { return this.valor; }
}

class Aberto extends EstadoConselho {
  get valor() { return 'aberto'; }
  get aberto() { return true; }
  exigirAberto() {}
  fechar() { return EstadoConselho.de('fechado'); }
}

class Fechado extends EstadoConselho {
  get valor() { return 'fechado'; }
  reabrir() { return EstadoConselho.de('aberto'); }
}

for (const E of [Aberto, Fechado]) EstadoConselho.registar(Object.freeze(new E()));
