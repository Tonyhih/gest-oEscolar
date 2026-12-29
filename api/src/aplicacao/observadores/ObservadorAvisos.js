import {
  TrimestrePublicado, FaltasMarcadas, FaltaDisciplinarMarcada, PagamentoRegistado, PagamentoAnulado, FacturaCorrigida,
} from '../../dominio/partilhado/eventos.js';

/**
 * Observador dos avisos às famílias (Fase 4, F4.3). Reage aos eventos do domínio que geram um aviso no portal e cria-o
 * dentro da transacção da operação, com o mesmo cliente: se a operação voltar atrás, o aviso também volta.
 *
 * Os casos de uso já não conhecem os avisos: dizem o que aconteceu (o trimestre foi publicado, faltas marcadas, um pagamento) e este observador
 * decide que aviso sai. Quem escolhe a quem avisar e com que texto continua a ser o NotificadorDeAvisos, que se
 * cria sobre o cliente da transacção (`notificador(cliente)`, injectado).
 */
export class ObservadorAvisos {
  #notificador;

  /** @param {(cliente: any) => import('../avisos/Notificador.js').NotificadorDeAvisos} notificador */
  constructor(notificador) {
    if (typeof notificador !== 'function') throw new TypeError('O observador dos avisos precisa do notificador (cliente => NotificadorDeAvisos).');
    this.#notificador = notificador;
  }

  /** Subscreve no publicador os eventos que geram avisos. */
  subscreverEm(publicador) {
    return publicador
      .subscrever(TrimestrePublicado, (evento, contexto) => this.notasPublicadas(evento, contexto))
      .subscrever(FaltasMarcadas, (evento, contexto) => this.faltasMarcadas(evento, contexto))
      .subscrever(FaltaDisciplinarMarcada, (evento, contexto) => this.faltaDisciplinar(evento, contexto))
      .subscrever(PagamentoRegistado, (evento, contexto) => this.reciboEmitido(evento, contexto))
      .subscrever(PagamentoAnulado, (evento, contexto) => this.reciboAnulado(evento, contexto))
      .subscrever(FacturaCorrigida, (evento, contexto) => this.facturaCorrigida(evento, contexto));
  }

  /** O trimestre foi publicado: um aviso para cada aluno activo da turma. */
  notasPublicadas(evento, { cliente }) {
    const { turmaId, trimestre } = evento.dados;
    return this.#notificador(cliente).notasPublicadas(evento.escolaId, turmaId, trimestre);
  }

  /** Faltas de uma aula: avisa quem chegou ao limite de injustificadas na disciplina, no trimestre. */
  faltasMarcadas(evento, { cliente }) {
    const { disciplinaId, trimestre, matriculas } = evento.dados;
    return this.#notificador(cliente).verificarFaltas(evento.escolaId, disciplinaId, trimestre, [...matriculas]);
  }

  /** Falta vermelha: o aviso imediato com a ocorrência e, depois, a verificação do limite dessa matrícula. */
  async faltaDisciplinar(evento, { cliente }) {
    const { faltaId, matriculaId, alunoId, aluno, disciplinaId, disciplina, data, trimestre, ocorrencia } = evento.dados;
    const notificador = this.#notificador(cliente);
    await notificador.faltaDisciplinar(evento.escolaId, { id: faltaId, alunoId, aluno, disciplina, data, ocorrencia });
    await notificador.verificarFaltas(evento.escolaId, disciplinaId, trimestre, [matriculaId]);
  }

  /** Pagamento registado: o encarregado recebe o aviso do recibo. */
  reciboEmitido(evento, { cliente }) {
    const { alunoId, pagamentoId, numeroTexto, total } = evento.dados;
    return this.#notificador(cliente).recibo(evento.escolaId, { alunoId, pagamentoId, numeroTexto, total });
  }

  /** Pagamento anulado: o encarregado é avisado de que o recibo ficou anulado, com o motivo. */
  reciboAnulado(evento, { cliente }) {
    const { alunoId, pagamentoId, numeroTexto, motivo } = evento.dados;
    return this.#notificador(cliente).recibo(evento.escolaId, { alunoId, pagamentoId, numeroTexto, anulado: true, motivo });
  }

  /** Nota de crédito ou documento novo no lugar de um rejeitado: a família tem de o receber. */
  facturaCorrigida(evento, { cliente }) {
    return this.#notificador(cliente).facturaCorrigida(evento.escolaId, evento.dados);
  }
}
