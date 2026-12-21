// Casos de uso da autenticação (Fase 3, RF05–RF06): raiz de composição do módulo. Cada pedido monta os seus
// sobre a ligação do pedido (req.bd), no contexto de sistema nas entradas públicas e no da escola do utilizador
// depois. Sem contentor de injecção: as dependências criam-se aqui, à mão.
import { RepositorioAutenticacao, ConsultasAutenticacao } from '../../repositorios/RepositorioAutenticacao.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { chaveEntrada, comBloqueio } from '../../services/tentativas.js';
import { comparar, gerarHash, gastarTempo, codigoProvisorio } from '../../infra/seguranca/credenciais.js';
import { EmissorDeTokens } from '../../infra/seguranca/tokens.js';
import { normalizarTelefone, telefoneValido } from '../../util/telefone.js';
import { Sessoes } from './Sessoes.js';
import {
  Entrar, SessaoActual, RenovarSessao, IniciarSessaoDaConta, AlterarPalavraPasse, TerminarSessao, TerminarSessaoPendente,
} from './Autenticacao.js';

export {
  Sessoes, Entrar, SessaoActual, RenovarSessao, IniciarSessaoDaConta, AlterarPalavraPasse, TerminarSessao, TerminarSessaoPendente,
};

const relogio = { agoraEmSegundos: () => Math.floor(Date.now() / 1000) };

/** As sessões com a configuração da API (segredo e duração do token). */
export const sessoesDe = (config) => new Sessoes({ tokens: new EmissorDeTokens(config), relogio });

/** As dependências dos casos de uso da autenticação, sobre a ligação do pedido. */
export function dependenciasAutenticacao(ligacao, config) {
  return {
    repositorio: new RepositorioAutenticacao(ligacao, ligacao.contexto),
    ligacao,
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    credenciais: { comparar, gerarHash, gastarTempo, codigoProvisorio },
    sessoes: sessoesDe(config),
    tentativas: { chaveEntrada, comBloqueio },
    telefone: { normalizar: normalizarTelefone, valido: telefoneValido },
  };
}

/** Os casos de uso da autenticação de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoAutenticacao(ligacao, config) {
  const deps = dependenciasAutenticacao(ligacao, config);
  return {
    get entrar() { return new Entrar(deps); },
    get eu() { return new SessaoActual(deps); },
    get renovar() { return new RenovarSessao(deps); },
    get iniciarSessaoDaConta() { return new IniciarSessaoDaConta(deps); },
    get alterarPalavraPasse() { return new AlterarPalavraPasse(deps); },
    get sair() { return new TerminarSessao(deps); },
    get sairPendente() { return new TerminarSessaoPendente(deps); },
  };
}

// Para o middleware e para os acessos ao portal, que precisam destes passos fora de um caso de uso.

/** Verifica o token: algoritmo fixo, emissor e audiência (RFC 8725). */
export const verificarToken = (config, token) => sessoesDe(config).verificar(token);

/** Token e dados da sessão de um utilizador já verificado. */
export const iniciarSessao = (config, utilizador, opcoes) => sessoesDe(config).iniciar(utilizador, opcoes);

/** O utilizador da sessão, lido da base de dados (perfil, escola e estado nunca vêm do token), ou undefined. */
export const carregarUtilizador = (bd, id) => ConsultasAutenticacao.de(bd).utilizador(id);

/** O token já foi terminado com «Sair»? */
export const sessaoTerminada = async (bd, jti) => (jti ? ConsultasAutenticacao.de(bd).sessaoTerminada(jti) : false);
