import { naoEncontrado, regra } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { lerImagemDataUrl } from '../util/imagem.js';
import { listarTurmas as listar } from '../aplicacao/turmas/index.js';
import { alunosPermitidos } from '../aplicacao/portal/partilhado.js';
import { SQL_DESIGNACAO_TURMA } from '../repositorios/sqlPartilhado.js';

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
    return { disponivel: false, periodo: null, trimestresComNotas: [], limiar: LIMIAR, turmas: [], alunos: [], proprio: null };
  }
  const publicados = (await bd.query('SELECT trimestre FROM publicacoes WHERE turma_id = $1 ORDER BY trimestre', [t.id]))
    .rows.map((r) => r.trimestre);
  const turmas = [{ id: t.id, designacao: t.designacao, escala: t.escala_maxima }];
  const comNotas = await trimestresComNotas(bd, [t.id], publicados);
  const p = periodoPedido(periodo, comNotas);
  const linhas = await medias(bd, [t.id], trimestresDoPeriodo(p, publicados));
  const alunos = montar(linhas, turmas, { comProcesso: false });
  return {
    disponivel: true, periodo: p, trimestresComNotas: comNotas, limiar: LIMIAR,
    turmas: [{ id: t.id, designacao: t.designacao }], alunos,
    // O lugar do próprio aluno (ou do educando) na turma, sem os nomes dos colegas
    proprio: posicaoNaTurma(linhas, alunoId), escalaMaxima: t.escala_maxima,
  };
}

// ======================================================================
// Quadro de honra especial: publicado no portal, com fotografias
// ======================================================================
// O director, o subdirector pedagógico ou a secretaria escolhem o período e o título, juntam as fotografias dos
// alunos do quadro (só desses) e publicam. Ao publicar, a lista fica guardada tal como estava (posição, média,
// turma); o portal mostra essa lista e as fotografias. Os painéis da app continuam com o quadro sem fotografias.

/** Tamanho máximo de uma fotografia (já reduzida no navegador). */
export const MAX_FOTOGRAFIA = 70000;
/**
 * Lê uma fotografia enviada como «data:image/...;base64,...»: só JPEG, PNG ou WebP (confirmado pelos primeiros
 * bytes, não só pelo tipo declarado) e até MAX_FOTOGRAFIA bytes. Devolve { tipo, base64 }.
 */
export function lerFotografia(imagem) {
  return lerImagemDataUrl(imagem, MAX_FOTOGRAFIA, {
    tipo: 'A fotografia tem de ser uma imagem JPEG, PNG ou WebP.',
    grande: 'A fotografia é grande demais: reduza-a e tente de novo.',
    invalida: 'O ficheiro não é uma imagem válida.',
  });
}

