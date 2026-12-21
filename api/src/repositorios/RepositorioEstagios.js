import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

const SQL_ESTAGIO = `
  SELECT e.id, e.matricula_id AS matricula, m.turma_id AS turma, ${SQL_DESIGNACAO_TURMA} AS turma_designacao,
         json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno,
         e.entidade, e.orientador_entidade, e.orientador_escola_id AS orientador_escola, ue.nome AS orientador_escola_nome,
         e.inicio, e.fim, e.estado, e.nota, e.curso_concluido,
         json_build_object('tema', e.tfc_tema, 'orientador', e.tfc_orientador_id, 'orientadorNome', ut.nome,
                           'dataDefesa', e.tfc_data_defesa, 'juri', e.tfc_juri, 'nota', e.tfc_nota) AS tfc
  FROM estagios e
  JOIN matriculas m ON m.id = e.matricula_id
  JOIN alunos a ON a.id = m.aluno_id
  JOIN turmas t ON t.id = m.turma_id
  JOIN classes c ON c.id = t.classe_id
  JOIN classes_catalogo cc ON cc.codigo = c.codigo
  LEFT JOIN professores pe ON pe.id = e.orientador_escola_id LEFT JOIN utilizadores ue ON ue.id = pe.utilizador_id
  LEFT JOIN professores pt ON pt.id = e.tfc_orientador_id LEFT JOIN utilizadores ut ON ut.id = pt.utilizador_id`;

/**
 * O SQL dos estágios e do TFC (Fase 3, RF40–RF43). Responsabilidade única: só ler e gravar; as regras estão no
 * domínio (Estagio).
 */
export class ConsultasEstagios {
  #q;
  #cliente;

  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0]; }

  /** O estágio como a API o mostra (as datas do json_build_object vêm como texto; as colunas date como aaaa-mm-dd). */
  estagio(id) { return this.#um(`${SQL_ESTAGIO} WHERE e.id = $1`, [id]); }

  /** Os estágios da escola num ano (o activo se não for dado); o coordenador vê só os dos cursos que coordena. */
  listar(escolaId, { anoLectivo, coordenadorId }) {
    const p = [escolaId];
    let filtro = 'e.escola_id = $1';
    if (anoLectivo) { p.push(anoLectivo); filtro += ' AND m.ano_lectivo_id = $2'; }
    else filtro += ' AND m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo)';
    if (coordenadorId) {
      p.push(coordenadorId);
      filtro += ` AND t.curso_id IN (SELECT id FROM cursos WHERE coordenador_id = $${p.length})`;
    }
    return this.#q(`${SQL_ESTAGIO} WHERE ${filtro} ORDER BY a.nome`, p);
  }

  async coordenaTurma(turmaId, utilizadorId) {
    return Boolean(await this.#um(
      'SELECT 1 FROM turmas t JOIN cursos cu ON cu.id = t.curso_id WHERE t.id = $1 AND cu.coordenador_id = $2', [turmaId, utilizadorId]));
  }

  matricula(id, escolaId) {
    return this.#um(`
    SELECT m.id, m.turma_id, m.estado, c.apenas_estagio FROM matriculas m
    JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
    WHERE m.id = $1 AND m.escola_id = $2`, [id, escolaId]);
  }

  /** A linha gravada do estágio, com a turma da matrícula. */
  linha(id, escolaId) {
    return this.#um('SELECT e.*, m.turma_id FROM estagios e JOIN matriculas m ON m.id = e.matricula_id WHERE e.id = $1 AND e.escola_id = $2',
      [id, escolaId]);
  }

  async inserir(escolaId, d) {
    return (await this.#um(`
      INSERT INTO estagios (escola_id, matricula_id, entidade, orientador_entidade, orientador_escola_id, inicio, fim)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [escolaId, d.matricula, d.entidade, d.orientadorEntidade ?? null, d.orientadorEscola ?? null, d.inicio, d.fim ?? null])).id;
  }

  async actualizar(id, d, { inicio, fim }) {
    await this.#q(`
      UPDATE estagios SET entidade = coalesce($2, entidade), orientador_entidade = coalesce($3, orientador_entidade),
             orientador_escola_id = coalesce($4, orientador_escola_id), inicio = $5, fim = $6,
             estado = coalesce($7, estado), nota = CASE WHEN $8::boolean THEN $9 ELSE nota END
      WHERE id = $1`,
    [id, d.entidade ?? null, d.orientadorEntidade ?? null, d.orientadorEscola ?? null, inicio, fim,
      d.estado ?? null, d.nota !== undefined, d.nota ?? null]);
  }

  async definirTfc(id, d, dataDefesa) {
    await this.#q(`
      UPDATE estagios SET tfc_tema = coalesce($2, tfc_tema), tfc_orientador_id = coalesce($3, tfc_orientador_id),
             tfc_data_defesa = $4, tfc_juri = coalesce($5, tfc_juri),
             tfc_nota = CASE WHEN $6::boolean THEN $7 ELSE tfc_nota END
      WHERE id = $1`,
    [id, d.tema ?? null, d.orientador ?? null, dataDefesa ?? null, d.juri ?? null, d.nota !== undefined, d.nota ?? null]);
  }
}

/** Repositório dos estágios (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioEstagios extends RepositorioBase {
  #consultas = new ConsultasEstagios((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasEstagios) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasEstagios(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
