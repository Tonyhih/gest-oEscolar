import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';

/** Importa uma lista de alunos novos para uma turma (até 100). Tudo ou nada, incluindo as vagas. */
export class ImportarMatriculas extends CasoDeUsoMatriculas {
  async executar(u, { turma, alunos }) {
    const ids = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const t = (await uow.turma(turma)).reservar(alunos.length);
      const criadas = [];
      for (const l of alunos) {
        const encarregado = l.encarregadoNome && l.encarregadoTelefone
          ? { nome: l.encarregadoNome, telefone: l.encarregadoTelefone, parentesco: l.parentesco }
          : undefined;
        criadas.push((await this.criarAlunoEMatricular(uow, eventos, u, t, {
          aluno: { nome: l.nome, dataNascimento: l.dataNascimento, sexo: l.sexo }, encarregado })).id);
      }
      return criadas;
    });
    return this.repositorio.obterVarias(ids);
  }
}
