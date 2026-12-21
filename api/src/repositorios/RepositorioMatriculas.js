import { RepositorioBase } from './RepositorioBase.js';
import { inserir } from '../util/sql.js';
import { naoEncontrado } from '../middleware/erros.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';
import { LugaresTurma, Matricula } from '../dominio/matriculas/index.js';

// A matrícula como a API a devolve (o JSON não mudou com a fase 4)
const SQL_MATRICULA = `
  SELECT m.id, m.turma_id AS turma, ${SQL_DESIGNACAO_TURMA} AS turma_designacao, t.turno,
         m.ano_lectivo_id AS ano_lectivo, m.tipo, m.estado, m.matricula_anterior_id, m.criado_em,
         json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno,
         coalesce((SELECT json_agg(json_build_object('data', h.criado_em, 'accao', h.accao, 'motivo', h.motivo)
                                   ORDER BY h.criado_em)
                   FROM matricula_historico h WHERE h.matricula_id = m.id), '[]') AS historico
  FROM matriculas m
  JOIN alunos a ON a.id = m.aluno_id
  JOIN turmas t ON t.id = m.turma_id
  JOIN classes c ON c.id = t.classe_id
  JOIN classes_catalogo cc ON cc.codigo = c.codigo`;

/**
 * Leitura e escrita das matrículas (fase 4 da arquitectura-alvo). As mudanças fazem-se numa unidade de
 * trabalho (emTransaccao), que bloqueia a turma e a matrícula enquanto decide.
 */
export class RepositorioMatriculas extends RepositorioBase {
  async obter(id) {
    return this.um(`${SQL_MATRICULA} WHERE m.id = $1`, [id]);
  }

  obterVarias(ids) {
    return this.todos(`${SQL_MATRICULA} WHERE m.id = ANY($1::uuid[]) ORDER BY a.nome`, [ids]);
  }

  /** Do ano lectivo indicado, da turma, ou (sem nenhum dos dois) do ano activo da escola. Até 500. */
  listar({ anoLectivo, turma }) {
    const p = [this.escolaId];
    const filtros = ['m.escola_id = $1'];
    if (anoLectivo) { p.push(anoLectivo); filtros.push(`m.ano_lectivo_id = $${p.length}`); }
    else if (!turma) filtros.push('m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo)');
    if (turma) { p.push(turma); filtros.push(`m.turma_id = $${p.length}`); }
    return this.todos(`${SQL_MATRICULA} WHERE ${filtros.join(' AND ')} ORDER BY a.nome LIMIT 500`, p);
  }

  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new UnidadeTrabalhoMatriculas(cliente, this.escolaId), eventos));
  }
}

/** As escritas das matrículas numa transacção (Unit of Work). `cliente` serve a auditoria e as pessoas. */
export class UnidadeTrabalhoMatriculas {
  #c;
  #escolaId;

  constructor(cliente, escolaId) {
    this.#c = cliente;
    this.#escolaId = escolaId;
  }

  get cliente() { return this.#c; }

  /**
   * A turma bloqueada (SELECT … FOR UPDATE) com os lugares ocupados: dois pedidos em simultâneo não
   * ultrapassam a capacidade (RN07).
   */
  async turma(turmaId) {
    const t = (await this.#c.query(`
      SELECT t.id, t.ano_lectivo_id, t.estado, t.capacidade, cc.ordem
      FROM turmas t JOIN classes cl ON cl.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = cl.codigo
      WHERE t.id = $1 AND t.escola_id = $2 FOR UPDATE OF t`, [turmaId, this.#escolaId])).rows[0];
    if (!t) throw naoEncontrado('Turma');
    const { rows } = await this.#c.query(`SELECT count(*)::int AS n FROM matriculas WHERE turma_id = $1 AND estado = 'activa'`, [turmaId]);
    return new LugaresTurma(t, rows[0].n);
  }

  /** A matrícula bloqueada, com a ordem da classe da turma. */
  async matricula(id) {
    const m = (await this.#c.query(`
      SELECT m.id, m.aluno_id, m.turma_id, m.ano_lectivo_id, m.estado, cc.ordem
      FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN classes cl ON cl.id = t.classe_id
      JOIN classes_catalogo cc ON cc.codigo = cl.codigo
      WHERE m.id = $1 AND m.escola_id = $2 FOR UPDATE OF m`, [id, this.#escolaId])).rows[0];
    if (!m) throw naoEncontrado('Matrícula');
    return new Matricula(m);
  }

  async estadoAluno(alunoId) {
    const a = (await this.#c.query('SELECT estado FROM alunos WHERE id = $1 AND escola_id = $2', [alunoId, this.#escolaId])).rows[0];
    if (!a) throw naoEncontrado('Aluno');
    return a.estado;
  }

  /** Cria a matrícula e devolve a linha gravada (para a auditoria). */
  criar({ alunoId, turma, tipo = 'matricula', anteriorId }) {
    return inserir(this.#c, 'matriculas', {
      escola_id: this.#escolaId, aluno_id: alunoId, turma_id: turma.id, ano_lectivo_id: turma.anoLectivoId, tipo,
      ...(anteriorId ? { matricula_anterior_id: anteriorId } : {}),
    });
  }

  gravarEstado(id, estado) {
    return this.#c.query('UPDATE matriculas SET estado = $2 WHERE id = $1', [id, String(estado)]);
  }

  gravarTurma(id, turmaId) {
    return this.#c.query('UPDATE matriculas SET turma_id = $2 WHERE id = $1', [id, turmaId]);
  }

  historico(matriculaId, accao, utilizadorId, extra = {}) {
    return inserir(this.#c, 'matricula_historico', {
      escola_id: this.#escolaId, matricula_id: matriculaId, accao, utilizador_id: utilizadorId, ...extra });
  }
}
