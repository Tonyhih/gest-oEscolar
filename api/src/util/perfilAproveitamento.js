// Perfil de Aproveitamento da mini-pauta (modelo da escola): contagens por sexo de uma coluna de notas.
// MF = todos os alunos (masculino e feminino); F = só o feminino. Cada contagem é um par [MF, F].

/** Soma as matrículas da turma por estado e sexo: contagens = [{ estado, sexo, n }]. */
export function contarMatriculas(contagens, estados, sexo) {
  return contagens.filter((r) => (!estados || estados.includes(r.estado)) && (!sexo || r.sexo === sexo)).reduce((s, r) => s + r.n, 0);
}

const par = (f) => [f(null), f('F')];
const percentagem = (n, total) => (total ? Math.round((100 * n) / total) : null);

/**
 * Uma linha do perfil (ex.: «MT1»).
 * @param {string} rotulo
 * @param {Array<{ sexo: string }>} alunos os alunos avaliáveis (matrícula activa ou concluída)
 * @param {(aluno) => number|null} valor a nota do aluno nesta coluna (null = sem avaliação)
 * @param {number} minimo nota mínima de aprovação
 * @param {Array<{ estado: string, sexo: string, n: number }>} matriculas todas as matrículas da turma, por estado e sexo
 */
export function linhaPerfil(rotulo, alunos, valor, minimo, matriculas) {
  const de = (sx) => alunos.filter((l) => !sx || l.sexo === sx);
  const avaliados = (sx) => de(sx).filter((l) => valor(l) !== null && valor(l) !== undefined);
  const positivas = (sx) => avaliados(sx).filter((l) => Number(valor(l)) >= minimo).length;
  const r = {
    rotulo,
    matriculados: par((sx) => contarMatriculas(matriculas, null, sx)),
    semAvaliacao: par((sx) => de(sx).length - avaliados(sx).length),
    anulados: par((sx) => contarMatriculas(matriculas, ['anulada'], sx)),
    transferidos: par((sx) => contarMatriculas(matriculas, ['transferida'], sx)),
    avaliados: par((sx) => avaliados(sx).length),
    positivas: par(positivas),
    negativas: par((sx) => avaliados(sx).length - positivas(sx)),
  };
  r.percPositivas = [percentagem(r.positivas[0], r.avaliados[0]), percentagem(r.positivas[1], r.avaliados[1])];
  r.percNegativas = [percentagem(r.negativas[0], r.avaliados[0]), percentagem(r.negativas[1], r.avaliados[1])];
  return r;
}
