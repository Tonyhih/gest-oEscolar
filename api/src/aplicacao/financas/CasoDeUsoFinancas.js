/**
 * Base dos casos de uso das cobranças e dos pagamentos (fase 4). Dependências (injecção manual):
 *   repositorio  RepositorioFinancas da ligação do pedido
 *   auditoria    { registar(executor, u, registo) }
 *   avisos       { recibo(executor, escolaId, dados) }
 *   relogio      { hoje(): 'aaaa-mm-dd' }
 */
export class CasoDeUsoFinancas {
  constructor({ repositorio, auditoria, avisos, relogio }) {
    this.repositorio = repositorio;
    this.auditoria = auditoria;
    this.avisos = avisos;
    this.relogio = relogio;
  }
}
