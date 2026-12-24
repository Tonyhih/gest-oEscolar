import { RegraTransicao } from './RegraTransicao.js';

const chave = (matricula, disciplina) => `${matricula}|${disciplina}`;

/**
 * As linhas das pautas (RF32, RF26, RF28, RF29). Recebem os dados já lidos e devolvem uma linha por aluno,
 * pela ordem dos alunos. O cabeçalho e o formato (JSON, CSV, PDF) são das vistas.
 */
export class Pauta {
  /**
   * Pauta de um trimestre: a MT de cada disciplina e as negativas.
   * @param {{ alunos: { matricula: string, aluno: object }[], disciplinas: { id: string, sigla: string }[],
   *           mts: { matricula_id: string, disciplina_id: string, mt: number|null }[],
   *           transicao: import('./RegraTransicao.js').RegraTransicao }} d
   */
  static trimestral({ alunos, disciplinas, mts, transicao }) {
    const mt = new Map(mts.map((r) => [chave(r.matricula_id, r.disciplina_id), r.mt]));
    return alunos.map((a) => {
      const notas = Object.fromEntries(disciplinas.map((d) => [d.sigla, mt.get(chave(a.matricula, d.id)) ?? null]));
      return { aluno: a.aluno, notas, negativas: transicao.contarNegativas(Object.values(notas)), situacao: null };
    });
  }

  /** Iniciação (RF33): o texto da avaliação descritiva de cada aluno. */
  static descritiva({ alunos, textos }) {
    const t = new Map(textos.map((r) => [r.matricula_id, r.texto]));
    return alunos.map((a) => ({ aluno: a.aluno, descritiva: t.get(a.matricula) ?? null }));
  }

  /**
   * Pauta final: a nota final por disciplina, os valores votados no conselho de notas e a situação.
   * @param {{ alunos: object[], disciplinas: { id: string, sigla: string, chave: boolean }[],
   *           finais: { matricula_id: string, disciplina_id: string, nota_final: number|null, votos: number }[],
   *           transicao: import('./RegraTransicao.js').RegraTransicao }} d
   */
  static final({ alunos, disciplinas, finais, transicao }) {
    const nota = new Map(finais.map((r) => [chave(r.matricula_id, r.disciplina_id), r.nota_final]));
    const votos = new Map(finais.filter((r) => r.votos > 0).map((r) => [chave(r.matricula_id, r.disciplina_id), r.votos]));
    return alunos.map((a) => {
      const resultados = disciplinas.map((d) => ({ sigla: d.sigla, chave: d.chave, notaFinal: nota.get(chave(a.matricula, d.id)) ?? null }));
      const decisao = transicao.decidir(resultados);
      return {
        aluno: a.aluno,
        notas: Object.fromEntries(resultados.map((r) => [r.sigla, r.notaFinal])),
        // Valores votados no conselho de notas (já somados à nota final), só nas disciplinas com voto
        votos: Object.fromEntries(disciplinas.filter((d) => votos.has(chave(a.matricula, d.id)))
          .map((d) => [d.sigla, votos.get(chave(a.matricula, d.id))])),
        negativas: decisao.negativas,
        situacao: decisao.situacao,
        motivos: decisao.motivos,
      };
    });
  }

  /**
   * Pauta final da Iniciação (RF33, RN21): a avaliação em texto de cada trimestre e a situação. As `notas` por
   * disciplina continuam na resposta, sempre vazias, porque a app instalada ainda as lê (AGENTS §12).
   * @param {{ alunos: { matricula: string, aluno: object }[], disciplinas: { sigla: string }[],
   *           textos: { matricula_id: string, trimestre: number, texto: string }[] }} d
   */
  static finalDescritiva({ alunos, disciplinas, textos }) {
    const texto = new Map(textos.map((r) => [chave(r.matricula_id, r.trimestre), r.texto]));
    return alunos.map((a) => {
      const doTrimestre = (t) => texto.get(chave(a.matricula, t)) ?? null;
      const avaliacoes = { 1: doTrimestre(1), 2: doTrimestre(2), 3: doTrimestre(3) };
      return {
        aluno: a.aluno, avaliacoes,
        notas: Object.fromEntries(disciplinas.map((d) => [d.sigla, null])), votos: {},
        ...RegraTransicao.decidirDescritiva(avaliacoes),
      };
    });
  }

  /** 13.ª classe: estágio e TFC, e se o curso ficou concluído. */
  static estagio({ alunos, estagios }) {
    const est = new Map(estagios.map((r) => [r.matricula_id, r]));
    return alunos.map((a) => {
      const e = est.get(a.matricula);
      return { aluno: a.aluno, notas: { ESTAGIO: e?.nota ?? null, TFC: e?.tfc_nota ?? null }, negativas: 0,
               situacao: e?.curso_concluido ? 'concluido' : 'pendente' };
    });
  }
}
