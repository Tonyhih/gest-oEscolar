// Casos de uso do acesso restrito do administrador da plataforma (Fase 3): raiz de composição do módulo. Cada
// pedido monta os seus sobre a ligação do pedido (req.bd), no contexto da plataforma.
import { createHash } from 'node:crypto';
import { RepositorioAcessoRestrito, ConsultasAcessoRestrito } from '../../repositorios/RepositorioAcessoRestrito.js';
import { publicador } from '../observadores/index.js';
import { exigirNaoBloqueado, limparFalhas, registarFalha } from '../tentativas/index.js';
import { comparar } from '../../infra/seguranca/credenciais.js';
import { AcessoRestrito, MINUTOS_ABERTO } from '../../dominio/acessoRestrito/index.js';
import { EstadoAcessoRestrito, AbrirAcessoRestrito, FecharAcessoRestrito, DefinirPedidoObrigatorio } from './AcessoRestrito.js';

export { EstadoAcessoRestrito, AbrirAcessoRestrito, FecharAcessoRestrito, DefinirPedidoObrigatorio, MINUTOS_ABERTO };

/** O contador de tentativas erradas do acesso restrito, por administrador (o mesmo do serviço antigo). */
const chave = (u) => createHash('sha256').update(`acesso_restrito:${u.id}`).digest('hex');

/** As dependências dos casos de uso do acesso restrito, sobre a ligação do pedido. */
export function dependenciasAcessoRestrito(ligacao) {
  return {
    // Os eventos do acesso restrito vão para a auditoria pelo observador, na mesma transacção (F4.2)
    repositorio: new RepositorioAcessoRestrito(ligacao, ligacao.contexto, { publicador }),
    ligacao,
    credenciais: { comparar },
    tentativas: { chave, exigirNaoBloqueado, registarFalha, limparFalhas },
  };
}

/** Os casos de uso do acesso restrito de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoAcessoRestrito(ligacao) {
  const deps = dependenciasAcessoRestrito(ligacao);
  return {
    get estado() { return new EstadoAcessoRestrito(deps); },
    get entrar() { return new AbrirAcessoRestrito(deps); },
    get sair() { return new FecharAcessoRestrito(deps); },
    get pedidoObrigatorio() { return new DefinirPedidoObrigatorio(deps); },
  };
}

/** Para o middleware: o estado da sessão, sobre a ligação do pedido. */
export async function estado(bd, u, sessao) {
  return AcessoRestrito.estado(sessao?.jti ? await ConsultasAcessoRestrito.de(bd).aberto(sessao.jti, u.id) : null);
}
