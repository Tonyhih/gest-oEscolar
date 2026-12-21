import { RepositorioBase } from './RepositorioBase.js';
import { camel } from '../util/sql.js';

/**
 * Registo de auditoria (RNF04, RF39), Fase 3. É transversal: todos os casos de uso que alteram dados registam aqui,
 * com o mesmo cliente da transacção da alteração (por isso `registar` recebe a ligação ou o cliente e não um
 * repositório). Responsabilidade única: só gravar e ler o registo.
 */
export async function registar(bd, utilizador, { entidade, entidadeId = null, accao, antes = null, depois = null, justificacao = null }) {
  await bd.query(
    `INSERT INTO auditoria (escola_id, utilizador_id, entidade, entidade_id, accao, antes, depois, justificacao)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [utilizador.escolaId ?? null, utilizador.id, entidade, entidadeId, accao,
     antes && JSON.stringify(camel(antes)), depois && JSON.stringify(camel(depois)), justificacao],
  );
}

/**
 * Os filtros da consulta do registo, como SQL e parâmetros ($1 é sempre a escola). Com `turma`, procura também a
 * correcção de uma nota, a matrícula e o conselho dessa turma, que ficam com o seu próprio id.
 */
export function filtrosAuditoria(escolaId, { utilizador, turma, entidade, de, ate } = {}) {
  const parametros = [escolaId];
  const filtros = ['a.escola_id = $1'];
  if (utilizador) { parametros.push(utilizador); filtros.push(`a.utilizador_id = $${parametros.length}`); }
  if (turma) {
    parametros.push(turma);
    const t = `$${parametros.length}::uuid`;
    filtros.push(`(a.entidade_id = ${t}
      OR (a.entidade = 'nota' AND a.entidade_id IN (SELECT n.id FROM notas n JOIN matriculas m ON m.id = n.matricula_id WHERE m.turma_id = ${t}))
      OR (a.entidade = 'matricula' AND a.entidade_id IN (SELECT m.id FROM matriculas m WHERE m.turma_id = ${t}))
      OR (a.entidade = 'conselho_notas' AND a.entidade_id IN (SELECT c.id FROM conselhos_notas c WHERE c.turma_id = ${t})))`);
  }
  if (entidade) { parametros.push(entidade); filtros.push(`a.entidade = $${parametros.length}`); }
  if (de) { parametros.push(de); filtros.push(`a.criado_em >= $${parametros.length}::date`); }
  if (ate) { parametros.push(ate); filtros.push(`a.criado_em < $${parametros.length}::date + 1`); }
  return { where: filtros.join(' AND '), parametros };
}

/** O SQL da consulta do registo da escola, paginada. */
export class ConsultasAuditoria {
  #q;

  constructor(q) { this.#q = q; }

  /**
   * Uma página do registo (mais recente primeiro) e o total. LEFT JOIN: a conta do administrador da plataforma não
   * é de nenhuma escola (a RLS esconde-a), mas o que ele faz numa escola fica na auditoria dessa escola.
   */
  async pagina(escolaId, filtro, { pagina = 1, limite = 20 } = {}) {
    const { where, parametros } = filtrosAuditoria(escolaId, filtro);
    const sql = `
    SELECT a.id::text, a.criado_em AS data, coalesce(u.nome, 'Administração da plataforma') AS utilizador,
           a.entidade, a.entidade_id, a.accao, a.antes, a.depois, a.justificacao
    FROM auditoria a LEFT JOIN utilizadores u ON u.id = a.utilizador_id
    WHERE ${where}
    ORDER BY a.criado_em DESC, a.id DESC`;
    const total = (await this.#q(`SELECT count(*)::int AS n FROM (${sql}) AS sub`, parametros))[0].n;
    const n = parametros.length;
    const linhas = await this.#q(`${sql} LIMIT $${n + 1} OFFSET $${n + 2}`, [...parametros, limite, (pagina - 1) * limite]);
    return { linhas, pagina, limite, total };
  }
}

/** Repositório da auditoria (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioAuditoria extends RepositorioBase {
  #consultas = new ConsultasAuditoria((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
