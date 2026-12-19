import { camel } from '../../util/sql.js';

/** Vistas JSON das matrículas: o JSON da API não mudou com a fase 4. */
export const ApresentadorMatriculas = {
  matricula(linha) { return camel(linha); },
  lista(linhas) { return camel(linhas); },
  /** A ficha de um aluno novo: a matrícula e, se pedido, o código de acesso do encarregado ao portal. */
  nova({ matricula, acesso }) { return { ...camel(matricula), acesso }; },
  importacao(linhas) { return { importados: linhas.length, matriculas: camel(linhas) }; },
};
