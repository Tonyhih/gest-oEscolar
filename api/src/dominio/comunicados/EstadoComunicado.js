import { conflito } from '../partilhado/erros.js';

/**
 * Estados de um comunicado (padrão State, AGENTS.md §7). Um comunicado nasce «rascunho», é «publicado»
 * (passa a aparecer no portal e no início da equipa) e no fim é «arquivado». Cada estado diz o que deixa
 * fazer: só o rascunho se publica; o rascunho e o publicado editam-se e arquivam-se; o arquivado é final.
 * Uma transição que o estado não permite lança o erro em vez de gravar um estado inválido.
 *
 * As três subclasses ficam neste ficheiro (excepção da regra «uma classe por ficheiro» para as máquinas de
 * estados pequenas, AGENTS.md §3): só se obtêm pela Factory EstadoComunicado.de(valor).
 */
export class EstadoComunicado {
  /** @type {Map<string, EstadoComunicado>} */
  static #estados = new Map();

  static de(valor) {
    const e = EstadoComunicado.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de comunicado desconhecido: ${valor}`);
    return e;
  }

  static registar(estado) { EstadoComunicado.#estados.set(estado.valor, estado); return estado; }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoComunicado sem valor.'); }
  /** Está publicado (visível no portal e no início da equipa)? */
  get publicado() { return false; }
  /** Pode ser editado (título, mensagem, destinos, definições)? */
  get editavel() { return false; }

  /** @returns {EstadoComunicado} */
  publicar() { throw conflito('Só um comunicado em rascunho pode ser publicado.'); }
  /** @returns {EstadoComunicado} */
  arquivar() { throw conflito('Este comunicado já está arquivado.'); }
  toString() { return this.valor; }
}

class Rascunho extends EstadoComunicado {
  get valor() { return 'rascunho'; }
  get editavel() { return true; }
  publicar() { return EstadoComunicado.de('publicado'); }
  arquivar() { return EstadoComunicado.de('arquivado'); }
}

class Publicado extends EstadoComunicado {
  get valor() { return 'publicado'; }
  get publicado() { return true; }
  get editavel() { return true; }
  arquivar() { return EstadoComunicado.de('arquivado'); }
}

class Arquivado extends EstadoComunicado {
  get valor() { return 'arquivado'; }
}

for (const E of [Rascunho, Publicado, Arquivado]) EstadoComunicado.registar(Object.freeze(new E()));
