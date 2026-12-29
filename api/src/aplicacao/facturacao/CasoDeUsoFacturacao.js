import { SemPermissao, regra } from '../../dominio/partilhado/erros.js';

/**
 * Base dos casos de uso da ligação à PJ Facturação (RF122). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioFacturacao da ligação do pedido
 *   pjf          o cliente da PJ Facturação, ou null se o servidor não a tem configurada
 *   pausar       devolve a ligação à base antes de se esperar pela rede
 *   tratar       (escolaId) trata já dos pedidos e das novidades da escola
 *   portal       { alunosPermitidos(u), exigirPropinasVisiveis(u) }
 *   agora        () => Date
 */
export class CasoDeUsoFacturacao {
  constructor({ repositorio, pjf, pausar, tratar, portal, agora = () => new Date() }) {
    Object.assign(this, { repositorio, pjf, pausar, tratar, portal, agora });
  }

  get consultas() { return this.repositorio.consultas; }

  /** A escola, se a administração da plataforma lhe ligou o interruptor. */
  async escolaActiva(u, consultas = this.consultas, opcoes = {}) {
    const escola = await consultas.escola(u.escolaId, opcoes);
    if (!escola?.activa) throw new SemPermissao('A facturação ainda não está activa nesta escola. Fale com a administração do PJschool.');
    return escola;
  }

  exigirConfigurada() {
    if (!this.pjf) throw regra('Este servidor ainda não está preparado para falar com a PJ Facturação. Fale com a administração do PJschool.');
  }
}
