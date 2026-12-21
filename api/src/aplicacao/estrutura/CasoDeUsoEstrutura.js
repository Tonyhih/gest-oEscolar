import { camel } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';

/**
 * Base dos casos de uso da estrutura de ensino (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioEstrutura da ligação do pedido (consultas e emTransaccao)
 *   auditoria    { registar(executor, u, registo) }
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoEstrutura {
  constructor({ repositorio, auditoria }) {
    Object.assign(this, { repositorio, auditoria });
  }

  get consultas() { return this.repositorio.consultas; }

  async obterAno(u, id) {
    const ano = await this.consultas.ano(id, u.escolaId);
    if (!ano) throw naoEncontrado('Ano lectivo');
    return camel(ano);
  }
}
