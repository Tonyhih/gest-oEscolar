import { RepositorioBase } from './RepositorioBase.js';

/**
 * O SQL dos avisos (Fase 3): os do portal (por aluno, lidos por conta) e os da direcção à equipa (por conta).
 * Responsabilidade única: só ler e gravar; o texto de cada aviso está no domínio (Avisos).
 */
export class ConsultasAvisos {
  #q;
  #cliente;

  /** @param {(sql: string, parametros?: any[]) => Promise<any[]>} q */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /**
   * Sobre uma ligação ou o cliente da transacção de outro módulo: os avisos criam-se dentro da transacção da
   * acção que os origina (publicar as notas, registar faltas, emitir ou anular um recibo).
   */
  static de(bd) { return new ConsultasAvisos(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  #linhas(sql, p) { return this.#q(sql, p); }

  // ------------------------------------------------------------ Portal (famílias)

  /** Cria o aviso, se ainda não houver um com a mesma chave para o aluno. */
  async criar({ escolaId, alunoId, tipo, titulo, mensagem, chave }) {
    await this.#q(`INSERT INTO avisos (escola_id, aluno_id, tipo, titulo, mensagem, chave) VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (aluno_id, chave) DO NOTHING`, [escolaId, alunoId, tipo, titulo, mensagem, chave]);
  }

  async alunosActivosDaTurma(turmaId) {
    return (await this.#linhas(`SELECT aluno_id FROM matriculas WHERE turma_id = $1 AND estado = 'activa'`, [turmaId])).map((r) => r.aluno_id);
  }

  /** As matrículas que chegaram ao limite de faltas injustificadas da escola na disciplina, no trimestre. */
  faltasNoLimite(matriculas, disciplinaId, trimestre) {
    return this.#linhas(`
    SELECT m.aluno_id, a.nome, d.nome AS disciplina, m.id AS matricula, count(*)::int AS total, e.limite_aviso_faltas AS limite
    FROM faltas f JOIN matriculas m ON m.id = f.matricula_id JOIN alunos a ON a.id = m.aluno_id
    JOIN disciplinas d ON d.id = f.disciplina_id JOIN escolas e ON e.id = f.escola_id
    WHERE f.matricula_id = ANY($1::uuid[]) AND f.disciplina_id = $2 AND f.trimestre = $3 AND f.estado = 'injustificada'
    GROUP BY m.aluno_id, a.nome, d.nome, m.id, e.limite_aviso_faltas
    HAVING count(*) >= e.limite_aviso_faltas`, [matriculas, disciplinaId, trimestre]);
  }

  /** Propinas vencidas antes de `hoje` e por pagar, que ainda não têm aviso. */
  propinasEmAtrasoSemAviso(alunos, hoje) {
    return this.#linhas(`
    SELECT c.id, c.escola_id, c.aluno_id, c.descricao, c.valor, c.vencimento, a.nome FROM cobrancas c JOIN alunos a ON a.id = c.aluno_id
    WHERE c.aluno_id = ANY($1::uuid[]) AND c.estado = 'pendente' AND c.vencimento < $2
      AND NOT EXISTS (SELECT 1 FROM avisos v WHERE v.aluno_id = c.aluno_id AND v.chave = 'propina:' || c.id)`, [alunos, hoje]);
  }

  avisosDosAlunos(alunos, utilizadorId) {
    return this.#linhas(`
    SELECT v.id, v.tipo, v.titulo, v.mensagem, v.criado_em, a.id AS aluno_id, a.nome AS aluno, (l.aviso_id IS NOT NULL) AS lido
    FROM avisos v JOIN alunos a ON a.id = v.aluno_id
    LEFT JOIN avisos_lidos l ON l.aviso_id = v.id AND l.utilizador_id = $2
    WHERE v.aluno_id = ANY($1::uuid[]) ORDER BY v.criado_em DESC LIMIT 100`, [alunos, utilizadorId]);
  }

  async marcarLidosDosAlunos(alunos, utilizadorId, avisos) {
    await this.#q(`
    INSERT INTO avisos_lidos (aviso_id, utilizador_id)
    SELECT v.id, $2 FROM avisos v WHERE v.aluno_id = ANY($1::uuid[]) AND ($3::uuid[] IS NULL OR v.id = ANY($3::uuid[]))
    ON CONFLICT DO NOTHING`, [alunos, utilizadorId, avisos]);
  }

  // ------------------------------------------------------------ Equipa da escola

  /** Cria o lembrete na conta; devolve true se foi criado agora (false se já havia um com a mesma chave). */
  async criarAvisoEquipa({ escolaId, utilizadorId, titulo, mensagem, chave, criadoPor }) {
    const criados = await this.#q(`
      INSERT INTO avisos_equipa (escola_id, utilizador_id, tipo, titulo, mensagem, chave, criado_por)
      VALUES ($1, $2, 'notas_em_falta', $3, $4, $5, $6) ON CONFLICT (utilizador_id, chave) DO NOTHING RETURNING id`,
    [escolaId, utilizadorId, titulo, mensagem, chave, criadoPor]);
    return criados.length > 0;
  }

  /** Os avisos da conta nos últimos 30 dias, do mais recente para o mais antigo. */
  avisosDaConta(utilizadorId) {
    return this.#linhas(`
    SELECT v.id, v.tipo, v.titulo, v.mensagem, v.criado_em, (v.lido_em IS NOT NULL) AS lido, us.nome AS enviado_por
    FROM avisos_equipa v LEFT JOIN utilizadores us ON us.id = v.criado_por
    WHERE v.utilizador_id = $1 AND v.criado_em > now() - interval '30 days'
    ORDER BY v.criado_em DESC LIMIT 20`, [utilizadorId]);
  }

  async marcarLidosDaConta(utilizadorId, avisos) {
    await this.#q(`
    UPDATE avisos_equipa SET lido_em = now()
    WHERE utilizador_id = $1 AND lido_em IS NULL AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))`, [utilizadorId, avisos]);
  }
}

/** Repositório dos avisos (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioAvisos extends RepositorioBase {
  #consultas = new ConsultasAvisos((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
