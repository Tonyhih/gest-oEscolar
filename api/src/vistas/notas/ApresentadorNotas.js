import { camel } from '../../util/sql.js';

/** Vistas JSON das notas: transformam o que os casos de uso devolvem no JSON da API (que não mudou). */
export const ApresentadorNotas = {
  /** A grelha de uma disciplina: uma linha por aluno, cada uma com o estado do trimestre (publicada, aberto). */
  grelha({ linhas, publicada, aberto }) {
    return camel(linhas).map((r) => ({ ...r, publicada, ...(aberto === undefined ? {} : { aberto }) }));
  },

  /** Resultados finais por disciplina (MFD, exame, CF, nota final, aprovado). */
  resultados(linhas) {
    return camel(linhas);
  },

  correccao({ id, resultado, mts }) {
    return { id, ...camel(resultado), mts };
  },
};
