import { camel } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { CasoDeUsoAcessos } from './CasoDeUsoAcessos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Ideia 8: o encarregado pede o acesso com o n.º de processo do educando e o telemóvel.
 * A resposta é sempre a mesma (não revela se o processo ou o número existem).
 */
export class PedirAcesso extends CasoDeUsoAcessos {
  async executar({ nome, numeroProcesso, telefone }) {
    const n = this.pessoas.normalizarTelefone(telefone);
    const consultas = this.repositorio.consultas;
    for (const a of await consultas.alunosPorProcesso(numeroProcesso.trim())) {
      if (!(await consultas.pedidoRepetido(a.id, n))) {
        await consultas.inserirPedido({ escolaId: a.escola_id, alunoId: a.id, nome, telefone: n });
      }
    }
    return { mensagem: 'Pedido recebido. A secretaria da escola vai confirmar os dados e enviar-lhe o código de activação.' };
  }
}

/** Pedidos por resolver da escola, com o encarregado registado com o mesmo número (se houver). */
export class ListarPedidosAcesso extends CasoDeUsoAcessos {
  async executar(u) {
    return camel(await this.repositorio.consultas.pedidosPendentes(u.escolaId));
  }
}

/**
 * Aprovar gera o código para o encarregado com o mesmo número na ficha do aluno. Se o número do pedido
 * não estiver na ficha, a secretaria confirma com a família e corrige primeiro a ficha.
 */
export class ResolverPedidoAcesso extends CasoDeUsoAcessos {
  async executar(u, id, { aprovar }) {
    return this.repositorio.emTransaccao(async (uow) => {
      const linha = await uow.pedidoPendenteBloqueado(id, u.escolaId);
      if (!linha) throw naoEncontrado('Pedido');
      const p = camel(linha);
      let resultado = null;
      if (aprovar) {
        if (!p.encarregado) {
          throw regra('Este número não está na ficha do aluno. Confirme com a família e acrescente-o na ficha antes de aprovar.');
        }
        resultado = await this.folhaNova(uow, u, await uow.encarregado(p.encarregado.id));
      }
      await uow.resolverPedido(id, aprovar ? 'aprovado' : 'recusado', u.id);
      uow.eventos.registar(new DadosAlterados(u, { entidade: 'pedido_acesso', entidadeId: id, accao: aprovar ? 'aprovar' : 'recusar' }));
      return { estado: aprovar ? 'aprovado' : 'recusado', acesso: resultado };
    });
  }
}

/** Para o início da secretaria: quantos pedidos esperam resposta. */
export class ContarPedidosAcesso extends CasoDeUsoAcessos {
  executar(escolaId) {
    return this.repositorio.consultas.contarPedidosPendentes(escolaId);
  }
}
