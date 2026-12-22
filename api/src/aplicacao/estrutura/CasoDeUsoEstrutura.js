import { camel } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';

/**
 * Base dos casos de uso da estrutura de ensino (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioEstrutura da ligação do pedido (consultas e emTransaccao)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoEstrutura {
  constructor({ repositorio }) {
    Object.assign(this, { repositorio });
  }

  get consultas() { return this.repositorio.consultas; }

  async obterAno(u, id) {
    const ano = await this.consultas.ano(id, u.escolaId);
    if (!ano) throw naoEncontrado('Ano lectivo');
    return camel(ano);
  }
}
