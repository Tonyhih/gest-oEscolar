// Casos de uso dos dados da escola (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre
// a ligação do pedido (req.bd), já no ContextoEscola do utilizador (ou da plataforma, para o administrador).
import { RepositorioEscola } from '../../repositorios/RepositorioEscola.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import {
  ObterDadosEscola, ActualizarDadosEscola, AutorizarTurmas, ObterLogotipo, GuardarLogotipo, ApagarLogotipo,
  MAX_LOGOTIPO, lerLogotipo,
} from './CasoDeUsoEscola.js';

export { ObterDadosEscola, ActualizarDadosEscola, AutorizarTurmas, ObterLogotipo, GuardarLogotipo, ApagarLogotipo, MAX_LOGOTIPO, lerLogotipo };

/** As dependências dos casos de uso da escola, sobre a ligação do pedido. */
export function dependenciasEscola(ligacao) {
  return {
    repositorio: new RepositorioEscola(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
  };
}

/** Os casos de uso da escola de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoEscola(ligacao) {
  const deps = dependenciasEscola(ligacao);
  return {
    get obter() { return new ObterDadosEscola(deps); },
    get actualizar() { return new ActualizarDadosEscola(deps); },
    get autorizarTurmas() { return new AutorizarTurmas(deps); },
    get logotipo() { return new ObterLogotipo(deps); },
    get guardarLogotipo() { return new GuardarLogotipo(deps); },
    get apagarLogotipo() { return new ApagarLogotipo(deps); },
  };
}
