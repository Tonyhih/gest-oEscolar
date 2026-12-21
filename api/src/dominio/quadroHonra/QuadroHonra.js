import { regra, naoEncontrado } from '../partilhado/erros.js';

/**
 * Quadro de honra (Fase 3, domínio): os alunos com média igual ou superior a 15 valores (na escala de 0 a 20),
 * num trimestre ou no ano lectivo. A média é a das MT de todas as disciplinas (como no ranking da turma); a do ano
 * junta as MT de todos os trimestres com notas. Só entra quem tem todas as MT que a turma já tem nesse período,
 * para que uma só disciplina lançada não ponha ninguém no quadro. Nas classes de escala 0 a 10 o limiar é 7,5.
 * Ficam de fora as turmas de avaliação descritiva e as de estágio. No portal só contam os trimestres publicados.
 *
 * Responsabilidade única: as regras e os cálculos, sobre os dados já lidos; quem lê é o repositório.
 */
export const LIMIAR = 15;
export const PERIODOS = [1, 2, 3, 'ano'];

/** O limiar na escala da classe: 15 em 20, 7,5 em 10. */
export const limiarDaEscala = (escala) => (LIMIAR * Number(escala)) / 20;

/**
 * Do resultado da consulta à lista do quadro: média com duas casas, só as que chegam ao limiar da escala,
 * da maior para a menor (empates pelo nome) e com posições (empates na mesma posição: 1, 1, 3...).
 * @param {{ media: number|string, escala: number, nome: string, [campo: string]: any }[]} linhas
 * @returns {{ media: number, escala: number, nome: string, posicao: number, [campo: string]: any }[]}
 */
export function ordenarQuadro(linhas) {
  const lista = linhas
    .map((l) => ({ ...l, media: Math.round(Number(l.media) * 100) / 100 }))
    .filter((l) => l.media >= limiarDaEscala(l.escala))
    // Na mesma ordem, uma média de 7,5 em 10 vale tanto como 15 em 20
    .sort((a, b) => b.media / b.escala - a.media / a.escala || a.nome.localeCompare(b.nome, 'pt'));
  let posicao = 0;
  let anterior = null;
  return lista.map((l, i) => {
    const relativa = l.media / l.escala;
    if (relativa !== anterior) { posicao = i + 1; anterior = relativa; }
    return { ...l, posicao };
  });
}

/**
 * Posição de um aluno na sua turma, entre todos os que têm todas as MT do período (não só os do quadro).
 * Para o portal: devolve só a posição do próprio, quantos alunos contam e a média da turma, nunca os outros nomes.
 * A média da turma só vai com 5 alunos ou mais, para não se poder deduzir a média de um colega.
 * @param {{ id: string, media: number|string }[]} rows
 * @param {string} alunoId
 * @returns {{ posicao: number, total: number, media: number, mediaTurma: number|null } | null}
 */
export function posicaoNaTurma(rows, alunoId) {
  const lista = rows.map((r) => ({ id: r.id, media: Math.round(Number(r.media) * 100) / 100 }))
    .sort((a, b) => b.media - a.media);
  const i = lista.findIndex((l) => l.id === alunoId);
  if (i < 0) return null;
  const media = lista[i].media;
  const posicao = lista.findIndex((l) => l.media === media) + 1; // empates na mesma posição
  const mediaTurma = lista.length >= 5
    ? Math.round((lista.reduce((t, l) => t + l.media, 0) / lista.length) * 100) / 100 : null;
  return { posicao, total: lista.length, media, mediaTurma };
}

