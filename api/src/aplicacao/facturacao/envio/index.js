// Raiz de composição do enviador (src/enviador.js), o processo que assina e envia as facturas. Está à parte da da API de
// propósito: aqui abre-se o cofre das chaves das escolas, e um teste confirma que nada do que a API usa cá chega.
import { RepositorioChavesFiscais } from '../../../repositorios/RepositorioChavesFiscais.js';
import { RepositorioEnviosFiscais } from '../../../repositorios/RepositorioEnviosFiscais.js';
import { Assinador } from '../../../infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../../infra/facturacao/ChavePrivada.js';
import { camposDoPrograma } from '../../../infra/facturacao/camposAgt.js';
import { LigacaoAgt } from '../../../infra/facturacao/agt/LigacaoAgt.js';
import { LigacaoAgtSimulada } from '../../../infra/facturacao/agt/LigacaoAgtSimulada.js';
import { ContextoEscola } from '../../../infra/contexto-escola.js';
import { comContexto } from '../../../infra/ligacao.js';
import { ultimaVezQueForam } from '../../../util/relogio.js';
import { verificacaoDiaria } from '../index.js';
import { resumir } from '../resumir.js';
import { AssinarDocumentos } from './AssinarDocumentos.js';
import { PrepararEnvio } from './PrepararEnvio.js';
import { TratarEnvio } from './TratarEnvio.js';
import { RegistarResposta } from './RegistarResposta.js';
import { RetomarEnvios } from './RetomarEnvios.js';
import { Enviador } from './Enviador.js';

export { AssinarDocumentos, PrepararEnvio, TratarEnvio, RegistarResposta, RetomarEnvios, Enviador };

const HORA_DA_VERIFICACAO = 2; // da manhã, em Angola: ninguém está a emitir

/** Uma leitura de todas as escolas, com as consultas de um repositório. */
const naPlataforma = (bd, Repositorio, fn) => comContexto(bd, ContextoEscola.plataforma(), (l) => fn(new Repositorio(l, l.contexto).consultas));

/**
 * As ligações à AGT, por ambiente. Hoje só há a simulada, para as escolas em ensaio: nos outros ambientes as facturas
 * assinam-se e esperam. Ligar à AGT verdadeira precisa de uma ordem do responsável.
 *
 * A simulada confere as assinaturas com as chaves públicas guardadas na base, porque não há portal da AGT onde as ir buscar.
 * @param {{ programa: import('../../../dominio/facturacao/index.js').ProgramaFiscal, chaveDoPrograma: ChavePrivada, bd: any, assinador?: Assinador,
 *   simulada?: Record<string, any> }} dados simulada: o que muda na simulada (as regras por confirmar, o relógio, as chaves que ela conhece)
 */
export function ligacoesAgt({ programa, chaveDoPrograma, bd, assinador = new Assinador(), simulada = {} }) {
  const softwareInfo = { softwareInfoDetail: camposDoPrograma(programa), jwsSoftwareSignature: assinador.programa(programa, chaveDoPrograma) };
  const chavesDoNif = (nif) => naPlataforma(bd, RepositorioChavesFiscais, (c) => c.publicasDoNif(nif));
  return new Map([['simulado', new LigacaoAgtSimulada({ programa: softwareInfo, assinador, chaveDoPrograma: chaveDoPrograma.publica, chavesDoNif, ...simulada })]]);
}

/** A assinatura das facturas da escola da ligação. */
export function assinarDocumentos(ligacao, { cofre, assinador = new Assinador() }) {
  return new AssinarDocumentos({ repositorio: new RepositorioChavesFiscais(ligacao, ligacao.contexto), cofre, assinador, resumir, gerarChave: () => ChavePrivada.gerar() });
}

/** Põe num envio as facturas assinadas da escola da ligação. */
export function prepararEnvio(ligacao, { ligacoes }) {
  return new PrepararEnvio({ repositorio: new RepositorioEnviosFiscais(ligacao, ligacao.contexto), resumir, assinaturaConfere: Assinador.confere,
    escrever: (ambiente, envio) => ligacoes.get(ambiente).escrever(envio), maximo: LigacaoAgt.MAXIMO_POR_ENVIO });
}

/** Entrega um envio da escola da ligação, ou pergunta o resultado. */
export function tratarEnvio(ligacao, { ligacoes, cofre }) {
  const repositorio = new RepositorioEnviosFiscais(ligacao, ligacao.contexto);
  return new TratarEnvio({ repositorio, ligacoes, cofre, registar: new RegistarResposta({ repositorio }), pausar: () => ligacao.pausar() });
}

/** Volta a pôr a andar os envios da escola da ligação (scripts/retomar-envios.js). */
export function retomarEnvios(ligacao) {
  return new RetomarEnvios({ repositorio: new RepositorioEnviosFiscais(ligacao, ligacao.contexto) });
}

/** O que há para fazer em todas as escolas. É a única parte que se lê fora do contexto de cada uma. */
export function filaDosEnvios(bd, { ambientes }) {
  return {
    porAssinar: (excepto) => naPlataforma(bd, RepositorioChavesFiscais, (c) => c.escolasPorAssinar(excepto)),
    porPreparar: (excepto) => naPlataforma(bd, RepositorioEnviosFiscais, (c) => c.porPreparar(ambientes, excepto)),
    porTratar: (limite) => naPlataforma(bd, RepositorioEnviosFiscais, (c) => c.porTratar(ambientes, limite)),
    atrasados: (horas) => naPlataforma(bd, RepositorioEnviosFiscais, (c) => c.atrasados(horas)),
  };
}

/**
 * O enviador inteiro, sobre a base de dados.
 * @param {{ bd: any, cofre: import('../../../infra/facturacao/CofreAberto.js').CofreAberto, ligacoes: Map<string, LigacaoAgt>, registo?: any }} dependencias
 */
export function criarEnviador({ bd, cofre, ligacoes, registo = console }) {
  const naEscola = (id, fn) => comContexto(bd, ContextoEscola.daEscola(id), fn);
  return new Enviador({
    fila: filaDosEnvios(bd, { ambientes: [...ligacoes.keys()] }),
    assinar: (id, excepto) => naEscola(id, (l) => assinarDocumentos(l, { cofre }).executar(id, { excepto })),
    preparar: (id, dados) => naEscola(id, (l) => prepararEnvio(l, { ligacoes }).executar(id, dados)),
    tratar: (id, envioId) => naEscola(id, (l) => tratarEnvio(l, { ligacoes, cofre }).executar(id, envioId)),
    verificar: () => verificacaoDiaria(bd, { semVerificacaoDesde: ultimaVezQueForam(HORA_DA_VERIFICACAO) }).executar(),
    registo,
  });
}
