// Painel do director (Fase 3): raiz de composição do módulo, sobre a ligação do pedido (req.bd).
import { RepositorioPainel } from '../../repositorios/RepositorioPainel.js';
import { camel } from '../../util/sql.js';
import { ObterPainel } from './Painel.js';

export { ObterPainel };

/** As dependências do painel, sobre a ligação do pedido. */
export function dependenciasPainel(ligacao) {
  return { repositorio: new RepositorioPainel(ligacao, ligacao.contexto), camel };
}

/** Os casos de uso do painel de um pedido. */
export function casosDeUsoPainel(ligacao) {
  const deps = dependenciasPainel(ligacao);
  return { get obter() { return new ObterPainel(deps); } };
}
