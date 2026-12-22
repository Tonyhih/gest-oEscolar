/**
 * O SQL da página pública de verificação dos documentos (decisão 7): sem sessão nem escola, só a função
 * verificar_documento (migração 046), que devolve o mínimo de um documento com aquele código. Responsabilidade
 * única: só ler. Como o cabeçalho, só tem a forma `.de(bd)`: corre sobre a ligação do pedido, sem contexto de escola.
 */
export class ConsultasVerificacao {
  #q;

  constructor(q) { this.#q = q; }

  static de(bd) { return new ConsultasVerificacao(async (sql, p) => (await bd.query(sql, p)).rows); }

  async documento(codigo) {
    return (await this.#q('SELECT * FROM verificar_documento($1)', [codigo]))[0] ?? null;
  }
}
