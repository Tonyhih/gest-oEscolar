import { regra } from '../partilhado/erros.js';
import { mediaArredondada } from '../avaliacao/MediasCertificado.js';

// Declarações (DP 227/25, art. 5.º a)): de frequência, com notas, de conclusão de classe (comprovativo provisório
// até ao certificado) e de transferência. Não há modelo oficial publicado: os textos seguem o catálogo dos documentos
// escolares (modelos DECL_FREQUENCIA, DECL_CONCLUSAO e DECL_TRANSFERENCIA). Sem SQL nem HTTP.

/** Situação no fim do ano → como aparece na declaração. */
const SITUACOES = { transita: 'aprovado(a)', nao_transita: 'não aprovado(a)', pendente: 'com a avaliação pendente' };

/** «10.ª classe», «Iniciação». */
export const textoClasse = (codigo) => (codigo === 'INI' ? 'Iniciação' : `${codigo}.ª classe`);

/** «, na especialidade de Técnico de Informática» / «, na área de Ciências Humanas» / '' sem curso. */
export const textoCurso = (curso) => {
  if (!curso?.nome) return '';
  return curso.ramo === 'geral' ? `, na área de ${curso.nome}` : `, na especialidade de ${curso.nome}`;
};

/** Princípio: responsabilidade única (as regras e as contas das declarações novas). */
export class Declaracao {
  /**
   * Declaração de conclusão: só com o ano fechado (3.º trimestre publicado), notas finais em todas as disciplinas
   * e o aluno aprovado. A média final é a média das notas finais, arredondada à unidade.
   * @param {{ tipo: string, trimestresPublicados?: number[], disciplinas?: {nome: string, notaFinal: any}[],
   *   situacao?: {situacao: string}|null }} academico  o resumo da matrícula (portal)
   */
  static conclusao(academico) {
    if (academico.tipo !== 'notas') throw regra('Nesta classe não há notas numéricas: emita uma declaração de frequência.');
    if (!academico.trimestresPublicados?.includes(3)) throw regra('O ano lectivo ainda não terminou: o 3.º trimestre não está publicado.');
    const disciplinas = academico.disciplinas ?? [];
    if (!disciplinas.length || disciplinas.some((d) => d.notaFinal === null || d.notaFinal === undefined)) {
      throw regra('Faltam notas finais: a declaração de conclusão precisa de todas.');
    }
    if (academico.situacao?.situacao !== 'transita') throw regra('O aluno não concluiu a classe com aproveitamento.');
    return {
      mediaFinal: mediaArredondada(disciplinas.map((d) => d.notaFinal)),
      situacao: SITUACOES.transita,
      notas: disciplinas.map((d) => ({ nome: d.nome, notaFinal: Number(d.notaFinal) })),
    };
  }

  /**
   * Declaração de transferência: as notas publicadas até à data e as faltas de cada disciplina (justificadas e
   * injustificadas, todos os trimestres).
   * @param {{ tipo: string, disciplinas?: {nome: string, trimestres: any[]}[], faltas?: {nome: string,
   *   justificadas: number, injustificadas: number}[], situacao?: {situacao: string}|null }} academico
   * @param {{ estado: string }} matricula
   */
  static transferencia(academico, matricula) {
    const faltas = new Map();
    for (const f of academico.faltas ?? []) faltas.set(f.nome, (faltas.get(f.nome) ?? 0) + f.justificadas + f.injustificadas);
    const comNotas = academico.tipo === 'notas';
    const nomes = comNotas ? academico.disciplinas.map((d) => d.nome) : [...faltas.keys()];
    const situacao = academico.situacao ? SITUACOES[academico.situacao.situacao] ?? 'com a matrícula activa'
      : matricula.estado === 'activa' ? 'com a matrícula activa' : 'com a matrícula concluída';
    return {
      situacao, comNotas,
      linhas: nomes.map((nome) => ({
        nome,
        trimestres: comNotas ? academico.disciplinas.find((d) => d.nome === nome).trimestres : [],
        faltas: faltas.get(nome) ?? 0,
      })),
    };
  }
}
