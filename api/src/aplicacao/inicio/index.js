// Início da escola (Fase 3): raiz de composição do módulo, sobre a ligação do pedido (req.bd).
import { RepositorioInicio } from '../../repositorios/RepositorioInicio.js';
import { listarTurmas } from '../turmas/index.js';
import { contarPedidos } from '../acessos/index.js';
import { contarAbertos } from '../pedidosDocumentos/index.js';
import { facturasPorResolver } from '../facturacao/index.js';
import { Perfil } from '../../dominio/utilizadores/index.js';
import { camel } from '../../util/sql.js';
import { InicioDaEscola } from './Inicio.js';

export { InicioDaEscola };

const hoje = () => new Date().toISOString().slice(0, 10);

/** As dependências do início, sobre a ligação do pedido. */
export function dependenciasInicio(ligacao) {
  return {
    repositorio: new RepositorioInicio(ligacao, ligacao.contexto),
    turmas: { listar: (u) => listarTurmas(ligacao, u, {}) },
    pedidos: { acesso: (escolaId) => contarPedidos(ligacao, escolaId), documentos: (escolaId) => contarAbertos(ligacao, escolaId) },
    facturas: (escolaId) => facturasPorResolver(ligacao, escolaId),
    perfil: { blocos: (u) => Perfil.de(u).painel().blocos },
    camel,
    hoje,
  };
}

/** Os casos de uso do início de um pedido. */
export function casosDeUsoInicio(ligacao) {
  const deps = dependenciasInicio(ligacao);
  return { get daEscola() { return new InicioDaEscola(deps); } };
}
