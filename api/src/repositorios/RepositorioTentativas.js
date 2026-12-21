/**
 * O SQL do contador de tentativas de entrada (Fase 3). As entradas correm antes de haver sessão, sobre a ligação
 * ou o cliente que o caso de uso já tem; por isso só há a forma `.de(bd)`. Responsabilidade única: só contar.
 */
export class ConsultasTentativas {
  #q;

  constructor(q) { this.#q = q; }

  static de(bd) { return new ConsultasTentativas(async (sql, p) => (await bd.query(sql, p)).rows); }

  /** Há alguma destas chaves bloqueada agora? */
  async algumaBloqueada(chaves) {
    return (await this.#q('SELECT 1 FROM tentativas_entrada WHERE chave = ANY($1) AND bloqueado_ate > now()', [chaves])).length > 0;
  }

  /** Mais uma falha; recomeça a contar se a última foi antes da janela. Devolve as falhas contadas. */
  async somarFalha(chave, janelaMinutos) {
    return (await this.#q(`
    INSERT INTO tentativas_entrada AS t (chave, falhas, ultima_falha) VALUES ($1, 1, now())
    ON CONFLICT (chave) DO UPDATE SET
      falhas = CASE WHEN t.ultima_falha < now() - make_interval(mins => $2) THEN 1 ELSE t.falhas + 1 END,
      ultima_falha = now()
    RETURNING falhas`, [chave, janelaMinutos]))[0].falhas;
  }

  async bloquear(chave, janelaMinutos) {
    await this.#q('UPDATE tentativas_entrada SET falhas = 0, bloqueado_ate = now() + make_interval(mins => $2) WHERE chave = $1', [chave, janelaMinutos]);
  }

  async limparAntigas() {
    await this.#q(`DELETE FROM tentativas_entrada WHERE ultima_falha < now() - interval '1 day'`);
  }

  async limpar(chaves) {
    await this.#q('DELETE FROM tentativas_entrada WHERE chave = ANY($1)', [chaves]);
  }
}
