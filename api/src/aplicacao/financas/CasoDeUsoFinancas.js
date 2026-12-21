/**
 * Base dos casos de uso das cobranças e dos pagamentos (fase 4). Dependências (injecção manual):
 *   repositorio  RepositorioFinancas da ligação do pedido
 *   avisos       { recibo(executor, escolaId, dados) }
 *   relogio      { hoje(): 'aaaa-mm-dd' }
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, se a escrita não for numa transacção) e o observador grava-o.
 */
export class CasoDeUsoFinancas {
  constructor({ repositorio, avisos, relogio }) {
    this.repositorio = repositorio;
    this.avisos = avisos;
    this.relogio = relogio;
  }
}
