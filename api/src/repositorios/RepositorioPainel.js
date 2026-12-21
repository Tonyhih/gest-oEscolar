import { RepositorioBase } from './RepositorioBase.js';

const DESIGNACAO = `cc.designacao || CASE WHEN c.ramo = 'tecnico_profissional' THEN ' (técnico)' ELSE '' END`;

/**
 * O SQL do painel do director (Fase 3): o ano lectivo, os totais, os alunos por classe e os dados da transição.
 * Responsabilidade única: só ler.
 */
export class ConsultasPainel {
  #q;

  constructor(q) { this.#q = q; }

  /** O ano lectivo pedido (da escola) ou, sem pedido, o activo. */
  async ano(escolaId, anoLectivoId) {
    const rows = anoLectivoId
      ? await this.#q('SELECT * FROM anos_lectivos WHERE id = $1 AND escola_id = $2', [anoLectivoId, escolaId])
      : await this.#q('SELECT * FROM anos_lectivos WHERE escola_id = $1 AND activo', [escolaId]);
    return rows[0];
  }

  async totais(anoId, escolaId) {
    return (await this.#q(`
    SELECT (SELECT count(*)::int FROM matriculas WHERE ano_lectivo_id = $1 AND estado = 'activa') AS alunos,
           (SELECT count(*)::int FROM turmas WHERE ano_lectivo_id = $1 AND estado = 'activo') AS turmas,
           (SELECT count(*)::int FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
             WHERE p.escola_id = $2 AND us.estado = 'activo') AS professores,
           (SELECT count(*)::int FROM faltas f JOIN matriculas m ON m.id = f.matricula_id
             WHERE m.ano_lectivo_id = $1 AND f.estado = 'injustificada') AS faltas_injustificadas`,
    [anoId, escolaId]))[0];
  }

  alunosPorClasse(anoId) {
    return this.#q(`
    SELECT ${DESIGNACAO} AS classe, t.turno, count(m.id)::int AS total
    FROM turmas t
    JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    LEFT JOIN matriculas m ON m.turma_id = t.id AND m.estado = 'activa'
    WHERE t.ano_lectivo_id = $1
    GROUP BY cc.ordem, c.ramo, cc.designacao, t.turno
    ORDER BY cc.ordem, c.ramo, t.turno`, [anoId]);
  }

  /** Uma linha por aluno (matrícula activa) e disciplina do plano, com as regras de transição da classe. */
  linhasTransicao(anoId) {
    return this.#q(`
    SELECT ${DESIGNACAO} AS classe, cc.ordem, m.id AS matricula, pd.disciplina_id,
           c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas, c.classe_de_exame,
           c.avaliacao_qualitativa, c.apenas_estagio, coalesce(pd.chave, false) AS chave, e.curso_concluido
    FROM matriculas m
    JOIN turmas t ON t.id = m.turma_id
    JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    LEFT JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
    LEFT JOIN plano_disciplinas pd ON pd.plano_id = p.id
    LEFT JOIN estagios e ON e.matricula_id = m.id
    WHERE m.ano_lectivo_id = $1 AND m.estado = 'activa'`, [anoId]);
  }

  /** As notas finais das turmas do ano (à parte, pelo plano de execução: ver Indicadores.aprovacaoPorClasse). */
  notasFinais(anoId) {
    return this.#q(`
    SELECT matricula_id, disciplina_id, nota_final FROM v_resultados_disciplina
    WHERE turma_id = ANY(ARRAY(SELECT id FROM turmas WHERE ano_lectivo_id = $1))`, [anoId]);
  }
}

/** Repositório do painel do director (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioPainel extends RepositorioBase {
  #consultas = new ConsultasPainel((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
