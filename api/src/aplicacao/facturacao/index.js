// Casos de uso da facturação electrónica: raiz de composição do módulo. Cada pedido monta os seus sobre a ligação do
// pedido (req.bd), já no ContextoEscola do utilizador.
import { ConsultasFacturacao, RepositorioFacturacao } from '../../repositorios/RepositorioFacturacao.js';
import { ConsultasDocumentosFiscais, RepositorioDocumentosFiscais } from '../../repositorios/RepositorioDocumentosFiscais.js';
import { ConsultasIntegridadeFiscal, RepositorioIntegridadeFiscal } from '../../repositorios/RepositorioIntegridadeFiscal.js';
import { RepositorioChavesFiscais } from '../../repositorios/RepositorioChavesFiscais.js';
import { Assinador } from '../../infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../infra/facturacao/ChavePrivada.js';
import { ContextoEscola } from '../../infra/contexto-escola.js';
import { comContexto } from '../../infra/ligacao.js';
import { publicador } from '../observadores/index.js';
import { ObterDadosFiscais } from './ObterDadosFiscais.js';
import { GravarDadosFiscais } from './GravarDadosFiscais.js';
import { CriarEstabelecimento } from './CriarEstabelecimento.js';
import { ActualizarEstabelecimento } from './ActualizarEstabelecimento.js';
import { ListarRubricasFiscais } from './ListarRubricasFiscais.js';
import { GravarRubricasFiscais } from './GravarRubricasFiscais.js';
import { GuardarChave } from './GuardarChave.js';
import { AssinarDocumentos } from './AssinarDocumentos.js';
import { RegistarSerie } from './RegistarSerie.js';
import { Numeracao } from './Numeracao.js';
import { FacturacaoDosPagamentos } from './FacturacaoDosPagamentos.js';
import { FechoDoDocumento } from './FechoDoDocumento.js';
import { VerificarFacturas } from './VerificarFacturas.js';
import { VerificarTodasAsEscolas } from './VerificarTodasAsEscolas.js';
import { resumir } from './resumir.js';

export { ObterDadosFiscais, GravarDadosFiscais, CriarEstabelecimento, ActualizarEstabelecimento, ListarRubricasFiscais, GravarRubricasFiscais,
  RegistarSerie, Numeracao, FacturacaoDosPagamentos, FechoDoDocumento, VerificarFacturas, VerificarTodasAsEscolas,
  GuardarChave, AssinarDocumentos };

const UM_DIA = 24 * 60 * 60 * 1000;

/**
 * As dependências dos casos de uso da facturação, sobre a ligação do pedido.
 * @param {any} ligacao
 * @param {{ cofre?: import('../../infra/facturacao/CofreFechado.js').CofreFechado|null }} [opcoes] onde se guardam as chaves das escolas; a API só o tem fechado
 */
export function dependenciasFacturacao(ligacao, { cofre = null } = {}) {
  return {
    cofre,
    repositorio: new RepositorioFacturacao(ligacao, ligacao.contexto, { publicador }),
    relogio: { limite: () => new Date(Date.now() + UM_DIA).toISOString().slice(0, 10) },
  };
}

/** Para as finanças: a factura-recibo que nasce com cada pagamento. */
export function facturacaoDosPagamentos(ligacao) {
  return new FacturacaoDosPagamentos({
    leitura: { facturacao: new RepositorioFacturacao(ligacao, ligacao.contexto).consultas, documentos: new RepositorioDocumentosFiscais(ligacao, ligacao.contexto).consultas },
    naTransaccao: (cliente) => ({ facturacao: ConsultasFacturacao.de(cliente), documentos: ConsultasDocumentosFiscais.de(cliente),
      fecho: new FechoDoDocumento({ consultas: ConsultasIntegridadeFiscal.de(cliente), resumir }) }),
  });
}

/** Os casos de uso da facturação de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoFacturacao(ligacao, opcoes = undefined) {
  const deps = dependenciasFacturacao(ligacao, opcoes);
  return {
    get obter() { return new ObterDadosFiscais(deps); },
    get gravar() { return new GravarDadosFiscais(deps); },
    get criarEstabelecimento() { return new CriarEstabelecimento(deps); },
    get actualizarEstabelecimento() { return new ActualizarEstabelecimento(deps); },
    get rubricas() { return new ListarRubricasFiscais(deps); },
    get gravarRubricas() { return new GravarRubricasFiscais(deps); },
    get guardarChave() { return new GuardarChave({ ...deps, lerChave: ChavePrivada.ler }); },
    get registarSerie() { return new RegistarSerie(deps); },
  };
}

/** A verificação das facturas da escola da ligação. */
export function verificarFacturas(ligacao) {
  return new VerificarFacturas({ consultas: new RepositorioIntegridadeFiscal(ligacao, ligacao.contexto).consultas, resumir,
    assinaturaConfere: Assinador.confere });
}

/** A verificação diária de todas as escolas (scripts/verificar-facturas.js). Só a lista das escolas se lê fora do contexto de cada uma. */
export function verificacaoDiaria(bd) {
  return new VerificarTodasAsEscolas({
    escolas: () => comContexto(bd, ContextoEscola.plataforma(), (l) => new RepositorioIntegridadeFiscal(l, l.contexto).consultas.escolasAVerificar()),
    verificar: (id) => comContexto(bd, ContextoEscola.daEscola(id), (l) => verificarFacturas(l).executar(id)),
  });
}

/**
 * A assinatura das facturas da escola da ligação. Só para o enviador (entrega 8), o processo que tem o cofre aberto: nenhuma
 * rota da API a usa, e um teste confirma-o.
 * @param {any} ligacao
 * @param {{ cofre: import('../../infra/facturacao/CofreAberto.js').CofreAberto, assinador?: Assinador }} opcoes
 */
export function assinarDocumentos(ligacao, { cofre, assinador = new Assinador() }) {
  return new AssinarDocumentos({ repositorio: new RepositorioChavesFiscais(ligacao, ligacao.contexto), cofre, assinador, resumir, gerarChave: () => ChavePrivada.gerar() });
}
