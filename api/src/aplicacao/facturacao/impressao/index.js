// Raiz de composição da impressão das facturas. Está à parte da dos outros casos de uso da facturação para o enviador, que
// usa essa, não carregar os PDF nem o portal.
import { RepositorioImpressoesFiscais } from '../../../repositorios/RepositorioImpressoesFiscais.js';
import { RepositorioIntegridadeFiscal } from '../../../repositorios/RepositorioIntegridadeFiscal.js';
import { Assinador } from '../../../infra/facturacao/Assinador.js';
import { enderecoDeConsulta } from '../../../infra/facturacao/consultaAgt.js';
import { geradorPdf } from '../../../pdf/gerador.js';
import { publicador } from '../../observadores/index.js';
import { alunosPermitidos, exigirPropinasVisiveis } from '../../portal/partilhado.js';
import { resumir } from '../resumir.js';
import { ImprimirFactura, ImprimirFacturaDoPortal } from './ImprimirFactura.js';

export { ImprimirFactura, ImprimirFacturaDoPortal };

/**
 * @param {any} ligacao a do pedido
 * @param {{ programa?: { nome: string, validacao: string }|null }} [opcoes] o programa tal como está registado na AGT
 */
export function casosDeUsoImpressao(ligacao, { programa = null } = {}) {
  const deps = {
    repositorio: new RepositorioImpressoesFiscais(ligacao, ligacao.contexto, { publicador }),
    integridade: new RepositorioIntegridadeFiscal(ligacao, ligacao.contexto).consultas,
    resumir, assinaturaConfere: Assinador.confere, enderecoDeConsulta, programa,
    pdf: geradorPdf(ligacao).factura,
    portal: { alunosPermitidos: (u) => alunosPermitidos(ligacao, u), exigirPropinasVisiveis: (u) => exigirPropinasVisiveis(ligacao, u) },
  };
  return {
    get imprimir() { return new ImprimirFactura(deps); },
    get imprimirDoPortal() { return new ImprimirFacturaDoPortal(deps); },
  };
}
