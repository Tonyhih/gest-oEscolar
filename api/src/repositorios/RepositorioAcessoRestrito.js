import { RepositorioBase } from './RepositorioBase.js';

/**
 * O SQL do acesso restrito do administrador (Fase 3): sessões com o acesso aberto e a definição do pedido
 * assinado obrigatório. Responsabilidade única: só ler e gravar.
 */
export class ConsultasAcessoRestrito {
  #q;
  #cliente;

  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /** Sobre uma ligação (o middleware das rotas da palavra-passe dos directores). */
  static de(bd) { return new ConsultasAcessoRestrito(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0]; }

  /** A sessão aberta (com o fim), ou undefined. */
  aberto(jti, utilizadorId) {
    return this.#um('SELECT ate FROM acessos_restritos WHERE jti = $1 AND utilizador_id = $2 AND ate > now()', [jti, utilizadorId]);
  }

  async hashDaPalavraPasse(utilizadorId) {
    return (await this.#um('SELECT palavra_passe_hash FROM utilizadores WHERE id = $1', [utilizadorId]))?.palavra_passe_hash;
  }

  /** Abre (ou prolonga) o acesso nesta sessão e limpa os registos com mais de um dia; devolve até quando. */
  async abrir(jti, utilizadorId, minutos) {
    await this.#q(`DELETE FROM acessos_restritos WHERE ate < now() - interval '1 day'`);
    return (await this.#um(`
      INSERT INTO acessos_restritos (jti, utilizador_id, ate) VALUES ($1, $2, now() + make_interval(mins => $3))
      ON CONFLICT (jti) DO UPDATE SET aberto_em = now(), ate = EXCLUDED.ate
      RETURNING ate`, [jti, utilizadorId, minutos])).ate;
  }

  async fechar(jti, utilizadorId) {
    await this.#q('DELETE FROM acessos_restritos WHERE jti = $1 AND utilizador_id = $2', [jti, utilizadorId]);
  }

  /** O valor actual, bloqueado até ao fim da transacção. */
  async pedidoObrigatorio() {
    return (await this.#um('SELECT pedido_assinado_obrigatorio FROM plataforma_definicoes FOR UPDATE')).pedido_assinado_obrigatorio;
  }

  async definirPedidoObrigatorio(valor, utilizadorId) {
    await this.#q('UPDATE plataforma_definicoes SET pedido_assinado_obrigatorio = $1, actualizado_por = $2, actualizado_em = now()',
      [valor, utilizadorId]);
  }
}

/** Repositório do acesso restrito (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioAcessoRestrito extends RepositorioBase {
  #consultas = new ConsultasAcessoRestrito((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasAcessoRestrito) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasAcessoRestrito(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
