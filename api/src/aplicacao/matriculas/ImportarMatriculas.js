import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';
import { MatricularNovo } from './MatricularNovo.js';

/**
 * Importa uma lista de alunos novos para uma turma (até 100). Tudo ou nada, incluindo as vagas. Cada aluno é
 * matriculado pela fachada MatricularNovo (F5.1), na mesma transacção.
 */
export class ImportarMatriculas extends CasoDeUsoMatriculas {
  #matricularNovo;

  constructor(deps) {
    super(deps);
    this.#matricularNovo = new MatricularNovo(deps);
  }

  async executar(u, { turma, alunos }) {
    const ids = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const t = (await uow.turma(turma)).reservar(alunos.length);
      const criadas = [];
      for (const l of alunos) {
        const encarregado = l.encarregadoNome && l.encarregadoTelefone
          ? { nome: l.encarregadoNome, telefone: l.encarregadoTelefone, parentesco: l.parentesco }
          : undefined;
        criadas.push((await this.#matricularNovo.matricularNaUnidade(uow, eventos, u, t, {
          aluno: { nome: l.nome, dataNascimento: l.dataNascimento, sexo: l.sexo }, encarregado })).id);
      }
      return criadas;
    });
    return this.repositorio.obterVarias(ids);
  }
}
