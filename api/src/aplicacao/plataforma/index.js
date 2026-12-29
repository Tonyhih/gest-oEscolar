// Casos de uso do administrador da plataforma (Fase 3): escolas, director e equipa, palavra-passe do director.
// Raiz de composição do módulo; corre no contexto da plataforma (todas as escolas).
import { RepositorioPlataforma } from '../../repositorios/RepositorioPlataforma.js';
import { ConsultasFacturacao } from '../../repositorios/RepositorioFacturacao.js';
import { pjFacturacao } from '../../infra/facturacao/index.js';
import { publicador } from '../observadores/index.js';
import { gerarHash, gerarPalavraPasseProvisoria } from '../../infra/seguranca/credenciais.js';
import { chaveEntrada, limparFalhas } from '../tentativas/index.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { ListarEscolas, CriarEscola, MudarEstadoEscola, MudarNomeEscola, MudarLocalEscola } from './Escolas.js';
import {
  CriarDirector, EquipaDaEscola, MudarDirector, NotaPedidoPalavraPasse, RedefinirPalavraPasseDirector, ListarPedidosAssinados, ObterPedidoAssinado,
} from './Direccao.js';

export {
  ListarEscolas, CriarEscola, MudarEstadoEscola, MudarNomeEscola, MudarLocalEscola,
  CriarDirector, EquipaDaEscola, MudarDirector, NotaPedidoPalavraPasse, RedefinirPalavraPasseDirector, ListarPedidosAssinados, ObterPedidoAssinado,
};
export { MAX_PEDIDO, lerPedidoAssinado } from './CasoDeUsoPlataforma.js';

/** As dependências dos casos de uso da plataforma, sobre a ligação do pedido. */
export function dependenciasPlataforma(ligacao) {
  return {
    repositorio: new RepositorioPlataforma(ligacao, ligacao.contexto, { publicador }),
    ligacao,
    credenciais: { gerarHash, gerarPalavraPasseProvisoria },
    tentativas: { chaveEntrada, limparFalhas },
    cabecalho: { dadosEscola },
    pdf: { pedidoPalavraPasseDirector: geradorPdf(ligacao).pedidoPalavraPasseDirector },
    facturacao: pjFacturacao() ? ConsultasFacturacao.de(ligacao) : null,
    relogio: { hoje: () => new Date().toISOString().slice(0, 10) },
  };
}

/** Os casos de uso da plataforma de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoPlataforma(ligacao) {
  const deps = dependenciasPlataforma(ligacao);
  const novo = (Classe) => new Classe(deps);
  return {
    get listar() { return novo(ListarEscolas); },
    get criar() { return novo(CriarEscola); },
    get actualizar() { return novo(MudarEstadoEscola); },
    get actualizarNome() { return novo(MudarNomeEscola); },
    get actualizarLocal() { return novo(MudarLocalEscola); },
    get criarDirector() { return novo(CriarDirector); },
    get equipa() { return novo(EquipaDaEscola); },
    get mudarDirector() { return novo(MudarDirector); },
    get notaPedidoPalavraPasse() { return novo(NotaPedidoPalavraPasse); },
    get redefinirPalavraPasseDirector() { return novo(RedefinirPalavraPasseDirector); },
    get pedidosPalavraPasse() { return novo(ListarPedidosAssinados); },
    get pedidoPalavraPasse() { return novo(ObterPedidoAssinado); },
  };
}
