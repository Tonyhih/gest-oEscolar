/** O pedido não falhou: ainda não é altura. */
export class AindaNao extends Error {
  constructor(mensagem, codigo) {
    super(mensagem);
    this.name = 'AindaNao';
    this.codigo = codigo;
  }
}