async function anoActivo(bd, u) {
  const a = (await bd.query('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [u.escolaId])).rows[0];
  if (!a) throw regra('Ainda não há um ano lectivo activo.');
  return a;
}

async function quadroDoAno(bd, u, anoId) {
  return (await bd.query('SELECT * FROM quadros_honra WHERE escola_id = $1 AND ano_lectivo_id = $2', [u.escolaId, anoId])).rows[0] ?? null;
}

async function comFotografia(bd, quadroId) {
  if (!quadroId) return new Set();
  const { rows } = await bd.query('SELECT aluno_id FROM quadro_honra_fotografias WHERE quadro_id = $1', [quadroId]);
  return new Set(rows.map((r) => r.aluno_id));
}

const periodoGuardado = (p) => (p === 'ano' ? 'ano' : Number(p));

function formatarQuadro(q) {
  if (!q) return null;
  return {
    id: q.id, periodo: periodoGuardado(q.periodo), titulo: q.titulo, publicado: q.publicado,
    publicadoEm: q.publicado_em, actualizadoEm: q.actualizado_em,
  };
}

/** Os alunos que entram no quadro especial: os do quadro calculado da escola inteira, no período escolhido. */
async function candidatos(bd, u, periodo) {
  return (await daEscola(bd, u, { periodo })).alunos;
}

/**
 * Estado do quadro especial no ano activo: a configuração, os alunos que entram agora (com ou sem fotografia)
 * e a lista publicada.
 */
export async function especial(bd, u) {
  const ano = await anoActivo(bd, u);
  const q = await quadroDoAno(bd, u, ano.id);
  const periodo = q ? periodoGuardado(q.periodo) : undefined;
  const fotos = await comFotografia(bd, q?.id);
  const lista = await candidatos(bd, u, periodo);
  return {
    anoLectivo: { id: ano.id, designacao: ano.designacao },
    quadro: formatarQuadro(q),
    alunos: lista.map((x) => ({ ...x, fotografia: fotos.has(x.aluno.id) })),
    publicados: q?.publicado ? q.alunos.map((x) => ({ ...x, fotografia: fotos.has(x.aluno.id) })) : [],
  };
}

/** Guarda o período e o título (não muda o que já está publicado: para isso publica-se de novo). */
export async function guardarEspecial(bd, u, { periodo, titulo }) {
  const ano = await anoActivo(bd, u);
  const { rows } = await bd.query(`
    INSERT INTO quadros_honra (escola_id, ano_lectivo_id, periodo, titulo, actualizado_por)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (escola_id, ano_lectivo_id)
    DO UPDATE SET periodo = EXCLUDED.periodo, titulo = EXCLUDED.titulo, actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()
    RETURNING *`, [u.escolaId, ano.id, String(periodo), titulo, u.id]);
  await registar(bd, u, { entidade: 'quadro_honra', entidadeId: rows[0].id, accao: 'configurar', depois: { periodo: String(periodo), titulo } });
  return formatarQuadro(rows[0]);
}

async function exigirQuadro(bd, u) {
  const ano = await anoActivo(bd, u);
  const q = await quadroDoAno(bd, u, ano.id);
  if (!q) throw regra('Guarde primeiro o período e o título do quadro de honra especial.');
  return q;
}

/** Só se juntam fotografias aos alunos que estão no quadro (no período escolhido). */
export async function guardarFotografia(bd, u, alunoId, { imagem }) {
  const q = await exigirQuadro(bd, u);
  const lista = await candidatos(bd, u, periodoGuardado(q.periodo));
  if (!lista.some((x) => x.aluno.id === alunoId)) throw regra('Só se juntam fotografias aos alunos que estão no quadro de honra.');
  const f = lerFotografia(imagem);
  await bd.query(`
    INSERT INTO quadro_honra_fotografias (escola_id, quadro_id, aluno_id, tipo, imagem, enviada_por)
    VALUES ($1, $2, $3, $4, decode($5, 'base64'), $6)
    ON CONFLICT (quadro_id, aluno_id)
    DO UPDATE SET tipo = EXCLUDED.tipo, imagem = EXCLUDED.imagem, enviada_por = EXCLUDED.enviada_por, enviada_em = now()`,
  [u.escolaId, q.id, alunoId, f.tipo, f.base64, u.id]);
  await registar(bd, u, { entidade: 'quadro_honra', entidadeId: q.id, accao: 'fotografia', depois: { aluno: alunoId } });
  return { fotografia: true };
}

export async function apagarFotografia(bd, u, alunoId) {
  const q = await exigirQuadro(bd, u);
  await bd.query('DELETE FROM quadro_honra_fotografias WHERE quadro_id = $1 AND aluno_id = $2', [q.id, alunoId]);
  await registar(bd, u, { entidade: 'quadro_honra', entidadeId: q.id, accao: 'apagar_fotografia', depois: { aluno: alunoId } });
  return { fotografia: false };
}

async function lerImagem(bd, quadroId, alunoId) {
  const r = (await bd.query(`SELECT tipo, encode(imagem, 'base64') AS b64 FROM quadro_honra_fotografias
    WHERE quadro_id = $1 AND aluno_id = $2`, [quadroId, alunoId])).rows[0];
  if (!r) throw naoEncontrado('Fotografia');
  return { imagem: `data:${r.tipo};base64,${r.b64.replace(/\s/g, '')}` };
}

export async function fotografia(bd, u, alunoId) {
  const q = await exigirQuadro(bd, u);
  return lerImagem(bd, q.id, alunoId);
}

/** Publica no portal: guarda a lista de agora (só os alunos com 15 ou mais no período escolhido). */
export async function publicarEspecial(bd, u) {
  const q = await exigirQuadro(bd, u);
  const lista = (await candidatos(bd, u, periodoGuardado(q.periodo)))
    .map(({ posicao, media, escalaMaxima, disciplinas, aluno, turma }) => ({
      posicao, media, escalaMaxima, disciplinas, aluno: { id: aluno.id, nome: aluno.nome }, turma: { designacao: turma.designacao },
    }));
  if (!lista.length) throw regra('Ainda não há alunos no quadro de honra deste período: nada a publicar.');
  const { rows } = await bd.query(`UPDATE quadros_honra SET alunos = $2::jsonb, publicado = true, publicado_em = now(), publicado_por = $3
    WHERE id = $1 RETURNING *`, [q.id, JSON.stringify(lista), u.id]);
  await registar(bd, u, { entidade: 'quadro_honra', entidadeId: q.id, accao: 'publicar', depois: { periodo: q.periodo, alunos: lista.length } });
  return formatarQuadro(rows[0]);
}

export async function retirarEspecial(bd, u) {
  const q = await exigirQuadro(bd, u);
  const { rows } = await bd.query('UPDATE quadros_honra SET publicado = false WHERE id = $1 RETURNING *', [q.id]);
  await registar(bd, u, { entidade: 'quadro_honra', entidadeId: q.id, accao: 'retirar' });
  return formatarQuadro(rows[0]);
}

/** O quadro publicado da escola do aluno, no ano activo (portal). */
async function publicadoDoPortal(bd, u, alunoId) {
  const permitidos = await alunosPermitidos(bd, u);
  if (!permitidos.some((a) => a.id === alunoId)) throw naoEncontrado('Aluno');
  const q = (await bd.query(`SELECT q.* FROM quadros_honra q JOIN anos_lectivos al ON al.id = q.ano_lectivo_id AND al.activo
    WHERE q.escola_id = $1 AND q.publicado`, [u.escolaId])).rows[0];
  return q ?? null;
}

/** Portal: o quadro especial publicado (lista guardada ao publicar) e quem tem fotografia. */
export async function especialDoPortal(bd, u, alunoId) {
  const q = await publicadoDoPortal(bd, u, alunoId);
  if (!q) return { publicado: false };
  const fotos = await comFotografia(bd, q.id);
  return {
    publicado: true, titulo: q.titulo, periodo: periodoGuardado(q.periodo), publicadoEm: q.publicado_em, limiar: LIMIAR,
    alunos: q.alunos.map((x) => ({ ...x, fotografia: fotos.has(x.aluno.id) })),
  };
}

/** Portal: a fotografia de um aluno do quadro publicado (só dos alunos que lá estão). */
export async function fotografiaDoPortal(bd, u, alunoId, doAluno) {
  const q = await publicadoDoPortal(bd, u, alunoId);
  if (!q || !q.alunos.some((x) => x.aluno.id === doAluno)) throw naoEncontrado('Fotografia');
  return lerImagem(bd, q.id, doAluno);
}
