import { naoEncontrado } from '../middleware/erros.js';
import { listar } from './turmas.js';
import { alunosPermitidos } from './portal.js';
import { SQL_DESIGNACAO_TURMA } from './pessoas.js';

// Quadro de honra: os alunos com média igual ou superior a 15 valores (na escala de 0 a 20), num trimestre ou
// no ano lectivo. A média é a das MT de todas as disciplinas (como no ranking da turma); a do ano junta as MT
// de todos os trimestres com notas. Só entra quem tem todas as MT que a turma já tem nesse período, para que
// uma só disciplina lançada não ponha ninguém no quadro. Nas classes de escala 0 a 10 o limiar é 7,5.
// Ficam de fora as turmas de avaliação descritiva e as de estágio. No portal só contam os trimestres publicados.

export const LIMIAR = 15;
export const PERIODOS = [1, 2, 3, 'ano'];

/** O limiar na escala da classe: 15 em 20, 7,5 em 10. */
export const limiarDaEscala = (escala) => (LIMIAR * Number(escala)) / 20;

/**
 * Do resultado da consulta à lista do quadro: média com duas casas, só as que chegam ao limiar da escala,
 * da maior para a menor (empates pelo nome) e com posições (empates na mesma posição: 1, 1, 3...).
 * @param {{ media: number|string, escala: number, nome: string }[]} linhas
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

/** Os trimestres de um período: um só, ou os três para o ano (no portal, só os publicados). */
function trimestresDoPeriodo(periodo, permitidos = [1, 2, 3]) {
  if (periodo === 'ano') return permitidos;
  return permitidos.includes(periodo) ? [periodo] : [];
}

/** Trimestres com alguma MT nestas turmas (entre os permitidos). */
async function trimestresComNotas(bd, turmaIds, permitidos = [1, 2, 3]) {
  if (!turmaIds.length || !permitidos.length) return [];
  const { rows } = await bd.query(`
    SELECT DISTINCT n.trimestre FROM notas n JOIN matriculas m ON m.id = n.matricula_id
    WHERE m.turma_id = ANY($1::uuid[]) AND m.estado = 'activa' AND n.mt IS NOT NULL AND n.trimestre = ANY($2::int[])
    ORDER BY n.trimestre`, [turmaIds, permitidos]);
  return rows.map((r) => r.trimestre);
}

/**
 * Médias de cada aluno (matrículas activas) nas turmas e trimestres pedidos. Só os alunos que têm todas as MT
 * (disciplina e trimestre) que já existem na turma nesse período.
 */
async function medias(bd, turmaIds, trimestres) {
  if (!turmaIds.length || !trimestres.length) return [];
  const { rows } = await bd.query(`
    WITH base AS (
      SELECT m.turma_id, m.aluno_id, n.disciplina_id, n.trimestre, n.mt
      FROM matriculas m JOIN notas n ON n.matricula_id = m.id
      WHERE m.turma_id = ANY($1::uuid[]) AND m.estado = 'activa' AND n.trimestre = ANY($2::int[]) AND n.mt IS NOT NULL
    ), na_turma AS (
      SELECT turma_id, count(DISTINCT disciplina_id::text || '|' || trimestre)::int AS total FROM base GROUP BY turma_id
    ), por_aluno AS (
      SELECT turma_id, aluno_id, avg(mt) AS media, count(*)::int AS notas, count(DISTINCT disciplina_id)::int AS disciplinas
      FROM base GROUP BY turma_id, aluno_id
    )
    SELECT p.turma_id, p.media, p.disciplinas, a.id, a.nome, a.numero_processo
    FROM por_aluno p
    JOIN na_turma t ON t.turma_id = p.turma_id
    JOIN alunos a ON a.id = p.aluno_id
    WHERE p.notas = t.total`, [turmaIds, trimestres]);
  return rows;
}

