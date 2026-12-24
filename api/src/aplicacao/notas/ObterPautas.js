import { Pauta } from '../../dominio/avaliacao/index.js';
import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';

/** RF32: pauta de um trimestre (MT por disciplina) ou, na Iniciação, as avaliações descritivas. */
export class ObterPautaTrimestral extends CasoDeUsoNotas {
  async executar(u, { turmaId, trimestre }) {
    const { turma, regime, transicao } = await this.turma(u, turmaId);
    const disciplinas = await this.turmas.disciplinas(turma);
    const alunos = await this.repositorio.alunosDaTurma(turmaId);
    const { publicado } = await this.repositorio.estadoTrimestre(turma, trimestre);

    if (regime.avaliacaoDescritiva) {
      const textos = await this.repositorio.descritivasDoTrimestre(turmaId, trimestre);
      return { turma, disciplinas: [], trimestre, publicada: publicado, linhas: Pauta.descritiva({ alunos, textos }) };
    }
    const mts = await this.repositorio.mtsDoTrimestre(turmaId, trimestre);
    return { turma, disciplinas, trimestre, publicada: publicado, linhas: Pauta.trimestral({ alunos, disciplinas, mts, transicao }) };
  }
}

/**
 * RF26, RF28, RF29: pauta final (nota final, votos do conselho de notas e situação); na 13.ª, o estágio; na
 * Iniciação, as avaliações descritivas dos três trimestres (RN21).
 */
export class ObterPautaFinal extends CasoDeUsoNotas {
  async executar(u, { turmaId }) {
    const { turma, regime, transicao } = await this.turma(u, turmaId);
    const alunos = await this.repositorio.alunosDaTurma(turmaId);

    if (regime.soEstagio) {
      const estagios = await this.repositorio.estagios(turmaId);
      return { turma, disciplinas: [], trimestre: null, linhas: Pauta.estagio({ alunos, estagios }) };
    }
    const disciplinas = await this.turmas.disciplinas(turma);
    if (regime.avaliacaoDescritiva) {
      const textos = await this.repositorio.descritivasDoAno(turmaId);
      return { turma, disciplinas, trimestre: null, linhas: Pauta.finalDescritiva({ alunos, disciplinas, textos }) };
    }
    const finais = await this.repositorio.resultadosFinais(turmaId);
    return { turma, disciplinas, trimestre: null, linhas: Pauta.final({ alunos, disciplinas, finais, transicao }) };
  }
}
