import { proibido } from '../../dominio/partilhado/erros.js';

/**
 * Base dos casos de uso da facturação electrónica. Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioFacturacao da ligação do pedido (consultas e emTransaccao)
 *   relogio      { limite() } o último dia aceite para uma data já passada (aaaa-mm-dd)
 *   cofre        onde se guardam as chaves das escolas (CofreFechado); null se o servidor não tem a chave pública dele
 *
 * O módulo só existe para a escola que o tem ligado: cada caso de uso confirma-o primeiro, para a API recusar
 * mesmo que alguém chame a rota sem passar pelo ecrã.
 */
export class CasoDeUsoFacturacao {
  constructor({ repositorio, relogio, cofre = null }) {
    Object.assign(this, { repositorio, relogio, cofre });
  }

  get consultas() { return this.repositorio.consultas; }

  async exigirLigada(consultas, escolaId) {
    if (!(await consultas.ligada(escolaId))) throw proibido('A facturação electrónica não está ligada nesta escola.');
  }
}
