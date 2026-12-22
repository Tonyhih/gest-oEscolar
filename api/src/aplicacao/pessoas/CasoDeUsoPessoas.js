import { obterAluno } from './partilhado.js';

/**
 * Base dos casos de uso das pessoas da escola (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioPessoas da ligação do pedido (consultas e emTransaccao)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoPessoas {
  constructor({ repositorio }) {
    Object.assign(this, { repositorio });
  }

  get consultas() { return this.repositorio.consultas; }

  /** A ficha do aluno, com as consultas dadas (as da transacção, quando há uma). */
  ficha(u, id, consultas = this.consultas) { return obterAluno(null, u, id, consultas); }
}
