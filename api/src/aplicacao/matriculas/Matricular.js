import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';

/** RF21: matricula um aluno que já existe numa turma com vaga. */
export class Matricular extends CasoDeUsoMatriculas {
  async executar(u, { aluno, turma }) {
    const id = await this.emTransaccao(async (uow, eventos) => {
      const t = (await uow.turma(turma)).reservar();
      CasoDeUsoMatriculas.exigirAlunoActivo(await uow.estadoAluno(aluno));
      return (await this.criarMatricula(uow, eventos, u, { alunoId: aluno, turma: t })).id;
    });
    return this.repositorio.obter(id);
  }
}
