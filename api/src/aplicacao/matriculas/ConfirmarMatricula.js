import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';

/** RF22: confirmação no novo ano lectivo; a matrícula anterior fica concluída (se ainda estava activa). */
export class ConfirmarMatricula extends CasoDeUsoMatriculas {
  async executar(u, { matriculaAnterior, turma }) {
    const id = await this.emTransaccao(async (uow, eventos) => {
      const anterior = await uow.matricula(matriculaAnterior);
      anterior.exigirConfirmavel(); // antes de bloquear a turma nova
      const t = (await uow.turma(turma)).reservar();
      const { concluirAnterior } = anterior.confirmarPara(t);
      if (concluirAnterior) {
        await uow.gravarEstado(anterior.id, anterior.estado);
        await uow.historico(anterior.id, 'concluir', u.id);
      }
      const m = await this.criarMatricula(uow, eventos, u,
        { alunoId: anterior.alunoId, turma: t, tipo: 'confirmacao', anteriorId: anterior.id, accao: 'confirmar' });
      return m.id;
    });
    return this.repositorio.obter(id);
  }
}
