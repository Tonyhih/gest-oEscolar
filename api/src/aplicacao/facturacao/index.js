// Casos de uso da facturação electrónica: raiz de composição do módulo na API. Assinar e enviar não é daqui, é do enviador
// (envio/index.js), e nada do que a API usa lá chega. Cada pedido monta os seus sobre a ligação do
// pedido (req.bd), já no ContextoEscola do utilizador.
import { ConsultasFacturacao, RepositorioFacturacao } from '../../repositorios/RepositorioFacturacao.js';
import { ConsultasDocumentosFiscais, RepositorioDocumentosFiscais } from '../../repositorios/RepositorioDocumentosFiscais.js';
import { RepositorioAcompanhamentoFiscal } from '../../repositorios/RepositorioAcompanhamentoFiscal.js';
import { ConsultasIntegridadeFiscal, RepositorioIntegridadeFiscal } from '../../repositorios/RepositorioIntegridadeFiscal.js';
import { ConsultasReposicoesFiscais, RepositorioReposicoesFiscais } from '../../repositorios/RepositorioReposicoesFiscais.js';
import { ConsultasSeriesFiscais } from '../../repositorios/RepositorioSeriesFiscais.js';
import { Assinador } from '../../infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../infra/facturacao/ChavePrivada.js';
import { motivoDoCodigo } from '../../infra/facturacao/codigosAgt.js';
import { explicarRejeicao } from '../../infra/facturacao/explicacaoAgt.js';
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
import { PedirPrimeirasSeries } from './PedirPrimeirasSeries.js';
import { MarcarContingenciaAvisada, MarcarDiferencaVista, TratarRecusa } from './AvisosDaComunicacao.js';
import { FacturarMesesAdiantados, FacturarPagamento } from './FacturarPendentes.js';
import { RegularizacaoDeAdiantamentos } from './RegularizacaoDeAdiantamentos.js';
import { RegistarSerie } from './RegistarSerie.js';
import { Numeracao } from './Numeracao.js';
import { FacturacaoDosPagamentos } from './FacturacaoDosPagamentos.js';
import { CorreccaoDeDocumentos } from './CorreccaoDeDocumentos.js';
import { AcompanharFacturas } from './AcompanharFacturas.js';
import { ObterFactura } from './ObterFactura.js';
import { PassarNotaDeCredito, SubstituirDocumento } from './Correccoes.js';
import { FechoDoDocumento } from './FechoDoDocumento.js';
import { RegistarReposicao } from './RegistarReposicao.js';
import { VerificarFacturas } from './VerificarFacturas.js';
import { VerificarTodasAsEscolas } from './VerificarTodasAsEscolas.js';
import { resumir } from './resumir.js';

export { ObterDadosFiscais, GravarDadosFiscais, CriarEstabelecimento, ActualizarEstabelecimento, ListarRubricasFiscais, GravarRubricasFiscais,
  RegistarSerie, Numeracao, FacturacaoDosPagamentos, FechoDoDocumento, VerificarFacturas, VerificarTodasAsEscolas,
  GuardarChave, CorreccaoDeDocumentos, AcompanharFacturas, ObterFactura, PassarNotaDeCredito, SubstituirDocumento,
  PedirPrimeirasSeries, MarcarContingenciaAvisada, MarcarDiferencaVista, TratarRecusa, RegistarReposicao, FacturarPagamento, FacturarMesesAdiantados, RegularizacaoDeAdiantamentos };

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

/** Para as finanças: as facturas que nascem com cada pagamento. */
export function facturacaoDosPagamentos(ligacao) {
  return new FacturacaoDosPagamentos({
    leitura: { facturacao: new RepositorioFacturacao(ligacao, ligacao.contexto).consultas, documentos: new RepositorioDocumentosFiscais(ligacao, ligacao.contexto).consultas },
    naTransaccao,
  });
}

/** As consultas da emissão sobre o cliente de uma transacção já aberta. */
const naTransaccao = (cliente) => {
  const integridade = ConsultasIntegridadeFiscal.de(cliente);
  return { facturacao: ConsultasFacturacao.de(cliente), documentos: ConsultasDocumentosFiscais.de(cliente), integridade,
    reposicoes: ConsultasReposicoesFiscais.de(cliente),
    fecho: new FechoDoDocumento({ consultas: integridade, resumir }) };
};

