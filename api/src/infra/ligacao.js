import { ContextoEscola } from './contexto-escola.js';

/**
 * A ligação à base de dados de um pedido, sempre com um ContextoEscola. Tem a mesma interface que os
 * serviços já usam: query(sql, parametros) e transaccao(async (cliente) => ...).
 *
 * As operações correm uma de cada vez (como no PGlite dos testes): uma transacção não se mistura com
 * outras consultas do mesmo pedido. Cada implementação (PostgreSQL ou PGlite) diz como se aplica o
 * contexto (aplicar) e como se corre uma operação (executar).
 */
export class LigacaoBase {
  #contexto = ContextoEscola.nenhum();
  #fila = Promise.resolve();
  #terminada = false;
  #pendentes = 0;

  /** Muda o contexto das operações seguintes. */
  usar(contexto) {
    if (!(contexto instanceof ContextoEscola)) throw new TypeError('A ligação só aceita um ContextoEscola.');
    this.#contexto = contexto;
    return this;
  }

  get contexto() { return this.#contexto; }

  /**
   * Uma consulta. Com `nome`, as consultas mais frequentes ficam preparadas em cada ligação do
   * PostgreSQL e não voltam a ser planeadas (o plano depende do papel, por isso o PostgreSQL volta a
   * planear sozinho se o papel mudar; a escola entra no plano como parâmetro da RLS).
   */
  query(sql, parametros, nome) {
    return this.#emSerie((contexto) => this.executar(contexto, (c) => this.consultar(c, sql, parametros, nome)));
  }

  /** Corre uma consulta num cliente; o PostgreSQL usa o nome para a preparar (ver LigacaoPostgres). */
  consultar(c, sql, parametros) { return c.query(sql, parametros); }

  transaccao(fn) {
    return this.#emSerie((contexto) => this.executarTransaccao(contexto, fn));
  }

  /**
   * Devolve já o cliente ao pool, se nenhuma operação estiver em curso ou à espera; a operação seguinte
   * (se houver) pede outro e volta a aplicar o contexto. Usa-se antes de esperas longas sem a base de
   * dados, como a fila dos PDFs (fase 3): sem isto, 10 pedidos de PDF à espera prendiam as 10 ligações
   * e as notas ficavam paradas. Dentro de uma transacção não faz nada.
   */
  pausar() {
    if (this.#terminada || this.#pendentes > 0) return Promise.resolve();
    return this.suspender();
  }

  /** Espera pelas operações em curso e devolve a ligação. As operações pedidas depois falham. */
  async libertar() {
    let ultima;
    do { ultima = this.#fila; await ultima; } while (ultima !== this.#fila);
    if (this.#terminada) return;
    this.#terminada = true;
    await this.devolver();
  }

  async #emSerie(fn) {
    if (this.#terminada) throw new Error('A ligação deste pedido já foi devolvida.');
    const contexto = this.#contexto;
    const anterior = this.#fila;
    let liberta;
    this.#fila = new Promise((r) => { liberta = r; });
    this.#pendentes += 1;
    try {
      await anterior;
      if (this.#terminada) throw new Error('A ligação deste pedido já foi devolvida.');
      return await fn(contexto);
    } finally {
      this.#pendentes -= 1;
      liberta();
    }
  }

  // Cada base de dados implementa executar(contexto, fn), que corre fn(cliente) com o contexto aplicado
  async executar() { throw new Error('Não implementado.'); }

  /** BEGIN / COMMIT à volta de fn(cliente), com o contexto aplicado. */
  executarTransaccao(contexto, fn) {
    return this.executar(contexto, async (c) => {
      await c.query('BEGIN');
      try {
        const resultado = await fn(c);
        await c.query('COMMIT');
        return resultado;
      } catch (erro) {
        await c.query('ROLLBACK').catch(() => {});
        throw erro;
      }
    });
  }

  async devolver() {}

  /** Devolve o cliente ao pool sem terminar a ligação (ver pausar). */
  async suspender() {}
}

/** Corre fn com uma ligação no contexto dado e devolve-a no fim (scripts, arranque e testes). */
export async function comContexto(bd, contexto, fn) {
  const ligacao = bd.ligacao().usar(contexto);
  try {
    return await fn(ligacao);
  } finally {
    await ligacao.libertar();
  }
}

/**
 * Consulta frequente, preparada quando corre na ligação do pedido. Com outro cliente (por exemplo dentro
 * de uma transacção) é uma consulta normal: o terceiro argumento de query não é o nome em todo o lado.
 */
export function consultaPreparada(bd, nome, sql, parametros) {
  return bd instanceof LigacaoBase ? bd.query(sql, parametros, nome) : bd.query(sql, parametros);
}
