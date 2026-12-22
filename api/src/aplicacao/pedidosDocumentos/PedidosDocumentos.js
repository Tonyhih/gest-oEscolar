import { PedidoDocumento, EstadoPedidoDocumento } from '../../dominio/pedidosDocumentos/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso dos pedidos de documentos (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioPedidosDocumentos da ligação do pedido (consultas)
 *   apresentar   (linha) => o pedido como a API o devolve
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoPedidosDocumentos {
  constructor({ repositorio, apresentar }) {
    Object.assign(this, { repositorio, apresentar });
  }

  get consultas() { return this.repositorio.consultas; }

  async pedido(u, id) {
    const r = await this.consultas.pedido(id, u.escolaId);
    PedidoDocumento.existe(r, 'Pedido');
    return this.apresentar(r);
  }
}

/** Pedidos da escola; por omissão os que ainda não foram entregues nem cancelados (os mais antigos primeiro). */
export class ListarPedidosDocumentos extends CasoDeUsoPedidosDocumentos {
  async executar(u, { estado, aluno }) {
    const linhas = await this.consultas.listar(u.escolaId, { ...PedidoDocumento.filtroDeEstado(estado), aluno });
    const contagem = PedidoDocumento.contagem(await this.consultas.contagemPorEstado(u.escolaId));
    return { pedidos: linhas.map(this.apresentar), contagem };
  }
}

export class CriarPedidoDocumento extends CasoDeUsoPedidosDocumentos {
  async executar(u, d) {
    PedidoDocumento.existe(await this.consultas.alunoDaEscola(d.aluno, u.escolaId), 'Aluno');
    PedidoDocumento.exigirDescricao(d);
    const id = await this.consultas.inserir(u.escolaId, PedidoDocumento.limpo(d), u.id);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'pedido_documento', entidadeId: id, accao: 'criar', depois: { tipo: d.tipo, aluno: d.aluno } }));
    return this.pedido(u, id);
  }
}

/** Muda o estado: pronto (marca a hora), entregue (marca a hora), de volta a pendente, ou cancelado. */
export class MudarEstadoPedidoDocumento extends CasoDeUsoPedidosDocumentos {
  async executar(u, id, { estado }) {
    const actual = await this.pedido(u, id);
    EstadoPedidoDocumento.de(actual.estado).passarA(estado); // State (F4.6): recusa a mudança que o estado não permite
    await this.consultas.mudarEstado(id, estado);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'pedido_documento', entidadeId: id, accao: 'mudar_estado', antes: { estado: actual.estado }, depois: { estado } }));
    return this.pedido(u, id);
  }
}
