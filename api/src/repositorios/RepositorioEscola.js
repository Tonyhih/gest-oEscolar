import { RepositorioBase } from './RepositorioBase.js';

/** Contactos da escola: campo da API → coluna. */
export const CONTACTOS = {
  telefone: 'telefone', emailContacto: 'email_contacto', morada: 'morada',
  horarioAtendimento: 'horario_atendimento', instrucoesPagamento: 'instrucoes_pagamento',
  // Não é um contacto, mas grava-se da mesma forma ('' apaga): quem dá o visto nos certificados
  vistoNome: 'visto_nome',
};

/**
 * O SQL dos dados da escola (Fase 3): a ficha da escola (decreto de criação, contactos, regras do portal),
 * a autorização dos subdirectores para criar turmas e o logótipo (escola_logotipos). As mesmas consultas
 * servem fora e dentro de uma transacção. Responsabilidade única: só ler e gravar; as regras estão nos
 * casos de uso (aplicacao/escola). A escola vai sempre como parâmetro: o administrador da plataforma usa
 * as mesmas consultas para o logótipo de qualquer escola.
 */
export class ConsultasEscola {
  #q;
  #cliente;

  /**
   * @param {(sql: string, parametros?: any[]) => Promise<any[]>} q
   * @param {any} [cliente]  o cliente da transacção (para a auditoria)
   */
  constructor(q, cliente = null) {
    this.#q = q;
    this.#cliente = cliente;
  }

  get cliente() { return this.#cliente; }

  async #um(sql, p) { return (await this.#q(sql, p))[0] ?? null; }

  // ---------------------------------------------------------------------- Ficha da escola

  dadosDaEscola(escolaId) {
    return this.#um(`
      SELECT id, nome, codigo, provincia, municipio, natureza, ciclos, decreto_criacao, limite_aviso_faltas,
             propinas_no_portal_aluno, telefone, email_contacto, morada, horario_atendimento, instrucoes_pagamento,
             subpedagogico_cria_turmas, subadministrativo_cria_turmas, secretaria_cria_planos, visto_nome, formula_cfc_tecnico, certificado_mostra_nascimento,
             facturacao_electronica
      FROM escolas WHERE id = $1`, [escolaId]);
  }

  /** Só muda o que vem (null deixa como estava). */
  actualizarDados(escolaId, { decretoCriacao, limiteAvisoFaltas, propinasNoPortalAluno, formulaCfcTecnico, certificadoMostraNascimento }) {
    return this.#q(`UPDATE escolas SET decreto_criacao = coalesce($2, decreto_criacao), limite_aviso_faltas = coalesce($3, limite_aviso_faltas),
                    propinas_no_portal_aluno = coalesce($4, propinas_no_portal_aluno),
                    formula_cfc_tecnico = coalesce($5, formula_cfc_tecnico),
                    certificado_mostra_nascimento = coalesce($6, certificado_mostra_nascimento) WHERE id = $1`,
    [escolaId, decretoCriacao ?? null, limiteAvisoFaltas ?? null, propinasNoPortalAluno ?? null, formulaCfcTecnico ?? null,
      certificadoMostraNascimento ?? null]);
  }

  /** Um contacto (campo de CONTACTOS); null apaga. */
  actualizarContacto(escolaId, campo, valor) {
    const coluna = CONTACTOS[campo];
    if (!coluna) throw new Error(`Contacto desconhecido: ${campo}`);
    return this.#q(`UPDATE escolas SET ${coluna} = $2 WHERE id = $1`, [escolaId, valor]);
  }

  /** Autoriza (ou não) cada subdirector a criar turmas e a secretaria a criar os planos do catálogo; devolve como ficou. */
  autorizarTurmas(escolaId, { pedagogico, administrativo, secretaria }) {
    return this.#um(
      `UPDATE escolas SET subpedagogico_cria_turmas = coalesce($2, subpedagogico_cria_turmas),
                          subadministrativo_cria_turmas = coalesce($3, subadministrativo_cria_turmas),
                          secretaria_cria_planos = coalesce($4, secretaria_cria_planos)
       WHERE id = $1 RETURNING subpedagogico_cria_turmas, subadministrativo_cria_turmas, secretaria_cria_planos`,
      [escolaId, pedagogico ?? null, administrativo ?? null, secretaria ?? null]);
  }

  // ---------------------------------------------------------------------- Logótipo

  async existeEscola(escolaId) {
    return (await this.#q('SELECT 1 FROM escolas WHERE id = $1', [escolaId])).length > 0;
  }

  logotipo(escolaId) {
    return this.#um(`SELECT tipo, encode(imagem, 'base64') AS b64 FROM escola_logotipos WHERE escola_id = $1`, [escolaId]);
  }

  gravarLogotipo(escolaId, { tipo, base64 }, actualizadoPor) {
    return this.#q(`
      INSERT INTO escola_logotipos (escola_id, tipo, imagem, actualizado_por)
      VALUES ($1, $2, decode($3, 'base64'), $4)
      ON CONFLICT (escola_id) DO UPDATE SET tipo = EXCLUDED.tipo, imagem = EXCLUDED.imagem,
        actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()`, [escolaId, tipo, base64, actualizadoPor]);
  }

  /** true se havia logótipo. */
  async apagarLogotipo(escolaId) {
    return (await this.#q('DELETE FROM escola_logotipos WHERE escola_id = $1 RETURNING escola_id', [escolaId])).length > 0;
  }
}

/**
 * Repositório dos dados da escola (Fase 3). Princípio: responsabilidade única (só persistência) e
 * substituição de Liskov (é um RepositorioBase: exige ContextoEscola e a ligação nesse contexto).
 */
export class RepositorioEscola extends RepositorioBase {
  #consultas = new ConsultasEscola((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }

  /** @param {(uow: ConsultasEscola) => Promise<any>} fn */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new ConsultasEscola(async (sql, p) => (await cliente.query(sql, p)).rows, cliente), eventos));
  }
}
