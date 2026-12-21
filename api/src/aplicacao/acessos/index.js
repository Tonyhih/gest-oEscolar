// Casos de uso dos acessos ao portal (Fase 3): raiz de composição do módulo. Cada pedido monta os seus
// sobre a ligação do pedido (req.bd), que já está no ContextoEscola certo (o da escola do utilizador, ou o
// de sistema nas entradas públicas). Sem contentor de injecção: as dependências criam-se aqui, à mão.
import { RepositorioAcessos } from '../../repositorios/RepositorioAcessos.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { encarregadoPorTelefone } from '../pessoas/partilhado.js';
import { exigirEncarregadoDaTurmaDirigida } from '../direccaoTurma/index.js';
import { codigoProvisorio, gastarTempo, gerarHash, gerarSenha } from '../../infra/seguranca/credenciais.js';
import { carregarUtilizador, iniciarSessao } from '../autenticacao/index.js';
import { chaveEntrada, comBloqueio } from '../../services/tentativas.js';
import { normalizarTelefone } from '../../util/telefone.js';
import {
  ProcurarPorTelefone, GerarCodigoEncarregado, CodigoNaMatricula, CriarUtilizadorEncarregado, EstadoAcessosTurma,
  GerarCodigosTurma,
} from './AcessosEncarregados.js';
import { GerarCodigoAluno, GerarCodigosAlunosTurma } from './AcessosAlunos.js';
import {
  ActivarConta, RecuperarConta, ActivarContaAluno, RecuperarContaAluno, EntrarComCodigoAntigo, RecuperacaoNaPrimeiraEntrada,
} from './EntradaPortal.js';
import { PedirAcesso, ListarPedidosAcesso, ResolverPedidoAcesso, ContarPedidosAcesso } from './PedidosAcesso.js';

export {
  ProcurarPorTelefone, GerarCodigoEncarregado, CodigoNaMatricula, CriarUtilizadorEncarregado, EstadoAcessosTurma,
  GerarCodigosTurma, GerarCodigoAluno, GerarCodigosAlunosTurma, ActivarConta, RecuperarConta, ActivarContaAluno,
  RecuperarContaAluno, EntrarComCodigoAntigo, RecuperacaoNaPrimeiraEntrada, PedirAcesso, ListarPedidosAcesso,
  ResolverPedidoAcesso, ContarPedidosAcesso,
};

/**
 * As dependências dos casos de uso dos acessos, sobre a ligação do pedido.
 * @param {import('../../infra/ligacao.js').LigacaoBase} ligacao
 * @param {{ chave?: Buffer, config?: object }} [opcoes]  chave dos HMAC dos códigos e configuração (para a sessão)
 */
export function dependenciasAcessos(ligacao, { chave, config } = {}) {
  return {
    repositorio: new RepositorioAcessos(ligacao, ligacao.contexto),
    ligacao,
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
    credenciais: { gerarHash, gerarSenha, codigoProvisorio, gastarTempo },
    sessoes: { carregarUtilizador, iniciarSessao },
    tentativas: { comBloqueio, chaveEntrada },
    pessoas: { encarregadoPorTelefone, normalizarTelefone },
    direccaoTurma: { exigirEncarregadoDaTurmaDirigida },
    chave,
    config,
  };
}

/** Os casos de uso dos acessos de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoAcessos(ligacao, opcoes) {
  const deps = dependenciasAcessos(ligacao, opcoes);
  return {
    get procurarPorTelefone() { return new ProcurarPorTelefone(deps); },
    get codigoEncarregado() { return new GerarCodigoEncarregado(deps); },
    get codigoNaMatricula() { return new CodigoNaMatricula(deps); },
    get utilizadorEncarregado() { return new CriarUtilizadorEncarregado(deps); },
    get estadoTurma() { return new EstadoAcessosTurma(deps); },
    get codigosTurma() { return new GerarCodigosTurma(deps); },
    get codigoAluno() { return new GerarCodigoAluno(deps); },
    get codigosAlunosTurma() { return new GerarCodigosAlunosTurma(deps); },
    get activar() { return new ActivarConta(deps); },
    get recuperar() { return new RecuperarConta(deps); },
    get activarAluno() { return new ActivarContaAluno(deps); },
    get recuperarAluno() { return new RecuperarContaAluno(deps); },
    get entrarComCodigoAntigo() { return new EntrarComCodigoAntigo(deps); },
    get recuperacaoNaPrimeiraEntrada() { return new RecuperacaoNaPrimeiraEntrada(deps); },
    get pedir() { return new PedirAcesso(deps); },
    get pedidos() { return new ListarPedidosAcesso(deps); },
    get resolverPedido() { return new ResolverPedidoAcesso(deps); },
    get contarPedidos() { return new ContarPedidosAcesso(deps); },
  };
}

/** Para o início da escola, que ainda não foi migrado: quantos pedidos de acesso esperam resposta. */
export const contarPedidos = (bd, escolaId) => casosDeUsoAcessos(bd).contarPedidos.executar(escolaId);
