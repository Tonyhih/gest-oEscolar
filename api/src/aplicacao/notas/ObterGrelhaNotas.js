import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';

/** RF24: a grelha de notas de uma disciplina num trimestre. */
export class ObterGrelhaNotas extends CasoDeUsoNotas {
  async executar(u, { turmaId, disciplinaId, trimestre }) {
    const { turma, acesso } = await this.turma(u, turmaId);
    acesso.exigirLeitura(turma, disciplinaId);
    await this.exigirDisciplinaDoPlano(turma, disciplinaId);
    return this.grelha(turma, disciplinaId, trimestre);
  }
}