export const QuadroHonra = {
  /** As turmas que entram no quadro: sem avaliação descritiva e sem as de estágio. */
  turmasElegiveis(turmas) {
    return turmas
      .filter((t) => !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio)
      .map((t) => ({ id: t.id, designacao: t.designacao, escala: t.avaliacao.escalaMaxima }));
  },

  /** Com `turma`, só essa (tem de ser uma das que o utilizador vê). */
  filtrarTurma(todas, turma) {
    if (!turma) return todas;
    const turmas = todas.filter((t) => t.id === turma);
    if (!turmas.length) throw naoEncontrado('Turma');
    return turmas;
  },

  /** Os trimestres de um período: um só, ou os três para o ano (no portal, só os publicados). */
  trimestresDoPeriodo(periodo, permitidos = [1, 2, 3]) {
    if (periodo === 'ano') return permitidos;
    return permitidos.includes(periodo) ? [periodo] : [];
  },

  /** O período pedido, ou o último trimestre com notas (o 1.º se ainda não houver notas). */
  periodoPedido(periodo, comNotas) { return periodo ?? comNotas.at(-1) ?? 1; },

  /** O período como fica guardado no quadro especial («ano» ou o número do trimestre). */
  periodoGuardado(p) { return p === 'ano' ? 'ano' : Number(p); },

  /** Monta a resposta: os alunos ordenados, cada um com a turma e a escala (o número de processo só nos painéis). */
  montar(rows, turmas, { comProcesso }) {
    const porId = new Map(turmas.map((t) => [t.id, t]));
    return ordenarQuadro(rows.map((r) => ({
      media: r.media, nome: r.nome, escala: porId.get(r.turma_id).escala, disciplinas: r.disciplinas,
      aluno: { id: r.id, nome: r.nome, ...(comProcesso ? { numeroProcesso: r.numero_processo } : {}) },
      turma: { id: r.turma_id, designacao: porId.get(r.turma_id).designacao },
    }))).map(({ posicao, media, escala, disciplinas, aluno, turma }) => ({ posicao, media, escalaMaxima: escala, disciplinas, aluno, turma }));
  },

  /** No portal, a turma do aluno conta só se tiver notas numéricas (nem descritiva nem só estágio). */
  turmaDoPortalElegivel(t) { return Boolean(t) && !t.avaliacao_qualitativa && !t.apenas_estagio; },

  /** A resposta do portal quando a turma do aluno não tem quadro de honra. */
  semQuadroNoPortal() {
    return { disponivel: false, periodo: null, trimestresComNotas: [], limiar: LIMIAR, turmas: [], alunos: [], proprio: null };
  },

  // -------------------------------------------------- Quadro especial (publicado no portal, com fotografias)

  exigirAnoActivo(ano) {
    if (!ano) throw regra('Ainda não há um ano lectivo activo.');
    return ano;
  },

  exigirConfigurado(q) {
    if (!q) throw regra('Guarde primeiro o período e o título do quadro de honra especial.');
    return q;
  },

  /** Só se juntam fotografias aos alunos que estão no quadro (no período escolhido). */
  exigirNoQuadro(lista, alunoId) {
    if (!lista.some((x) => x.aluno.id === alunoId)) throw regra('Só se juntam fotografias aos alunos que estão no quadro de honra.');
  },

  /** A lista que fica guardada ao publicar: sem o número de processo nem o id da turma. */
  listaParaPublicar(candidatos) {
    const lista = candidatos.map(({ posicao, media, escalaMaxima, disciplinas, aluno, turma }) => ({
      posicao, media, escalaMaxima, disciplinas, aluno: { id: aluno.id, nome: aluno.nome }, turma: { designacao: turma.designacao },
    }));
    if (!lista.length) throw regra('Ainda não há alunos no quadro de honra deste período: nada a publicar.');
    return lista;
  },

  formatar(q) {
    if (!q) return null;
    return {
      id: q.id, periodo: QuadroHonra.periodoGuardado(q.periodo), titulo: q.titulo, publicado: q.publicado,
      publicadoEm: q.publicado_em, actualizadoEm: q.actualizado_em,
    };
  },

  /** Cada aluno da lista com a indicação de ter (ou não) fotografia. */
  comFotografia(lista, fotos) { return lista.map((x) => ({ ...x, fotografia: fotos.has(x.aluno.id) })); },

  /** Só se vê a fotografia de quem está no quadro publicado. */
  exigirFotografiaPublicada(q, doAluno) {
    if (!q || !q.alunos.some((x) => x.aluno.id === doAluno)) throw naoEncontrado('Fotografia');
  },
};
