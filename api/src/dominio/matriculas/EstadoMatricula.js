import { regra } from '../../middleware/erros.js';

/**
 * Estados da matrícula (padrão State, docs/08 D2). Cada estado diz para onde pode ir: só a matrícula
 * activa muda de turma, é anulada, desiste ou fica concluída; as outras são finais. Uma transição que o
 * estado não permite lança o erro em vez de gravar um estado inválido. A base de dados tem a mesma regra
 * num gatilho (migração 027).
 */
export class EstadoMatricula {
  /** @type {Map<string, EstadoMatricula>} */
  static #estados = new Map();

  static de(valor) {
    const e = EstadoMatricula.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de matrícula desconhecido: ${valor}`);
    return e;
  }

  static registar(estado) { EstadoMatricula.#estados.set(estado.valor, estado); return estado; }

  get valor() { throw new TypeError('Subclasse de EstadoMatricula sem valor.'); }
  get activa() { return false; }
  /** A matrícula anterior de uma confirmação tem de estar activa (fica concluída) ou já concluída. */
  get confirmavel() { return false; }

  #recusar() { throw regra('A matrícula não está activa.'); }
  mudarTurma() { this.#recusar(); }
  anular() { this.#recusar(); }
  desistir() { this.#recusar(); }
  concluir() { this.#recusar(); }
  toString() { return this.valor; }
}

class Activa extends EstadoMatricula {
  get valor() { return 'activa'; }
  get activa() { return true; }
  get confirmavel() { return true; }
  mudarTurma() { return this; }
  anular() { return EstadoMatricula.de('anulada'); }
  desistir() { return EstadoMatricula.de('desistente'); }
  concluir() { return EstadoMatricula.de('concluida'); }
}

class Concluida extends EstadoMatricula {
  get valor() { return 'concluida'; }
  get confirmavel() { return true; }
}

class Anulada extends EstadoMatricula { get valor() { return 'anulada'; } }
class Transferida extends EstadoMatricula { get valor() { return 'transferida'; } }
/** Desistente: sai da turma (não conta nos avaliados); as notas e faltas ficam. */
class Desistente extends EstadoMatricula { get valor() { return 'desistente'; } }

for (const E of [Activa, Concluida, Anulada, Transferida, Desistente]) EstadoMatricula.registar(Object.freeze(new E()));
