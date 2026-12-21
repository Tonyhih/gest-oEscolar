import { RepositorioBase } from './RepositorioBase.js';

/**
 * O SQL do histórico escolar (Fase 3, RF49). Responsabilidade única: só ler e gravar; as regras estão no domínio
 * (HistoricoEscolar).
 */
export class ConsultasHistorico {
  #q;
  #cliente;

  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /** Sobre uma ligação ou um cliente já aberto (o certificado, nos documentos). */
  static de(bd) { return new ConsultasHistorico(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  /** O histórico do aluno na escola, pela ordem das classes e dos nomes das disciplinas. */
  doAluno(alunoId, escolaId) {
    return this.#q(`
    SELECT h.classe_codigo, h.ano_lectivo, h.escola_origem, h.disciplina_id, d.nome AS disciplina, d.sigla, h.nota_final,
           cc.ordem
    FROM historico_escolar h
    JOIN disciplinas d ON d.id = h.disciplina_id
    JOIN classes_catalogo cc ON cc.codigo = h.classe_codigo
    WHERE h.aluno_id = $1 AND h.escola_id = $2
    ORDER BY cc.ordem, d.nome`, [alunoId, escolaId]);
  }

  /** O aluno tem a classe numa matrícula do sistema (não anulada)? */
  async classeNoSistema(alunoId, classe) {
    return (await this.#q(`
    SELECT 1 FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
    WHERE m.aluno_id = $1 AND m.estado <> 'anulada' AND c.codigo = $2`, [alunoId, classe])).length > 0;
  }

  notasGravadas(alunoId, classe) {
    return this.#q('SELECT disciplina_id, nota_final FROM historico_escolar WHERE aluno_id = $1 AND classe_codigo = $2', [alunoId, classe]);
  }

  /** Substituição completa da classe (o histórico não é um registo das pautas, por isso pode apagar-se). */
  async substituirClasse({ escolaId, alunoId, classe, anoLectivo, escolaOrigem, notas, lancadoPor }) {
    await this.#q('DELETE FROM historico_escolar WHERE aluno_id = $1 AND classe_codigo = $2', [alunoId, classe]);
    for (const n of notas) {
      await this.#q(`
        INSERT INTO historico_escolar (escola_id, aluno_id, classe_codigo, ano_lectivo, escola_origem, disciplina_id, nota_final, lancado_por)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [escolaId, alunoId, classe, anoLectivo, escolaOrigem ?? null, n.disciplina, n.notaFinal, lancadoPor]);
    }
  }

  /** As notas de uma classe com o nome da disciplina e o ano lectivo, para o certificado. */
  notasDaClasse(alunoId, classe) {
    return this.#q(`
    SELECT h.disciplina_id, d.nome, h.nota_final, h.ano_lectivo FROM historico_escolar h JOIN disciplinas d ON d.id = h.disciplina_id
    WHERE h.aluno_id = $1 AND h.classe_codigo = $2 ORDER BY d.nome`, [alunoId, classe]);
  }
}

/** Repositório do histórico escolar (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioHistorico extends RepositorioBase {
  #consultas = new ConsultasHistorico((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasHistorico) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasHistorico(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
