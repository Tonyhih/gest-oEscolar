import { Perfil } from './Perfil.js';

/**
 * Utilizador autenticado (Fase 2, ARCHITECTURE §1.3). Uma só classe, que tem um Perfil (composição).
 * Junta ao perfil o que depende dos dados da pessoa: a escola e as turmas que dirige.
 */
export class Utilizador {
  #id; #escolaId; #nome; #perfil; #turmasDirigidas;

  /**
   * @param {{ id: string, escolaId?: string | null, nome?: string, perfil: string, turmasDirigidas?: string[] }} dados
   */
  constructor({ id, escolaId = null, nome = '', perfil, turmasDirigidas = [] }) {
    if (!id) throw new TypeError('O utilizador precisa de id.');
    this.#id = id;
    this.#escolaId = escolaId;
    this.#nome = nome;
    this.#perfil = Perfil.de(perfil);
    this.#turmasDirigidas = Object.freeze([...turmasDirigidas]);
    Object.freeze(this);
  }

  /** O utilizador da sessão (`req.utilizador`, carregado por services/autenticacao.js). */
  static daSessao(u) { return new Utilizador(u); }

  get id() { return this.#id; }
  get escolaId() { return this.#escolaId; }
  get nome() { return this.#nome; }
  /** @returns {Perfil} */
  get perfil() { return this.#perfil; }
  get turmasDirigidas() { return this.#turmasDirigidas; }

  /** @param {string} accao */
  pode(accao) { return this.#perfil.pode(accao); }
  permissoes() { return this.#perfil.permissoes(); }
  painel() { return this.#perfil.painel(); }

  /** É o director desta turma (um professor com a turma nas turmas dirigidas). */
  dirigeTurma(turmaId) { return this.#turmasDirigidas.includes(turmaId); }
  get ehDirectorDeTurma() { return this.#turmasDirigidas.length > 0; }
}
