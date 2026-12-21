import { actualizar, camel, colunas, inserir } from '../util/sql.js';
import { naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { SQL_DESIGNACAO_TURMA } from './pessoas.js';
import { consultaPreparada } from '../infra/ligacao.js';
import { regimeDaTurma } from '../dominio/avaliacao/regimes.js';

const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

// Turma com a configuração de avaliação da classe
const SQL_TURMA = `
  SELECT t.*, ${SQL_DESIGNACAO_TURMA} AS designacao_curta, cu.sigla AS curso_sigla,
         c.codigo AS classe_codigo, c.escala_maxima, c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas,
         c.classe_de_exame, c.avaliacao_qualitativa, c.apenas_estagio, c.pesos_ac, c.ramo, cc.ordem AS classe_ordem,
         (SELECT count(*)::int FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'activa') AS total_alunos,
         (SELECT us.nome FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
          WHERE p.id = t.director_turma_id) AS director_turma_nome
  FROM turmas t
  JOIN classes c ON c.id = t.classe_id
  JOIN classes_catalogo cc ON cc.codigo = c.codigo
  LEFT JOIN cursos cu ON cu.id = t.curso_id`;

function formatar(t) {
  const regime = regimeDaTurma(t);
  const {
    designacaoCurta, cursoSigla, escalaMaxima, notaMinimaAprovacao, minimoNegativa, maxNegativas,
    classeDeExame, avaliacaoQualitativa, apenasEstagio, pesosAc, ramo, classeOrdem, classeCodigo, escolaId, ...turma
  } = camel(t);
  return {
    ...turma,
    designacao: [designacaoCurta, cursoSigla, TURNOS[t.turno]].filter(Boolean).join(' – '),
    avaliacao: { escalaMaxima, notaMinimaAprovacao, minimoNegativa, maxNegativas, classeDeExame, avaliacaoQualitativa, apenasEstagio,
                 pesosAc, ramo, tecnico: ramo === 'tecnico_profissional',
                 // As colunas da grelha de cada trimestre e o nome da média anual vêm do regime da classe (F0.9)
                 nomeMedia: regime.nomeMedia, grelhas: [1, 2, 3].map((n) => regime.grelhaDoTrimestre(n)) },
  };
}

/**
 * Carrega a turma e verifica o acesso:
 *   director, secretaria e coordenador: todas as turmas da escola;
 *   professor: só as turmas onde lecciona ou que dirige.
 * Devolve a linha da turma com { ehDirectorTurma, disciplinasDoProfessor }.
 */
export async function obterTurmaAcessivel(bd, u, turmaId) {
  const t = (await consultaPreparada(bd, 'turmas.acessivel', `${SQL_TURMA} WHERE t.id = $1 AND t.escola_id = $2`, [turmaId, u.escolaId])).rows[0];
  if (!t) throw naoEncontrado('Turma');
  t.ehDirectorTurma = u.turmasDirigidas.includes(t.id);
  t.disciplinasDoProfessor = [];
  if (u.perfil === 'professor') {
    const { rows } = await consultaPreparada(bd, 'turmas.disciplinas-professor', 'SELECT disciplina_id FROM atribuicoes WHERE turma_id = $1 AND professor_id = $2',
      [turmaId, u.professorId]);
    t.disciplinasDoProfessor = rows.map((r) => r.disciplina_id);
    if (!t.ehDirectorTurma && t.disciplinasDoProfessor.length === 0) throw naoEncontrado('Turma');
  }
  return t;
}

// RN08 (só o professor atribuído lança notas e faltas): a regra está no domínio da avaliação
export { exigirProfessorDaDisciplina } from '../dominio/avaliacao/AcessoNotas.js';

export async function listar(bd, u, { anoLectivo, classe, turno }) {
  const p = [u.escolaId];
  const filtros = ['t.escola_id = $1'];
  if (anoLectivo) { p.push(anoLectivo); filtros.push(`t.ano_lectivo_id = $${p.length}`); }
  else filtros.push('t.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = $1 AND activo)');
  if (classe) { p.push(classe); filtros.push(`t.classe_id = $${p.length}`); }
  if (turno) { p.push(turno); filtros.push(`t.turno = $${p.length}`); }
  if (u.perfil === 'professor') {
    p.push(u.professorId);
    filtros.push(`(t.director_turma_id = $${p.length}
                   OR EXISTS (SELECT 1 FROM atribuicoes a WHERE a.turma_id = t.id AND a.professor_id = $${p.length}))`);
  }
  const { rows } = await bd.query(`${SQL_TURMA} WHERE ${filtros.join(' AND ')} ORDER BY cc.ordem, t.nome, t.turno`, p);
  return rows.map(formatar);
}

export async function obter(bd, u, id) {
  const t = await obterTurmaAcessivel(bd, u, id);
  const { rows } = await bd.query(`
    SELECT a.id, a.numero_processo, a.nome, m.id AS matricula
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [id]);
  return { ...formatar(t), alunos: camel(rows) };
}

async function validarTurma(bd, u, { classe, curso }) {
  const c = (await bd.query('SELECT * FROM classes WHERE id = $1 AND escola_id = $2', [classe, u.escolaId])).rows[0];
  if (!c) throw naoEncontrado('Classe');
  if (c.ramo === 'tecnico_profissional' && !curso) throw regra('Uma turma do técnico-profissional tem de ter curso.');
  if (curso) {
    const cu = (await bd.query('SELECT * FROM cursos WHERE id = $1 AND escola_id = $2', [curso, u.escolaId])).rows[0];
    if (!cu) throw naoEncontrado('Curso');
    if (cu.ramo !== c.ramo) throw regra('O curso não pertence ao ramo da classe.');
  }
}

/** O director de turma tem de ser um professor desta escola com a conta activa. */
async function validarDirectorTurma(bd, u, professorId) {
  if (!professorId) return;
  const p = (await bd.query(`
    SELECT us.estado FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE p.id = $1 AND p.escola_id = $2`, [professorId, u.escolaId])).rows[0];
  if (!p) throw naoEncontrado('Professor');
  if (p.estado !== 'activo') throw regra('O professor escolhido para director de turma está inactivo.');
}

/** Os subdirectores criam turmas só se o director os autorizou (por omissão, sim). */
async function verificarAutorizacaoTurmas(bd, u) {
  const coluna = { subdirector_pedagogico: 'subpedagogico_cria_turmas', subdirector_administrativo: 'subadministrativo_cria_turmas' }[u.perfil];
  if (!coluna) return;
  const { rows } = await bd.query(`SELECT ${coluna} AS sim FROM escolas WHERE id = $1`, [u.escolaId]);
  if (!rows[0]?.sim) throw proibido('O director não autorizou o seu perfil a criar turmas. Peça-lhe a autorização ou que crie a turma.');
}

export async function criar(bd, u, d) {
  await verificarAutorizacaoTurmas(bd, u);
  await validarTurma(bd, u, d);
  await validarDirectorTurma(bd, u, d.directorTurma);
  return bd.transaccao(async (c) => {
    const t = await inserir(c, 'turmas', colunas({
      escolaId: u.escolaId, anoLectivoId: d.anoLectivo, classeId: d.classe, cursoId: d.curso ?? null, nome: d.nome,
      turno: d.turno, sala: d.sala, capacidade: d.capacidade, directorTurmaId: d.directorTurma,
    }));
    await registar(c, u, { entidade: 'turma', entidadeId: t.id, accao: 'criar', depois: t });
    return formatar((await c.query(`${SQL_TURMA} WHERE t.id = $1`, [t.id])).rows[0]);
  });
}

export async function actualizarTurma(bd, u, id, d) {
  return bd.transaccao(async (c) => {
    const antes = (await c.query(`${SQL_TURMA} WHERE t.id = $1 AND t.escola_id = $2 FOR UPDATE OF t`, [id, u.escolaId])).rows[0];
    if (!antes) throw naoEncontrado('Turma');
    if (d.capacidade !== undefined && d.capacidade < antes.total_alunos) {
      throw regra(`A turma já tem ${antes.total_alunos} alunos; a capacidade não pode ser menor.`);
    }
    await validarDirectorTurma(c, u, d.directorTurma);
    const depois = await actualizar(c, 'turmas', { id, escolaId: u.escolaId }, colunas({
      nome: d.nome, turno: d.turno, sala: d.sala, capacidade: d.capacidade, directorTurmaId: d.directorTurma, estado: d.estado,
    }));
    await registar(c, u, { entidade: 'turma', entidadeId: id, accao: 'actualizar', antes, depois });
    return formatar((await c.query(`${SQL_TURMA} WHERE t.id = $1`, [id])).rows[0]);
  });
}

// ======================================================================
// Atribuições (RF20)
// ======================================================================

/** Disciplinas do plano curricular da turma (com a marca de disciplina-chave). */
export async function disciplinasDaTurma(bd, turma) {
  const { rows } = await consultaPreparada(bd, 'turmas.disciplinas', `
    SELECT d.id, d.sigla, d.nome, pd.chave
    FROM planos_curriculares p
    JOIN plano_disciplinas pd ON pd.plano_id = p.id
    JOIN disciplinas d ON d.id = pd.disciplina_id
    WHERE p.classe_id = $1 AND p.curso_id IS NOT DISTINCT FROM $2
    ORDER BY pd.chave DESC, d.nome`, [turma.classe_id, turma.curso_id]);
  return rows;
}

export async function listarAtribuicoes(bd, u, turmaId) {
  await obterTurmaAcessivel(bd, u, turmaId);
  const { rows } = await bd.query(`
    SELECT a.disciplina_id AS disciplina, d.sigla, a.professor_id AS professor, us.nome AS professor_nome
    FROM atribuicoes a JOIN disciplinas d ON d.id = a.disciplina_id
    JOIN professores p ON p.id = a.professor_id JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE a.turma_id = $1 ORDER BY d.nome`, [turmaId]);
  return camel(rows);
}

export async function definirAtribuicoes(bd, u, turmaId, lista) {
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  if (u.perfil === 'coordenador') {
    const { rows } = await bd.query('SELECT 1 FROM cursos WHERE id = $1 AND coordenador_id = $2', [turma.curso_id, u.id]);
    if (!rows[0]) throw proibido('Só pode atribuir professores nas turmas dos cursos que coordena.');
  }
  const doPlano = new Set((await disciplinasDaTurma(bd, turma)).map((d) => d.id));
  for (const a of lista) if (!doPlano.has(a.disciplina)) throw regra('Há disciplinas que não fazem parte do plano curricular da turma.');
  if (new Set(lista.map((a) => a.disciplina)).size !== lista.length) throw regra('Só pode haver um professor por disciplina.');

  await bd.transaccao(async (c) => {
    const antes = (await c.query('SELECT disciplina_id, professor_id FROM atribuicoes WHERE turma_id = $1', [turmaId])).rows;
    await c.query('DELETE FROM atribuicoes WHERE turma_id = $1', [turmaId]);
    for (const a of lista) {
      await inserir(c, 'atribuicoes', { escola_id: u.escolaId, turma_id: turmaId, disciplina_id: a.disciplina, professor_id: a.professor });
    }
    await sincronizarAulas(c, turmaId); // aulas antigas (do horário que já não existe) seguem o novo professor
    await registar(c, u, { entidade: 'turma', entidadeId: turmaId, accao: 'definir_atribuicoes', antes: { antes }, depois: { lista } });
  });
  return listarAtribuicoes(bd, u, turmaId);
}

/**
 * Área do professor (o próprio): ficha, turmas do ano activo onde lecciona ou que dirige,
 * as disciplinas que lecciona em cada uma e os totais para o início.
 */
export async function areaDoProfessor(bd, u) {
  const ficha = u.professorId
    ? (await bd.query('SELECT numero_agente, habilitacoes FROM professores WHERE id = $1 AND escola_id = $2',
      [u.professorId, u.escolaId])).rows[0]
    : undefined;
  const base = {
    nome: u.nome, email: u.email, escola: u.escola ? { id: u.escola.id, nome: u.escola.nome } : null,
    temFicha: Boolean(ficha), numeroAgente: ficha?.numero_agente ?? null, habilitacoes: ficha?.habilitacoes ?? null,
  };
  if (!ficha) return { ...base, turmas: [], pendentes: [], totais: { turmas: 0, disciplinas: 0, alunos: 0 } };

  const turmas = await listar(bd, u, {});
  const { rows } = await bd.query(`
    SELECT a.turma_id, d.id, d.sigla, d.nome
    FROM atribuicoes a JOIN disciplinas d ON d.id = a.disciplina_id
    WHERE a.professor_id = $1 AND a.escola_id = $2 ORDER BY d.nome`, [u.professorId, u.escolaId]);
  const porTurma = new Map();
  for (const r of rows) {
    if (!porTurma.has(r.turma_id)) porTurma.set(r.turma_id, []);
    porTurma.get(r.turma_id).push({ id: r.id, sigla: r.sigla, nome: r.nome });
  }
  // Classe de cada turma, para o filtro do lançamento de notas
  const { rows: classes } = await bd.query(`
    SELECT t.id, c.codigo, cc.designacao, cc.ordem
    FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE t.escola_id = $1 AND t.id = ANY($2::uuid[])`, [u.escolaId, turmas.map((t) => t.id)]);
  const classeDe = new Map(classes.map((c) => [c.id, { codigo: c.codigo, designacao: c.designacao, ordem: c.ordem }]));
  // Estado de cada trimestre em cada turma: publicado (pauta publicada), aberto (aceita notas) ou fechado
  const { rows: tris } = await bd.query(`
    SELECT t.id AS turma_id, tr.numero, trimestre_aberto(tr.ano_lectivo_id, tr.numero, t.id) AS aberto,
           EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = t.id AND p.trimestre = tr.numero) AS publicado
    FROM turmas t JOIN trimestres tr ON tr.ano_lectivo_id = t.ano_lectivo_id
    WHERE t.escola_id = $1 AND t.id = ANY($2::uuid[]) ORDER BY tr.numero`, [u.escolaId, turmas.map((t) => t.id)]);
  const trimestresDe = new Map();
  for (const r of tris) {
    if (!trimestresDe.has(r.turma_id)) trimestresDe.set(r.turma_id, []);
    trimestresDe.get(r.turma_id).push({ numero: r.numero, estado: r.publicado ? 'publicado' : r.aberto ? 'aberto' : 'fechado' });
  }
  const lista = turmas.map((t) => ({
    id: t.id, designacao: t.designacao, turno: t.turno, totalAlunos: t.totalAlunos, classe: classeDe.get(t.id),
    // numerica: grelha de notas; descritiva: avaliação qualitativa (Iniciação); estagio: só estágio e TFC
    avaliacao: t.avaliacao.apenasEstagio ? 'estagio' : t.avaliacao.avaliacaoQualitativa ? 'descritiva' : 'numerica',
    minimaAprovacao: t.avaliacao.notaMinimaAprovacao,
    classeDeExame: t.avaliacao.classeDeExame, tecnico: t.avaliacao.tecnico,
    ehDirectorTurma: u.turmasDirigidas.includes(t.id), disciplinas: porTurma.get(t.id) ?? [],
    trimestres: trimestresDe.get(t.id) ?? [],
  }));
  const disciplinas = new Set(lista.flatMap((t) => t.disciplinas.map((d) => d.id)));
  return {
    ...base,
    turmas: lista,
    pendentes: await notasPorLancar(bd, u, lista),
    totais: { turmas: lista.length, disciplinas: disciplinas.size, alunos: lista.reduce((s, t) => s + t.totalAlunos, 0) },
  };
}

/**
 * O que falta lançar: em cada disciplina do professor, nos trimestres abertos e ainda não publicados,
 * quantos alunos (matrículas activas) ainda não têm a média do trimestre (MT). Inclui a data de fecho.
 */
async function notasPorLancar(bd, u, turmas) {
  const numericas = new Map(turmas.filter((t) => t.avaliacao === 'numerica').map((t) => [t.id, t]));
  if (!numericas.size) return [];
  const { rows } = await bd.query(`
    SELECT a.turma_id, a.disciplina_id, tr.numero AS trimestre, tr.fim,
           (SELECT count(*)::int FROM matriculas m WHERE m.turma_id = a.turma_id AND m.estado = 'activa') AS alunos,
           (SELECT count(*)::int FROM notas n JOIN matriculas m ON m.id = n.matricula_id AND m.estado = 'activa'
            WHERE m.turma_id = a.turma_id AND n.disciplina_id = a.disciplina_id AND n.trimestre = tr.numero
              AND n.mt IS NOT NULL) AS com_media
    FROM atribuicoes a
    JOIN turmas t ON t.id = a.turma_id
    JOIN trimestres tr ON tr.ano_lectivo_id = t.ano_lectivo_id AND trimestre_aberto(tr.ano_lectivo_id, tr.numero, t.id)
    WHERE a.professor_id = $1 AND a.escola_id = $2 AND a.turma_id = ANY($3::uuid[])
      AND NOT EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = a.turma_id AND p.trimestre = tr.numero)
    ORDER BY tr.fim, a.turma_id`, [u.professorId, u.escolaId, [...numericas.keys()]]);
  return rows.map((r) => {
    const t = numericas.get(r.turma_id);
    const d = t.disciplinas.find((x) => x.id === r.disciplina_id);
    return {
      turma: { id: t.id, designacao: t.designacao }, disciplina: d, trimestre: r.trimestre, fecha: r.fim,
      alunos: r.alunos, comMedia: r.com_media, emFalta: r.alunos - r.com_media,
    };
  }).filter((p) => p.disciplina && p.alunos > 0);
}

/**
 * Ranking da turma num trimestre: média das MT de todas as disciplinas de cada aluno (matrículas activas).
 * Sem trimestre, usa o último com notas. Empates ficam na mesma posição (1, 1, 3...).
 * Só entram os alunos com pelo menos uma MT no trimestre.
 */
export async function ranking(bd, u, turmaId, { trimestre } = {}) {
  const t = await obterTurmaAcessivel(bd, u, turmaId);
  if (t.avaliacao_qualitativa || t.apenas_estagio) {
    throw regra('Esta turma não tem notas numéricas por trimestre: não há ranking.');
  }
  const { rows: tri } = await bd.query(`
    SELECT DISTINCT n.trimestre FROM notas n JOIN matriculas m ON m.id = n.matricula_id
    WHERE m.turma_id = $1 AND m.estado = 'activa' AND n.mt IS NOT NULL ORDER BY n.trimestre`, [turmaId]);
  const comNotas = tri.map((r) => r.trimestre);
  const n = trimestre ?? comNotas.at(-1) ?? 1;
  const { rows } = await bd.query(`
    SELECT a.id, a.nome, a.numero_processo, avg(n.mt) AS media, count(n.mt)::int AS disciplinas
    FROM matriculas m
    JOIN alunos a ON a.id = m.aluno_id
    JOIN notas n ON n.matricula_id = m.id AND n.trimestre = $2 AND n.mt IS NOT NULL
    WHERE m.turma_id = $1 AND m.estado = 'activa'
    GROUP BY a.id, a.nome, a.numero_processo
    ORDER BY avg(n.mt) DESC, a.nome`, [turmaId, n]);
  let posicao = 0;
  let anterior = null;
  const alunos = rows.map((r, i) => {
    const media = Math.round(Number(r.media) * 100) / 100;
    if (media !== anterior) { posicao = i + 1; anterior = media; }
    return {
      posicao, media, disciplinas: r.disciplinas,
      aluno: { id: r.id, nome: r.nome, numeroProcesso: r.numero_processo },
    };
  });
  return {
    trimestre: n, trimestresComNotas: comNotas, totalAlunos: t.total_alunos,
    minimaAprovacao: t.nota_minima_aprovacao, escalaMaxima: t.escala_maxima, alunos,
  };
}

/**
 * Depois de mudar as atribuições de uma turma: as aulas gravadas (do antigo horário, que já não se edita) passam
 * para o novo professor e as de disciplinas sem professor saem. Mantém a tabela coerente com as atribuições.
 */
async function sincronizarAulas(c, turmaId) {
  await c.query(`DELETE FROM aulas a WHERE a.turma_id = $1
                 AND NOT EXISTS (SELECT 1 FROM atribuicoes t WHERE t.turma_id = a.turma_id AND t.disciplina_id = a.disciplina_id)`, [turmaId]);
  await c.query(`UPDATE aulas a SET professor_id = t.professor_id FROM atribuicoes t
                 WHERE a.turma_id = $1 AND t.turma_id = a.turma_id AND t.disciplina_id = a.disciplina_id AND a.professor_id <> t.professor_id`,
  [turmaId]);
}

/**
 * Painel «Distribuição»: as turmas do ano (sem as de avaliação descritiva e de estágio), as disciplinas do
 * plano de cada uma com a carga horária e o professor atribuído, e os professores da escola com as
 * disciplinas que leccionam. O coordenador vê só as turmas dos cursos que coordena.
 * Grava-se turma a turma, com PUT /turmas/:id/atribuicoes.
 */
export async function distribuicao(bd, u, { anoLectivo }) {
  const turmas = (await listar(bd, u, { anoLectivo }))
    .filter((t) => !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio);
  let visiveis = turmas;
  if (u.perfil === 'coordenador') {
    const { rows } = await bd.query('SELECT id FROM cursos WHERE escola_id = $1 AND coordenador_id = $2', [u.escolaId, u.id]);
    const meus = new Set(rows.map((r) => r.id));
    visiveis = turmas.filter((t) => meus.has(t.cursoId));
  }
  const ids = visiveis.map((t) => t.id);
  const plano = ids.length ? (await bd.query(`
    SELECT t.id AS turma, d.id, d.sigla, d.nome, pd.chave, pd.carga_horaria_semanal AS carga, a.professor_id AS professor
    FROM turmas t
    JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = p.id
    JOIN disciplinas d ON d.id = pd.disciplina_id
    LEFT JOIN atribuicoes a ON a.turma_id = t.id AND a.disciplina_id = d.id
    WHERE t.id = ANY($1) ORDER BY d.nome`, [ids])).rows : [];
  const porTurma = new Map(ids.map((id) => [id, []]));
  for (const r of plano) porTurma.get(r.turma).push({ id: r.id, sigla: r.sigla, nome: r.nome, chave: r.chave, carga: r.carga, professor: r.professor });
  const professores = (await bd.query(`
    SELECT p.id, us.nome, us.estado,
           coalesce((SELECT array_agg(pd.disciplina_id::text) FROM professor_disciplinas pd WHERE pd.professor_id = p.id), '{}') AS disciplinas
    FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE p.escola_id = $1 ORDER BY us.nome`, [u.escolaId])).rows;
  return {
    turmas: visiveis.map((t) => ({ id: t.id, designacao: t.designacao, classeId: t.classeId, cursoId: t.cursoId, disciplinas: porTurma.get(t.id) })),
    professores,
  };
}
