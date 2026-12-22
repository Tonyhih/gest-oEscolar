import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** RF23: outra turma no mesmo ano lectivo. As notas e as faltas seguem a matrícula. */
export class MudarTurma extends CasoDeUsoMatriculas {
  async executar(u, { id, turma, motivo }) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const m = await uow.matricula(id);
      m.exigirMudancaPara(turma); // antes de bloquear a turma nova
      const t = (await uow.turma(turma)).reservar();
      const { turmaAnterior } = m.mudarTurma(t);
      await uow.gravarTurma(id, turma);
      await uow.historico(id, 'mudar_turma', u.id, { turma_anterior: turmaAnterior, motivo });
      eventos.registar(new DadosAlterados(u, { entidade: 'matricula', entidadeId: id, accao: 'mudar_turma',
        antes: { turma: turmaAnterior }, depois: { turma }, justificacao: motivo }));
    });
    return this.repositorio.obter(id);
  }
}