/** Monta a resposta: os alunos ordenados, cada um com a turma e a escala. */
function montar(rows, turmas, { comProcesso }) {
  const porId = new Map(turmas.map((t) => [t.id, t]));
  return ordenarQuadro(rows.map((r) => ({
    media: r.media, nome: r.nome, escala: porId.get(r.turma_id).escala, disciplinas: r.disciplinas,
    aluno: { id: r.id, nome: r.nome, ...(comProcesso ? { numeroProcesso: r.numero_processo } : {}) },
    turma: { id: r.turma_id, designacao: porId.get(r.turma_id).designacao },
  }))).map(({ posicao, media, escala, disciplinas, aluno, turma }) => ({ posicao, media, escalaMaxima: escala, disciplinas, aluno, turma }));
}

/** O período pedido, ou o último trimestre com notas (o 1.º se ainda não houver notas). */
const periodoPedido = (periodo, comNotas) => periodo ?? comNotas.at(-1) ?? 1;

/**
 * Quadro de honra da escola (painéis da direcção, secretaria, coordenação e professor), no ano lectivo activo.
 * O professor vê as turmas onde lecciona ou que dirige. Com `turma`, só essa turma.
 */
export async function daEscola(bd, u, { periodo, turma } = {}) {
  const todas = (await listar(bd, u, {}))
    .filter((t) => !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio)
    .map((t) => ({ id: t.id, designacao: t.designacao, escala: t.avaliacao.escalaMaxima }));
  let turmas = todas;
  if (turma) {
    turmas = todas.filter((t) => t.id === turma);
    if (!turmas.length) throw naoEncontrado('Turma');
  }
  const ids = turmas.map((t) => t.id);
  const comNotas = await trimestresComNotas(bd, ids);
  const p = periodoPedido(periodo, comNotas);
  const alunos = montar(await medias(bd, ids, trimestresDoPeriodo(p)), turmas, { comProcesso: true });
  return {
    periodo: p, trimestresComNotas: comNotas, limiar: LIMIAR,
    turmas: todas.map(({ id, designacao }) => ({ id, designacao })), alunos,
  };
}

/**
 * Quadro de honra da turma do aluno, no portal (encarregado e aluno): só com os trimestres publicados.
 * Mostra o nome e a média; não mostra o número de processo dos colegas.
 */
export async function doPortal(bd, u, alunoId, { periodo } = {}) {
  const permitidos = await alunosPermitidos(bd, u);
  if (!permitidos.some((a) => a.id === alunoId)) throw naoEncontrado('Aluno');
  const { rows } = await bd.query(`
    SELECT t.id, ${SQL_DESIGNACAO_TURMA} AS designacao, c.escala_maxima, c.avaliacao_qualitativa, c.apenas_estagio
    FROM matriculas m
    JOIN anos_lectivos al ON al.id = m.ano_lectivo_id
    JOIN turmas t ON t.id = m.turma_id
    JOIN classes c ON c.id = t.classe_id
    JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE m.aluno_id = $1 AND m.estado = 'activa' ORDER BY al.activo DESC, al.designacao DESC LIMIT 1`, [alunoId]);
  const t = rows[0];
  if (!t || t.avaliacao_qualitativa || t.apenas_estagio) {
    return { disponivel: false, periodo: null, trimestresComNotas: [], limiar: LIMIAR, turmas: [], alunos: [] };
  }
  const publicados = (await bd.query('SELECT trimestre FROM publicacoes WHERE turma_id = $1 ORDER BY trimestre', [t.id]))
    .rows.map((r) => r.trimestre);
  const turmas = [{ id: t.id, designacao: t.designacao, escala: t.escala_maxima }];
  const comNotas = await trimestresComNotas(bd, [t.id], publicados);
  const p = periodoPedido(periodo, comNotas);
  const alunos = montar(await medias(bd, [t.id], trimestresDoPeriodo(p, publicados)), turmas, { comProcesso: false });
  return {
    disponivel: true, periodo: p, trimestresComNotas: comNotas, limiar: LIMIAR,
    turmas: [{ id: t.id, designacao: t.designacao }], alunos,
  };
}
