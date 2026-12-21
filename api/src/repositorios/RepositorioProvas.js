import { RepositorioBase } from './RepositorioBase.js';

/**
 * O SQL das datas das provas (Fase 3): ler, marcar e desmarcar por turma, disciplina e trimestre, e as próximas
 * de uma turma para o portal. Responsabilidade única: só ler e gravar.
 */
export class ConsultasProvas {
  #q;
  #cliente;

  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  /** Sobre uma ligação ou um cliente já aberto (o portal, que ainda lê por fora). */
  static de(bd) { return new ConsultasProvas(async (sql, p) => (await bd.query(sql, p)).rows, bd); }

  get cliente() { return this.#cliente; }

  datas(turmaId, disciplinaId, trimestre) {
    return this.#q('SELECT prova, to_char(data, \'YYYY-MM-DD\') AS data FROM datas_provas WHERE turma_id = $1 AND disciplina_id = $2 AND trimestre = $3',
      [turmaId, disciplinaId, trimestre]);
  }

  /** O início e o fim do trimestre (AAAA-MM-DD), ou undefined se o ano não o tiver. */
  async trimestre(anoLectivoId, numero) {
    return (await this.#q('SELECT to_char(inicio, \'YYYY-MM-DD\') AS inicio, to_char(fim, \'YYYY-MM-DD\') AS fim FROM trimestres WHERE ano_lectivo_id = $1 AND numero = $2',
      [anoLectivoId, numero]))[0];
  }

  async desmarcar(turmaId, disciplinaId, trimestre, prova) {
    await this.#q('DELETE FROM datas_provas WHERE turma_id = $1 AND disciplina_id = $2 AND trimestre = $3 AND prova = $4',
      [turmaId, disciplinaId, trimestre, prova]);
  }

  async marcar({ escolaId, turmaId, disciplinaId, trimestre, prova, data, marcadaPor }) {
    await this.#q(`
          INSERT INTO datas_provas (escola_id, turma_id, disciplina_id, trimestre, prova, data, marcada_por)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (turma_id, disciplina_id, trimestre, prova)
          DO UPDATE SET data = EXCLUDED.data, marcada_por = EXCLUDED.marcada_por, actualizado_em = now()`,
    [escolaId, turmaId, disciplinaId, trimestre, prova, data, marcadaPor]);
  }

  /** Próximas provas de uma turma (a partir de hoje), com a disciplina e o ramo. */
  proximas(turmaId, limite) {
    return this.#q(`
    SELECT to_char(p.data, 'YYYY-MM-DD') AS data, p.prova, p.trimestre, d.sigla, d.nome AS disciplina, c.ramo = 'tecnico_profissional' AS tecnico
    FROM datas_provas p JOIN disciplinas d ON d.id = p.disciplina_id
    JOIN turmas t ON t.id = p.turma_id JOIN classes c ON c.id = t.classe_id
    WHERE p.turma_id = $1 AND p.data >= current_date ORDER BY p.data, d.nome LIMIT $2`, [turmaId, limite]);
  }
}

/** Repositório das datas das provas (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioProvas extends RepositorioBase {
  #consultas = new ConsultasProvas((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasProvas) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasProvas(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
