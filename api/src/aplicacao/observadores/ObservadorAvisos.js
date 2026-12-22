import { TrimestrePublicado } from '../../dominio/partilhado/eventos.js';

/**
 * Observador dos avisos às famílias (Fase 4, F4.3). Reage aos eventos do domínio que geram um aviso no portal e cria-o
 * dentro da transacção da operação, com o mesmo cliente: se a operação voltar atrás, o aviso também volta.
 *
 * Os casos de uso já não conhecem os avisos: dizem o que aconteceu (o trimestre foi publicado) e este observador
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
    return publicador.subscrever(TrimestrePublicado, (evento, contexto) => this.notasPublicadas(evento, contexto));
  }

  /** O trimestre foi publicado: um aviso para cada aluno activo da turma. */
  notasPublicadas(evento, { cliente }) {
    const { turmaId, trimestre } = evento.dados;
    return this.#notificador(cliente).notasPublicadas(evento.escolaId, turmaId, trimestre);
  }
}
