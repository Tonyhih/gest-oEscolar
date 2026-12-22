import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** RF27, RF28: notas do exame (prova final) nas classes de exame. Devolve os resultados recalculados. */
export class LancarExames extends CasoDeUsoNotas {
  async executar(u, { turmaId, disciplinaId, itens, justificacao }) {
    const { turma, regime, escala, acesso } = await this.turma(u, turmaId);
    acesso.exigirLancamentoExame(turma, disciplinaId);
    this.exigirDoRegime(regime, 'exame');
    await this.exigirDisciplinaDoPlano(turma, disciplinaId);
    escala.validar(itens, ['exame']);
    await this.exigirMatriculasDaTurma(turma, itens.map((i) => i.matricula));

    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.gravarExames(disciplinaId, itens, u.id);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'nota', entidadeId: turmaId, accao: acesso.accao('lancar_exame'),
        depois: { disciplina: disciplinaId, itens }, justificacao: acesso.justificacao(justificacao),
      }));
    });
    return this.repositorio.resultados(turmaId, disciplinaId, itens.map((i) => i.matricula));
  }
}
