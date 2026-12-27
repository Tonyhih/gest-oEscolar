/**
 * Base dos casos de uso das cobranças e dos pagamentos (fase 4). Dependências (injecção manual):
 *   repositorio  RepositorioFinancas da ligação do pedido
 *   facturacao   FacturacaoDosPagamentos: a factura-recibo que nasce com o pagamento, nas escolas que facturam pelo PJschool
 *   correccao    CorreccaoDeDocumentos: a nota de crédito que sai quando se anula um pagamento com factura
 *   relogio      { hoje(): 'aaaa-mm-dd' }
 *
 * Auditoria e avisos (Fase 4, F4.2 e F4.3): os casos de uso registam o evento na unidade de trabalho (ou publicam-no
 * com repositorio.publicar, se a escrita não for numa transacção) e os observadores gravam a auditoria e avisam o
 * encarregado do recibo.
 */
export class CasoDeUsoFinancas {
  constructor({ repositorio, facturacao, correccao, relogio }) {
    this.repositorio = repositorio;
    this.facturacao = facturacao;
    this.correccao = correccao;
    this.relogio = relogio;
  }
}