/** As notas de crédito e os documentos que substituem os rejeitados. Trabalha sempre dentro da transacção de quem chama. */
export function correccaoDeDocumentos() { return new CorreccaoDeDocumentos({ naTransaccao }); }

/** As facturas dos meses pagos adiantados, quando começam. Trabalha sempre dentro da transacção de quem chama. */
export function regularizacaoDeAdiantamentos() { return new RegularizacaoDeAdiantamentos({ naTransaccao }); }

/** O que a AGT recusou ou ainda não recebeu, em números, para o início do director; null se não houver nada ou o módulo estiver desligado. */
export function facturasPorResolver(ligacao, escolaId) {
  return new AcompanharFacturas(dependenciasAcompanhamento(ligacao)).porResolver(escolaId);
}

const dependenciasAcompanhamento = (ligacao) => ({ ...dependenciasFacturacao(ligacao), acompanhamento: new RepositorioAcompanhamentoFiscal(ligacao, ligacao.contexto).consultas,
  explicar: (erros) => explicarRejeicao(erros, motivoDoCodigo) });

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
    get pedirSeries() { return new PedirPrimeirasSeries({ ...deps, seriesDe: (cliente) => ConsultasSeriesFiscais.de(cliente) }); },
    get marcarContingenciaAvisada() { return new MarcarContingenciaAvisada(deps); },
    get marcarDiferencaVista() { return new MarcarDiferencaVista(deps); },
    get tratarRecusa() { return new TratarRecusa(deps); },
    get facturarPagamento() { return new FacturarPagamento({ ...deps, pagamentos: facturacaoDosPagamentos(ligacao) }); },
    get facturarMeses() { return new FacturarMesesAdiantados({ ...deps, adiantamentos: regularizacaoDeAdiantamentos() }); },
    get acompanhar() { return new AcompanharFacturas(dependenciasAcompanhamento(ligacao)); },
    get factura() { return new ObterFactura({ ...deps, documentos: new RepositorioDocumentosFiscais(ligacao, ligacao.contexto).consultas,
      integridade: new RepositorioIntegridadeFiscal(ligacao, ligacao.contexto).consultas }); },
    get passarNota() { return new PassarNotaDeCredito({ ...deps, correccao: correccaoDeDocumentos() }); },
    get substituir() { return new SubstituirDocumento({ ...deps, correccao: correccaoDeDocumentos() }); },
  };
}

/** A verificação das facturas da escola da ligação. */
export function verificarFacturas(ligacao) {
  return new VerificarFacturas({ consultas: new RepositorioIntegridadeFiscal(ligacao, ligacao.contexto).consultas, resumir,
    assinaturaConfere: Assinador.confere });
}

/**
 * A verificação diária: as escolas com facturas, uma de cada vez. Corre no enviador (envio/index.js) e pelo comando
 * (scripts/verificar-facturas.js). Só a lista das escolas se lê fora do contexto de cada uma.
 * @param {any} bd
 * @param {{ semVerificacaoDesde?: Date|null }} [opcoes] só as que não foram verificadas desde então; sem isto, todas
 */
export function verificacaoDiaria(bd, { semVerificacaoDesde = null } = {}) {
  return new VerificarTodasAsEscolas({
    escolas: () => comContexto(bd, ContextoEscola.plataforma(), (l) => new RepositorioIntegridadeFiscal(l, l.contexto).consultas.escolasAVerificar(semVerificacaoDesde)),
    verificar: (id) => comContexto(bd, ContextoEscola.daEscola(id), (l) => verificarFacturas(l).executar(id)),
  });
}

/** Regista que se repôs uma cópia da base (scripts/registar-reposicao.js). Só a lista das escolas se lê fora do contexto de cada uma. */
export function registarReposicao(bd) {
  return new RegistarReposicao({
    escolas: () => comContexto(bd, ContextoEscola.plataforma(), (l) => new RepositorioReposicoesFiscais(l, l.contexto).consultas.escolasComSeries()),
    abrir: (id, dados) => comContexto(bd, ContextoEscola.daEscola(id), (l) => new RepositorioReposicoesFiscais(l, l.contexto).emTransaccao(({ reposicoes }) => reposicoes.abrir(id, dados))),
  });
}
