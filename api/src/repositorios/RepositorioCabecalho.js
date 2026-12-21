/**
 * O SQL do cabeçalho dos documentos (Fase 3): a escola com o director activo, o ano lectivo e o nome do director de
 * turma. Usado por vários módulos sobre a ligação ou o cliente que já têm; por isso só há a forma `.de(bd)`.
 * Responsabilidade única: só ler.
 */
export class ConsultasCabecalho {
  #q;

  constructor(q) { this.#q = q; }

  static de(bd) { return new ConsultasCabecalho(async (sql, p) => (await bd.query(sql, p)).rows); }

  /** Dados da escola para os cabeçalhos, com o nome do director activo (linha em snake_case). */
  async escola(escolaId) {
    return (await this.#q(`
    SELECT e.nome, e.codigo, e.provincia, e.municipio, e.natureza, e.decreto_criacao,
           (SELECT nome FROM utilizadores WHERE escola_id = e.id AND perfil = 'director' AND estado = 'activo'
             ORDER BY criado_em LIMIT 1) AS director
    FROM escolas e WHERE e.id = $1`, [escolaId]))[0];
  }

  async designacaoDoAno(anoLectivoId) {
    return (await this.#q('SELECT designacao FROM anos_lectivos WHERE id = $1', [anoLectivoId]))[0]?.designacao;
  }

  async nomeDoProfessor(professorId) {
    return (await this.#q('SELECT us.nome FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id WHERE p.id = $1', [professorId]))[0]?.nome ?? null;
  }
}
