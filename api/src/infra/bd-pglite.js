import { LigacaoBase } from './ligacao.js';
import { ContextoEscola, PAPEL_PLATAFORMA } from './contexto-escola.js';
import { PAPEL_APP } from '../bd/permissoes.js';

/**
 * Ligação de um pedido ao PGlite (testes e demonstração em memória). O PGlite tem uma só sessão, por isso
 * cada operação é uma transacção própria com o contexto local (SET LOCAL ROLE e set_config(..., true)):
 * dois pedidos ao mesmo tempo nunca vêem o contexto um do outro.
 */
class LigacaoPglite extends LigacaoBase {
  #pglite;

  constructor(pglite) {
    super();
    this.#pglite = pglite;
  }

  executar(contexto, fn) {
    return this.#pglite.transaction(async (tx) => {
      await tx.exec(`SET LOCAL ROLE ${contexto.todasAsEscolas ? PAPEL_PLATAFORMA : PAPEL_APP}`);
      await tx.query(`SELECT set_config('app.escola_id', $1, true)`, [contexto.valorEscola]);
      return fn(tx);
    });
  }

  // A transacção do PGlite já é a transacção pedida
  executarTransaccao(contexto, fn) { return this.executar(contexto, fn); }
}

/**
 * Adapta o PGlite à interface da aplicação (a mesma de config/bd.js). Os papéis pjschool_app e
 * pjschool_plataforma têm de existir (ver criarPapeisPglite).
 */
export function adaptarPglite(pglite) {
  const ligacao = () => new LigacaoPglite(pglite);
  return {
    ligacao,
    // Sem contexto, como em produção: com a RLS não vê linhas de nenhuma escola
    query: (sql, p) => ligacao().usar(ContextoEscola.nenhum()).query(sql, p),
    transaccao: (fn) => ligacao().usar(ContextoEscola.nenhum()).transaccao(fn),
    fechar: () => pglite.close(),
  };
}
