import pg from 'pg';
import { LigacaoBase } from '../infra/ligacao.js';
import { PAPEL_PLATAFORMA } from '../infra/contexto-escola.js';
import { PAPEL_APP } from '../bd/permissoes.js';

const { Pool, types } = pg;

// numeric (OID 1700) chega como texto; convertemos para número só na leitura.
// Os cálculos de notas são feitos em numeric na base de dados, sem erros de vírgula flutuante.
types.setTypeParser(1700, (valor) => (valor === null ? null : Number(valor)));
// date (OID 1082) fica como texto 'aaaa-mm-dd', sem conversões de fuso horário
types.setTypeParser(1082, (valor) => valor);

/**
 * Ligação de um pedido ao PostgreSQL: um cliente do pool, pedido só na primeira operação e devolvido no
 * fim do pedido. O contexto (papel e app.escola_id) fica na sessão desse cliente e é reposto antes de o
 * devolver ao pool. As consultas fora de uma transacção continuam a ser confirmadas uma a uma, como antes.
 */
class LigacaoPostgres extends LigacaoBase {
  #pool;
  #trocarPapeis;
  #cliente = null;
  #aplicado = null;

  constructor(pool, trocarPapeis) {
    super();
    this.#pool = pool;
    this.#trocarPapeis = trocarPapeis;
  }

  async executar(contexto, fn) {
    if (!this.#cliente) this.#cliente = await this.#pool.connect();
    if (!contexto.igual(this.#aplicado)) {
      const papeis = await this.#trocarPapeis();
      const papel = !papeis ? '' : contexto.todasAsEscolas ? `SET ROLE ${PAPEL_PLATAFORMA}; ` : 'RESET ROLE; ';
      // O valor é um UUID validado pelo ContextoEscola (ou vazio): pode ir no texto do SQL
      await this.#cliente.query(`${papel}SELECT set_config('app.escola_id', '${contexto.valorEscola}', false)`);
      this.#aplicado = contexto;
    }
    return fn(this.#cliente);
  }

  consultar(c, sql, parametros, nome) {
    return nome ? c.query({ name: nome, text: sql, values: parametros }) : c.query(sql, parametros);
  }

  // Entre pedidos e em pausa: o cliente sai já da ligação (uma operação nova pede outro ao pool)
  suspender() { return this.devolver(); }

  async devolver() {
    const cliente = this.#cliente;
    if (!cliente) return;
    this.#cliente = null;
    this.#aplicado = null;
    try {
      // Nunca volta ao pool com o papel da plataforma ou com a escola deste pedido
      await cliente.query(`${(await this.#trocarPapeis()) ? 'RESET ROLE; ' : ''}SELECT set_config('app.escola_id', '', false)`);
      cliente.release();
    } catch (erro) {
      cliente.release(erro); // o pool fecha este cliente
    }
  }
}

/**
 * Cria o acesso à base de dados usado pela aplicação:
 *   bd.ligacao()                            → ligação de um pedido (usar(contexto), query, transaccao, libertar)
 *   bd.query(sql, parametros)               → sem contexto: com a RLS, não vê linhas de nenhuma escola
 *   bd.transaccao(async (cliente) => ...)   → BEGIN / COMMIT / ROLLBACK, também sem contexto
 */
export function criarBdPostgres({ databaseUrl, producao, poolMax = 10 }) {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: producao ? { rejectUnauthorized: true } : false,
    max: poolMax,
  });
  // Os papéis só se trocam quando a API está ligada como pjschool_app. Ligada como dono das tabelas
  // (desenvolvimento antigo), a RLS não se aplica ao dono e não há papel para onde trocar.
  let comoApp;
  const trocarPapeis = () => (comoApp ??= pool.query('SELECT session_user AS u')
    .then(({ rows }) => rows[0].u === PAPEL_APP)
    .catch((erro) => { comoApp = undefined; throw erro; }));

  return {
    ligacao: () => new LigacaoPostgres(pool, trocarPapeis),
    query: (sql, parametros) => pool.query(sql, parametros),
    async transaccao(fn) {
      const cliente = await pool.connect();
      try {
        await cliente.query('BEGIN');
        const resultado = await fn(cliente);
        await cliente.query('COMMIT');
        return resultado;
      } catch (erro) {
        await cliente.query('ROLLBACK');
        throw erro;
      } finally {
        cliente.release();
      }
    },
    fechar: () => pool.end(),
  };
}
