// Estatística anónima dos aparelhos: raiz de composição do módulo, sobre a ligação do pedido (req.bd).
import { RepositorioEstatistica } from '../../repositorios/RepositorioEstatistica.js';
import { ContarAparelho, ResumoAparelhos } from './Aparelhos.js';

export { ContarAparelho, ResumoAparelhos };

/** As dependências da estatística, sobre a ligação do pedido. */
export function dependenciasEstatistica(ligacao) {
  return {
    repositorio: new RepositorioEstatistica(ligacao, ligacao.contexto),
    relogio: { hoje: () => new Date().toISOString().slice(0, 10) },
  };
}

/** Os casos de uso da estatística de um pedido. */
export function casosDeUsoEstatistica(ligacao) {
  const deps = dependenciasEstatistica(ligacao);
  return {
    get contar() { return new ContarAparelho(deps); },
    get resumo() { return new ResumoAparelhos(deps); },
  };
}
