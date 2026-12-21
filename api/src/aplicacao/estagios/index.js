// Casos de uso dos estágios e do TFC (Fase 3, RF40–RF43): raiz de composição do módulo. Cada pedido monta os
// seus sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioEstagios } from '../../repositorios/RepositorioEstagios.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { camel } from '../../util/sql.js';
import { ListarEstagios, CriarEstagio, ActualizarEstagio, DefinirTfc } from './Estagios.js';

export { ListarEstagios, CriarEstagio, ActualizarEstagio, DefinirTfc };

/** As dependências dos casos de uso dos estágios, sobre a ligação do pedido. */
export function dependenciasEstagios(ligacao) {
  return {
    repositorio: new RepositorioEstagios(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    camel,
  };
}

/** Os casos de uso dos estágios de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoEstagios(ligacao) {
  const deps = dependenciasEstagios(ligacao);
  return {
    get listar() { return new ListarEstagios(deps); },
    get criar() { return new CriarEstagio(deps); },
    get actualizar() { return new ActualizarEstagio(deps); },
    get tfc() { return new DefinirTfc(deps); },
  };
}
