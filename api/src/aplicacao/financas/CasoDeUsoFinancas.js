/**
 * Base dos casos de uso das cobranças e dos pagamentos (fase 4). Dependências (injecção manual):
 *   repositorio  RepositorioFinancas da ligação do pedido
 *   relogio      { hoje(): 'aaaa-mm-dd' }
 *   facturas     { dosPagamentos(ids) }  as facturas de cada pagamento (RF122); só nas leituras que as mostram
 *
 * Auditoria e avisos (Fase 4, F4.2 e F4.3): os casos de uso registam o evento na unidade de trabalho (ou publicam-no
 * com repositorio.publicar, se a escrita não for numa transacção) e os observadores gravam a auditoria e avisam o
 * encarregado do recibo.
 */
export class CasoDeUsoFinancas {
  constructor({ repositorio, relogio, facturas }) {
    this.repositorio = repositorio;
    this.relogio = relogio;
    this.facturas = facturas;
  }
}
