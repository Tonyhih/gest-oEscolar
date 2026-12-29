import { RepositorioBase } from './RepositorioBase.js';
import { consultaPreparada } from '../infra/ligacao.js';

const SQL_CONTA = `SELECT u.id, u.perfil, u.nome_utilizador, u.palavra_passe_hash, u.estado, u.trocar_palavra_passe, u.senha_gerida, e.estado AS escola_estado
  FROM utilizadores u LEFT JOIN escolas e ON e.id = u.escola_id`;

const SQL_UTILIZADOR = `SELECT u.id, u.nome, u.email, u.telefone, u.perfil, u.escola_id, u.estado, u.trocar_palavra_passe, u.sessao_versao,
            u.nome_utilizador, u.senha_gerida, u.email_confirmado_em,
            e.nome AS escola_nome, e.estado AS escola_estado, coalesce(f.activa, false) AS facturacao, p.id AS professor_id,
            coalesce((SELECT array_agg(t.id::text) FROM turmas t WHERE t.director_turma_id = p.id), '{}'::text[])
              AS turmas_dirigidas
     FROM utilizadores u
     LEFT JOIN escolas e     ON e.id = u.escola_id
     LEFT JOIN facturacao_escolas f ON f.escola_id = e.id
     LEFT JOIN professores p ON p.utilizador_id = u.id
     WHERE u.id = $1`;

/** A linha da base de dados como o utilizador da sessão (`req.utilizador`). */
const comoUtilizador = (r) => ({
  id: r.id, nome: r.nome, email: r.email, telefone: r.telefone, perfil: r.perfil, estado: r.estado,
  escolaId: r.escola_id, escola: r.escola_id ? { id: r.escola_id, nome: r.escola_nome, estado: r.escola_estado, facturacao: r.facturacao } : null,
  professorId: r.professor_id, turmasDirigidas: r.turmas_dirigidas, trocarPalavraPasse: r.trocar_palavra_passe,
  sessaoVersao: r.sessao_versao, nomeUtilizador: r.nome_utilizador, senhaGerida: r.senha_gerida,
  emailConfirmado: Boolean(r.email_confirmado_em),
});

/**
 * O SQL da autenticação (Fase 3, RF05–RF06): contas pelo identificador, o utilizador da sessão, a palavra-passe
 * e as sessões terminadas com «Sair». Responsabilidade única: só ler e gravar; as regras estão no domínio (Entrada).
 */
export class ConsultasAutenticacao {
  #q;
  #cliente;

  /**
   * @param {(sql: string, parametros?: any[], nome?: string) => Promise<any[]>} q
   * @param {any} [cliente]  o cliente da transacção (para a auditoria)
   */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /** Sobre uma ligação ou um cliente já aberto (o middleware, antes de haver repositório do pedido). */
  static de(bd) {
    return new ConsultasAutenticacao(async (sql, p, nome) => (await (nome ? consultaPreparada(bd, nome, sql, p) : bd.query(sql, p))).rows, bd);
  }

  get cliente() { return this.#cliente; }

  contasPorEmail(email) { return this.#q(`${SQL_CONTA} WHERE lower(u.email) = lower($1)`, [email]); }
  contasPorNomeUtilizador(nome) { return this.#q(`${SQL_CONTA} WHERE u.nome_utilizador = $1`, [nome]); }
  contasPorTelefone(telefone) { return this.#q(`${SQL_CONTA} WHERE u.telefone = $1`, [telefone]); }

  /** Encarregado sem telemóvel: o utilizador gerado (n.º de processo do educando + dois algarismos). */
  encarregadosPorUtilizadorGerado(processo) {
    return this.#q(`${SQL_CONTA}
    WHERE u.perfil = 'encarregado' AND u.nome_utilizador IS NOT NULL
      AND regexp_replace(u.nome_utilizador, '[^A-Z0-9]', '', 'g') = $1 LIMIT 5`, [processo]);
  }

  alunosPorProcesso(processo) {
    return this.#q(`${SQL_CONTA} JOIN alunos a ON a.utilizador_id = u.id
    WHERE upper(regexp_replace(a.numero_processo, '[^A-Za-z0-9]', '', 'g')) = $1 AND u.perfil = 'aluno' LIMIT 5`, [processo]);
  }

  /** O utilizador da sessão (perfil, escola e estado lêem-se sempre daqui, nunca do token), ou undefined. */
  async utilizador(id) {
    const r = (await this.#q(SQL_UTILIZADOR, [id], 'auth.utilizador'))[0];
    return r ? comoUtilizador(r) : undefined;
  }

  async hashDaPalavraPasse(id) {
    return (await this.#q('SELECT palavra_passe_hash FROM utilizadores WHERE id = $1', [id]))[0]?.palavra_passe_hash;
  }

  /** Palavra-passe escolhida pela pessoa: deixa de ser a gerada pelo sistema. */
  async gravarPalavraPasse(id, hash) {
    await this.#q('UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false, senha_gerida = false WHERE id = $1', [id, hash]);
  }

  /** Primeira entrada com a palavra-passe gerada pelo sistema: fica em uso até a pessoa a mudar no perfil. */
  async marcarPrimeiraEntrada(id) {
    await this.#q('UPDATE utilizadores SET trocar_palavra_passe = false, senha_gerida = true WHERE id = $1 AND trocar_palavra_passe', [id]);
  }

  async sessaoTerminada(jti) {
    return (await this.#q(`SELECT 1 FROM sessoes_terminadas WHERE jti = $1`, [jti], 'auth.sessao-terminada')).length > 0;
  }

  async terminarSessao(jti, utilizadorId, expira) {
    await this.#q(`INSERT INTO sessoes_terminadas (jti, utilizador_id, expira) VALUES ($1, $2, to_timestamp($3)) ON CONFLICT DO NOTHING`,
      [jti, utilizadorId, expira]);
  }

  async limparSessoesExpiradas() { await this.#q(`DELETE FROM sessoes_terminadas WHERE expira < now()`); }

  /** Termina todas as sessões da conta (a versão da sessão sobe e os tokens emitidos antes deixam de valer). */
  async terminarTodasAsSessoes(id) {
    await this.#q(`UPDATE utilizadores SET sessao_versao = sessao_versao + 1 WHERE id = $1`, [id]);
  }

  /** «Sair» feito sem rede: fica terminado por 30 dias, mais do que dura qualquer sessão. */
  async terminarSessaoPendente(jti) {
    await this.#q(`INSERT INTO sessoes_terminadas (jti, expira) VALUES ($1, now() + interval '30 days') ON CONFLICT DO NOTHING`, [jti]);
  }
}

/**
 * Repositório da autenticação (Fase 3). Princípio: responsabilidade única (só persistência) e substituição de
 * Liskov (é um RepositorioBase: exige ContextoEscola, o de sistema nas entradas públicas).
 */
export class RepositorioAutenticacao extends RepositorioBase {
  #consultas = new ConsultasAutenticacao((sql, p, nome) => this.todos(sql, p, nome));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasAutenticacao) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasAutenticacao(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
