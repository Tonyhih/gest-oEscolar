import { RepositorioBase } from './RepositorioBase.js';
import { SQL_DESIGNACAO_TURMA } from './sqlPartilhado.js';

const SQL_PEDIDO = `
  SELECT pd.id, pd.tipo, pd.descricao, pd.requerente, pd.telefone, pd.prazo, pd.estado, pd.criado_em, pd.pronto_em, pd.entregue_em,
         a.id AS aluno_id, a.nome AS aluno_nome, a.numero_processo,
         (SELECT ${SQL_DESIGNACAO_TURMA} FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
          JOIN classes_catalogo cc ON cc.codigo = c.codigo WHERE m.aluno_id = a.id AND m.estado = 'activa' LIMIT 1) AS turma,
         us.nome AS criado_por
  FROM pedidos_documentos pd JOIN alunos a ON a.id = pd.aluno_id JOIN utilizadores us ON us.id = pd.criado_por`;

/**
 * O SQL dos pedidos de documentos (Fase 3). Responsabilidade única: só ler e gravar; as regras estão no domínio
 * (PedidoDocumento).
 */
export class ConsultasPedidosDocumentos {
  #q;

  constructor(q) { this.#q = q; }

  /** Sobre uma ligação (o Início, ainda não migrado). */
  static de(bd) { return new ConsultasPedidosDocumentos(async (sql, p) => (await bd.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0]; }

  /** Pedidos da escola, os pendentes primeiro, depois os prontos, pelo prazo e pela data do pedido (até 300). */
  listar(escolaId, { abertos, estado, aluno }) {
    const p = [escolaId];
    const filtros = ['pd.escola_id = $1'];
    if (abertos) filtros.push(`pd.estado IN ('pendente', 'pronto')`);
    else if (estado) { p.push(estado); filtros.push(`pd.estado = $${p.length}`); }
    if (aluno) { p.push(aluno); filtros.push(`pd.aluno_id = $${p.length}`); }
    return this.#q(`${SQL_PEDIDO} WHERE ${filtros.join(' AND ')}
    ORDER BY CASE pd.estado WHEN 'pendente' THEN 0 WHEN 'pronto' THEN 1 ELSE 2 END, pd.prazo NULLS LAST, pd.criado_em
    LIMIT 300`, p);
  }

  contagemPorEstado(escolaId) {
    return this.#q(`
    SELECT estado, count(*)::int AS n FROM pedidos_documentos WHERE escola_id = $1 GROUP BY estado`, [escolaId]);
  }

  pedido(id, escolaId) { return this.#um(`${SQL_PEDIDO} WHERE pd.id = $1 AND pd.escola_id = $2`, [id, escolaId]); }

  alunoDaEscola(id, escolaId) { return this.#um('SELECT id FROM alunos WHERE id = $1 AND escola_id = $2', [id, escolaId]); }

  async inserir(escolaId, d, criadoPor) {
    return (await this.#um(`
    INSERT INTO pedidos_documentos (escola_id, aluno_id, tipo, descricao, requerente, telefone, prazo, criado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [escolaId, d.aluno, d.tipo, d.descricao, d.requerente, d.telefone, d.prazo, criadoPor])).id;
  }

  /** Muda o estado: pronto e entregue marcam a hora; de volta a pendente limpa a hora de pronto. */
  async mudarEstado(id, estado) {
    await this.#q(`
    UPDATE pedidos_documentos SET estado = $2,
      pronto_em = CASE WHEN $2 = 'pronto' THEN now() WHEN $2 = 'pendente' THEN NULL ELSE pronto_em END,
      entregue_em = CASE WHEN $2 = 'entregue' THEN now() ELSE entregue_em END
    WHERE id = $1`, [id, estado]);
  }

  /** Pedidos por tratar: pendentes e prontos por entregar. */
  abertos(escolaId) {
    return this.#um(`
    SELECT count(*) FILTER (WHERE estado = 'pendente')::int AS pendentes, count(*) FILTER (WHERE estado = 'pronto')::int AS prontos
    FROM pedidos_documentos WHERE escola_id = $1`, [escolaId]);
  }
}

/** Repositório dos pedidos de documentos (Fase 3). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioPedidosDocumentos extends RepositorioBase {
  #consultas = new ConsultasPedidosDocumentos((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
