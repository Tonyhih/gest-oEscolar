/**
 * Observador da auditoria (Fase 4, F4.2). Recebe todos os eventos do domínio e grava no registo de auditoria os que
 * se descrevem para ela (evento.registoAuditoria()). Corre dentro da transacção da operação, com o mesmo cliente:
 * a linha da auditoria e a alteração ficam gravadas juntas ou nenhuma fica.
 *
 * Responsabilidade única: só traduz o evento para o registo. Quem sabe o que auditar é o próprio evento; quem sabe
 * gravar é o repositório da auditoria (`registar`, injectado).
 */
export class ObservadorAuditoria {
  #registar;

  /** @param {(bd: any, autor: { id: string, escolaId: string|null }, registo: any) => Promise<void>} registar */
  constructor(registar) {
    if (typeof registar !== 'function') throw new TypeError('O observador da auditoria precisa da função que grava o registo.');
    this.#registar = registar;
  }

  /**
   * @param {import('../../dominio/partilhado/eventos.js').EventoDominio} evento
   * @param {{ cliente: any }} contexto
   */
  async tratar(evento, { cliente }) {
    const registo = evento.registoAuditoria();
    if (registo) await this.#registar(cliente, evento.autor, registo);
  }
}
