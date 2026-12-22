import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** RF33: avaliação descritiva da Iniciação. */
export class LancarDescritivas extends CasoDeUsoNotas {
  async executar(u, { turmaId, trimestre, itens, justificacao }) {
    const { turma, regime, acesso } = await this.turma(u, turmaId);
    acesso.exigirLancamentoDescritivo();
    this.exigirDoRegime(regime, 'avaliacaoDescritiva');
    (await this.repositorio.estadoTrimestre(turma, trimestre)).exigirLancavel(u, justificacao);
    await this.exigirMatriculasDaTurma(turma, itens.map((i) => i.matricula));

    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.gravarDescritivas(trimestre, itens, u.id);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'nota', entidadeId: turmaId, accao: acesso.accao('lancar_descritivas'),
        depois: { trimestre, n: itens.length }, justificacao: acesso.justificacao(justificacao),
      }));
    });
    return { gravadas: itens.length };
  }
}
