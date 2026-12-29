/**
 * Cria os avisos ao portal a partir das acções de outros módulos (Fase 3), dentro da transacção delas: notas
 * publicadas, faltas no limite, falta vermelha e recibos. Responsabilidade única: escolher a quem avisar; o
 * texto vem do domínio e a escrita das consultas que recebe (inversão de dependências).
 */
export class NotificadorDeAvisos {
  #consultas;
  #avisos;

  /**
   * @param {import('../../repositorios/RepositorioAvisos.js').ConsultasAvisos} consultas
   * @param {ReturnType<import('../../dominio/avisos/index.js').criarAvisos>} avisos  o texto de cada aviso
   */
  constructor(consultas, avisos) {
    this.#consultas = consultas;
    this.#avisos = avisos;
  }

  /** Um aviso para cada aluno activo da turma quando um trimestre é publicado. */
  async notasPublicadas(escolaId, turmaId, trimestre) {
    const aviso = this.#avisos.notasPublicadas(turmaId, trimestre);
    for (const alunoId of await this.#consultas.alunosActivosDaTurma(turmaId)) await this.#consultas.criar({ escolaId, alunoId, ...aviso });
  }

  /** Depois de registar as faltas de uma aula: avisa quem chegou ao limite de injustificadas na disciplina, no trimestre. */
  async verificarFaltas(escolaId, disciplinaId, trimestre, matriculas) {
    if (!matriculas.length) return;
    for (const r of await this.#consultas.faltasNoLimite(matriculas, disciplinaId, trimestre)) {
      await this.#consultas.criar({ escolaId, alunoId: r.aluno_id, ...this.#avisos.faltasInjustificadas(r, disciplinaId, trimestre) });
    }
  }

  /** Falta vermelha: aviso imediato com a ocorrência. */
  faltaDisciplinar(escolaId, falta) {
    return this.#consultas.criar({ escolaId, alunoId: falta.alunoId, ...this.#avisos.faltaDisciplinar(falta) });
  }

  /** Recibo emitido ou anulado. */
  recibo(escolaId, dados) {
    return this.#consultas.criar({ escolaId, alunoId: dados.alunoId, ...this.#avisos.recibo(dados) });
  }

  /** Uma nota de crédito, ou a factura que substitui uma rejeitada pela AGT. */
  facturaCorrigida(escolaId, dados) {
    return this.#consultas.criar({ escolaId, alunoId: dados.alunoId, ...this.#avisos.facturaCorrigida(dados) });
  }

  /** As propinas em atraso não têm uma acção que as origine: o aviso cria-se quando o portal é aberto. */
  async propinasEmAtraso(alunos, hoje) {
    for (const r of await this.#consultas.propinasEmAtrasoSemAviso(alunos, hoje)) {
      await this.#consultas.criar({ escolaId: r.escola_id, alunoId: r.aluno_id, ...this.#avisos.propinaEmAtraso(r) });
    }
  }
}
