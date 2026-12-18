import { ObterPautaFinal } from './ObterPautas.js';

/** RF34: a pauta final para exportar (CSV). A exportação fica registada na auditoria. */
export class ExportarPautaFinal extends ObterPautaFinal {
  async executar(u, { turmaId }) {
    const pauta = await super.executar(u, { turmaId });
    await this.auditoria.registar(null, u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_pauta' });
    return pauta;
  }
}
