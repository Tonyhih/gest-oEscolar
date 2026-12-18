import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';

/** RF33: avaliação descritiva da Iniciação. */
export class LancarDescritivas extends CasoDeUsoNotas {
  async executar(u, { turmaId, trimestre, itens, justificacao }) {
    const { turma, regime, acesso } = await this.turma(u, turmaId);
    acesso.exigirLancamentoDescritivo();
    regime.exigirDescritiva();
    (await this.repositorio.estadoTrimestre(turma, trimestre)).exigirLancavel(u, justificacao);
    await this.exigirMatriculasDaTurma(turma, itens.map((i) => i.matricula));

    await this.repositorio.emTransaccao(async (uow) => {
      await uow.gravarDescritivas(trimestre, itens, u.id);
      await this.auditoria.registar(uow.cliente, u, {
        entidade: 'nota', entidadeId: turmaId, accao: acesso.accao('lancar_descritivas'),
        depois: { trimestre, n: itens.length }, justificacao: acesso.justificacao(justificacao),
      });
    });
    return { gravadas: itens.length };
  }
}
