import { Avisos } from '../../dominio/avisos/index.js';

/**
 * Cria os avisos ao portal a partir das acções de outros módulos (Fase 3), dentro da transacção delas: notas
 * publicadas, faltas no limite, falta vermelha e recibos. Responsabilidade única: escolher a quem avisar; o
 * texto vem do domínio e a escrita das consultas que recebe (inversão de dependências).
 */
export class NotificadorDeAvisos {
  #consultas;

  /** @param {import('../../repositorios/RepositorioAvisos.js').ConsultasAvisos} consultas */
  constructor(consultas) {
    this.#consultas = consultas;
  }

  /** Um aviso para cada aluno activo da turma quando um trimestre é publicado. */
  async notasPublicadas(escolaId, turmaId, trimestre) {
    const aviso = Avisos.notasPublicadas(turmaId, trimestre);
    for (const alunoId of await this.#consultas.alunosActivosDaTurma(turmaId)) await this.#consultas.criar({ escolaId, alunoId, ...aviso });
  }

  /** Depois de registar as faltas de uma aula: avisa quem chegou ao limite de injustificadas na disciplina, no trimestre. */
  async verificarFaltas(escolaId, disciplinaId, trimestre, matriculas) {
    if (!matriculas.length) return;
    for (const r of await this.#consultas.faltasNoLimite(matriculas, disciplinaId, trimestre)) {
      await this.#consultas.criar({ escolaId, alunoId: r.aluno_id, ...Avisos.faltasInjustificadas(r, disciplinaId, trimestre) });
    }
  }

  /** Falta vermelha: aviso imediato com a ocorrência. */
  faltaDisciplinar(escolaId, falta) {
    return this.#consultas.criar({ escolaId, alunoId: falta.alunoId, ...Avisos.faltaDisciplinar(falta) });
  }

  /** Recibo emitido ou anulado. */
  recibo(escolaId, dados) {
    return this.#consultas.criar({ escolaId, alunoId: dados.alunoId, ...Avisos.recibo(dados) });
  }

  /** As propinas em atraso não têm uma acção que as origine: o aviso cria-se quando o portal é aberto. */
  async propinasEmAtraso(alunos, hoje) {
    for (const r of await this.#consultas.propinasEmAtrasoSemAviso(alunos, hoje)) {
      await this.#consultas.criar({ escolaId: r.escola_id, alunoId: r.aluno_id, ...Avisos.propinaEmAtraso(r) });
    }
  }
}
