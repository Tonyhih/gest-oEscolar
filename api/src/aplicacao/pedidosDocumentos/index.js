// Casos de uso dos pedidos de documentos à secretaria (Fase 3): raiz de composição do módulo. Cada pedido monta
// os seus sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioPedidosDocumentos, ConsultasPedidosDocumentos } from '../../repositorios/RepositorioPedidosDocumentos.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { apresentarPedido } from '../../vistas/pedidosDocumentos/apresentador.js';
import { ListarPedidosDocumentos, CriarPedidoDocumento, MudarEstadoPedidoDocumento } from './PedidosDocumentos.js';

export { ListarPedidosDocumentos, CriarPedidoDocumento, MudarEstadoPedidoDocumento };

/** As dependências dos casos de uso dos pedidos de documentos, sobre a ligação do pedido. */
export function dependenciasPedidosDocumentos(ligacao) {
  return {
    repositorio: new RepositorioPedidosDocumentos(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    apresentar: apresentarPedido,
  };
}

/** Os casos de uso dos pedidos de documentos de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoPedidosDocumentos(ligacao) {
  const deps = dependenciasPedidosDocumentos(ligacao);
  return {
    get listar() { return new ListarPedidosDocumentos(deps); },
    get criar() { return new CriarPedidoDocumento(deps); },
    get mudarEstado() { return new MudarEstadoPedidoDocumento(deps); },
  };
}

/** Para o Início (ainda não migrado): pedidos pendentes e prontos por entregar. */
export const contarAbertos = (bd, escolaId) => ConsultasPedidosDocumentos.de(bd).abertos(escolaId);
