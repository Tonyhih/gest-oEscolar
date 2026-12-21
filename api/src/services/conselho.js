import { camel } from '../util/sql.js';
import { conflito, naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { ehPedagogica } from '../middleware/autorizacao.js';
import { registar } from './auditoria.js';
import { decidirTransicao } from './avaliacao.js';
import { disciplinasDaTurma, obterTurmaAcessivel } from './turmas.js';
import { exigirLeituraDisciplina } from '../dominio/avaliacao/AcessoNotas.js';
import { contexto } from './cabecalhoDocumentos.js';
import * as pdf from '../pdf/gerador.js';
import { ehTecnico, nomeMedia, nomesProvas, soMac } from '../util/regimes.js';
import { linhaPerfil as perfilLinha } from '../util/perfilAproveitamento.js';

// ======================================================================
// Conselho de notas (fim do ano lectivo)
//
// O director de turma (ou o director) abre o conselho depois de publicado o
// 3.º trimestre, regista os votos e fecha a acta. Um voto soma valores à
// nota final calculada de um aluno numa disciplina; a vista
// v_resultados_disciplina já devolve a nota final com os votos, por isso a
// pauta final, a transição e os certificados usam-na sem mais nada.
// ======================================================================

const ESTADOS_AVALIADOS = ['activa', 'concluida'];

/** Turma acessível e com notas numéricas. Diz se o utilizador pode gerir o conselho. */
async function turmaDoConselho(bd, u, turmaId) {
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  if (turma.avaliacao_qualitativa) throw regra('A Iniciação tem avaliação descritiva: não há conselho de notas com votos.');
  if (turma.apenas_estagio) throw regra('A 13.ª classe é só de estágio e TFC: não há conselho de notas com votos.');
  turma.podeGerir = ehPedagogica(u) || turma.ehDirectorTurma;
  return turma;
}

function exigirGestao(turma) {
  if (!turma.podeGerir) throw proibido('Só o director de turma ou o director gerem o conselho de notas.');
}

async function conselhoDaTurma(bd, turmaId, { bloquear = false } = {}) {
  return (await bd.query(`SELECT * FROM conselhos_notas WHERE turma_id = $1${bloquear ? ' FOR UPDATE' : ''}`, [turmaId])).rows[0];
}

async function exigirAberto(c, turmaId) {
  const cn = await conselhoDaTurma(c, turmaId, { bloquear: true });
  if (!cn) throw regra('O conselho de notas desta turma ainda não foi aberto.');
  if (cn.estado !== 'aberto') throw regra('A acta do conselho de notas está fechada. Só o director a pode reabrir.');
  return cn;
}

async function terceiroTrimestrePublicado(bd, turmaId) {
  const { rows } = await bd.query('SELECT 1 FROM publicacoes WHERE turma_id = $1 AND trimestre = 3', [turmaId]);
  return rows.length > 0;
}

/** Professores da turma (atribuições e director de turma), para a lista de presenças. */
async function professoresDaTurma(bd, turma) {
  const { rows } = await bd.query(`
    SELECT p.id, us.nome, coalesce(array_agg(d.sigla ORDER BY d.sigla) FILTER (WHERE d.id IS NOT NULL), '{}') AS disciplinas,
           p.id = $2 AS director_turma
    FROM professores p
    JOIN utilizadores us ON us.id = p.utilizador_id
    LEFT JOIN atribuicoes a ON a.professor_id = p.id AND a.turma_id = $1
    LEFT JOIN disciplinas d ON d.id = a.disciplina_id
    WHERE p.id = $2 OR a.turma_id = $1
    GROUP BY p.id, us.nome
    ORDER BY us.nome`, [turma.id, turma.director_turma_id]);
  return camel(rows);
}

const regraClasse = (turma) => ({
  notaMinimaAprovacao: turma.nota_minima_aprovacao, minimoNegativa: turma.minimo_negativa,
  maxNegativas: turma.max_negativas, classeDeExame: turma.classe_de_exame,
});

/**
 * Pauta geral com os votos: para cada aluno avaliado, a nota calculada, os votos e a nota final de cada
 * disciplina, e a situação com e sem os votos (para saber quem transitou por causa do conselho).
 */
async function pautaComVotos(bd, turma, disciplinas) {
  const { rows: alunos } = await bd.query(`
    SELECT m.id AS matricula, json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 AND m.estado = ANY($2::text[]) ORDER BY a.nome`, [turma.id, ESTADOS_AVALIADOS]);
  const { rows } = await bd.query(`
    SELECT matricula_id, disciplina_id, nota_calculada, votos, nota_final FROM v_resultados_disciplina WHERE turma_id = $1`, [turma.id]);
  const res = new Map(rows.map((r) => [`${r.matricula_id}|${r.disciplina_id}`, r]));
  const regras = regraClasse(turma);

  return alunos.map((a) => {
    const notas = {};
    const comVotos = [];
    const semVotos = [];
    for (const d of disciplinas) {
      const r = res.get(`${a.matricula}|${d.id}`);
      notas[d.sigla] = { calculada: r?.nota_calculada ?? null, votos: r?.votos ?? 0, final: r?.nota_final ?? null };
      comVotos.push({ notaFinal: notas[d.sigla].final, chave: d.chave });
      semVotos.push({ notaFinal: notas[d.sigla].calculada, chave: d.chave });
    }
    const decisao = decidirTransicao(regras, comVotos);
    return {
      matricula: a.matricula, aluno: a.aluno, notas,
      negativas: decisao.negativas, situacao: decisao.situacao, motivos: decisao.motivos,
      situacaoSemVotos: decidirTransicao(regras, semVotos).situacao,
    };
  });
}

async function listaVotos(bd, conselhoId) {
  if (!conselhoId) return [];
  const { rows } = await bd.query(`
    SELECT v.id, v.matricula_id AS matricula, a.nome AS aluno, v.disciplina_id AS disciplina, d.sigla, d.nome AS disciplina_nome,
           r.nota_calculada, v.valores, r.nota_final, v.justificacao, us.nome AS registado_por, v.actualizado_em
    FROM votos_conselho v
    JOIN matriculas m ON m.id = v.matricula_id
    JOIN alunos a ON a.id = m.aluno_id
    JOIN disciplinas d ON d.id = v.disciplina_id
    JOIN utilizadores us ON us.id = v.registado_por
    LEFT JOIN v_resultados_disciplina r ON r.matricula_id = v.matricula_id AND r.disciplina_id = v.disciplina_id
                                     AND r.turma_id = (SELECT turma_id FROM conselhos_notas WHERE id = $1)
    WHERE v.conselho_id = $1
    ORDER BY a.nome, d.sigla`, [conselhoId]);
  return camel(rows);
}

const formatarConselho = (cn) => (cn ? camel({
  id: cn.id, estado: cn.estado, data: cn.data, presentes: cn.presentes, observacoes: cn.observacoes,
  fechado_em: cn.fechado_em, actualizado_em: cn.actualizado_em,
}) : null);

// ----------------------------------------------------------------------
// Leitura
// ----------------------------------------------------------------------

/** Painel do conselho de notas de uma turma: estado, presenças, pauta geral com votos e lista de votos. */
export async function obter(bd, u, turmaId) {
  const turma = await turmaDoConselho(bd, u, turmaId);
  const disciplinas = await disciplinasDaTurma(bd, turma);
  const cn = await conselhoDaTurma(bd, turmaId);
  const [publicado, professores, linhas, votos] = await Promise.all([
    terceiroTrimestrePublicado(bd, turmaId), professoresDaTurma(bd, turma), pautaComVotos(bd, turma, disciplinas),
    listaVotos(bd, cn?.id),
  ]);
  return {
    turma: { id: turma.id, designacao: turma.designacao_curta, escalaMaxima: turma.escala_maxima,
             notaMinimaAprovacao: turma.nota_minima_aprovacao, classeDeExame: turma.classe_de_exame,
             directorTurma: turma.director_turma_nome },
    estado: cn?.estado ?? 'por_abrir',
    conselho: formatarConselho(cn),
    terceiroTrimestrePublicado: publicado,
    podeGerir: turma.podeGerir,
    podeReabrir: ehPedagogica(u),
    professores,
    disciplinas: disciplinas.map((d) => ({ id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave })),
    linhas,
    votos,
  };
}

/**
 * Mini-pauta anual de uma disciplina, para o conselho: MT dos 3 trimestres, MFD, exame e CF,
 * nota calculada, votos e nota final. Mesmas permissões que a grelha de notas.
 */
export async function miniPautaAnual(bd, u, turmaId, disciplinaId) {
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  exigirLeituraDisciplina(u, turma, disciplinaId);
  const disciplina = (await disciplinasDaTurma(bd, turma)).find((d) => d.id === disciplinaId);
  if (!disciplina) throw naoEncontrado('Disciplina da turma');
  // Resultados da turma calculados uma vez (ver RepositorioNotas.grelha)
  const { rows } = await bd.query(`
    WITH r AS MATERIALIZED (
      SELECT matricula_id, mfd, exame, cf, nota_calculada, votos, nota_final FROM v_resultados_disciplina
      WHERE turma_id = $1 AND disciplina_id = $2)
    SELECT m.id AS matricula, json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome, 'sexo', a.sexo) AS aluno,
           json_build_array(
             (SELECT mt FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 1),
             (SELECT mt FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 2),
             (SELECT mt FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 3)) AS mts,
           -- MAC, CPP (prova do professor, NPP; CP1 no técnico), CP2 (só no técnico, guardada em npt) e MT de cada trimestre
           json_build_array(
             (SELECT json_build_object('mac', mac, 'cpp', npp, 'cp2', npt, 'mt', mt) FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 1),
             (SELECT json_build_object('mac', mac, 'cpp', npp, 'cp2', npt, 'mt', mt) FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 2),
             (SELECT json_build_object('mac', mac, 'cpp', npp, 'cp2', npt, 'mt', mt) FROM notas n WHERE n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = 3)) AS trimestres,
           r.mfd, r.exame, r.cf, r.nota_calculada, coalesce(r.votos, 0) AS votos, r.nota_final
    FROM matriculas m
    JOIN alunos a ON a.id = m.aluno_id
    LEFT JOIN r ON r.matricula_id = m.id
    WHERE m.turma_id = $1 AND m.estado = ANY($3::text[])
    ORDER BY a.nome`, [turmaId, disciplinaId, ESTADOS_AVALIADOS]);
  return {
    disciplina: { id: disciplina.id, sigla: disciplina.sigla, nome: disciplina.nome, chave: disciplina.chave },
    classeDeExame: turma.classe_de_exame, notaMinimaAprovacao: turma.nota_minima_aprovacao,
    tecnico: ehTecnico(turma), nomeMedia: nomeMedia(turma),
    linhas: camel(rows),
  };
}

/**
 * Mini-pauta em PDF no modelo da escola (o mesmo para o trimestre e para o fim do ano): N.º, nome e sexo;
 * MAC, provas e MT de cada trimestre; MFD (CAP, PF e CF nas classes de exame); e o Perfil de Aproveitamento
 * de cada trimestre (matriculados, sem avaliação, anulações, transferidos, avaliados, positivas e negativas, por sexo).
 * `ate` = último trimestre preenchido (1 a 3); sem `ate`, é a mini-pauta final, com a classificação final.
 * Mesmas permissões que a grelha de notas.
 */
export async function miniPautaModeloPdf(bd, u, turmaId, disciplinaId, ate) {
  const anual = await miniPautaAnual(bd, u, turmaId, disciplinaId); // verifica o acesso
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  const final = !ate;
  const [ctx, prof, estados, cat] = await Promise.all([
    contexto(bd, u, turma),
    bd.query(`SELECT us.nome FROM atribuicoes a JOIN professores p ON p.id = a.professor_id
              JOIN utilizadores us ON us.id = p.utilizador_id WHERE a.turma_id = $1 AND a.disciplina_id = $2`, [turmaId, disciplinaId]),
    bd.query(`SELECT m.estado, a.sexo, count(*)::int AS n FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
              WHERE m.turma_id = $1 GROUP BY m.estado, a.sexo`, [turmaId]),
    bd.query('SELECT ciclo FROM classes_catalogo WHERE codigo = $1', [turma.classe_codigo]),
  ]);
  const tecnico = ehTecnico(turma);
  const exame = Boolean(turma.classe_de_exame);
  // As designações de sempre, no modelo da escola. Colunas de cada trimestre:
  //   mini-pauta do trimestre: MAC, NPP, NPT e MT (como em «Lançar notas»);
  //   mini-pauta final: MAC, CPP e MT (como no mapa geral);
  //   técnico: MAC, CP1, CP2 e MT; no 3.º trimestre das classes de exame do ensino geral só MAC e MT.
  const [p1, p2] = nomesProvas(turma);
  const colunasTrimestre = [1, 2, 3].map((k) => {
    if (soMac(turma, k)) return [['mac', 'MAC'], ['mt', 'MT']];
    if (final && !tecnico) return [['mac', 'MAC'], ['cpp', 'CPP'], ['mt', 'MT']];
    return [['mac', 'MAC'], ['cpp', p1], ['cp2', p2], ['mt', 'MT']];
  });
  const minimo = Number(anual.notaMinimaAprovacao);
  const linhas = anual.linhas.map((l) => ({
    nome: l.aluno.nome, sexo: l.aluno.sexo,
    trimestres: [0, 1, 2].map((k) => (k < (ate ?? 3) ? l.trimestres?.[k] ?? null : null)),
    media: final ? (exame ? l.mfd : l.notaFinal) : null,
    pf: final && exame ? l.exame : null,
    cf: final && exame ? l.notaFinal : null,
    votos: final && l.votos > 0,
  }));

  // Perfil de Aproveitamento: MF = todos (masculino e feminino), F = só o feminino
  const linhaPerfil = (rotulo, valor) => perfilLinha(rotulo, linhas, valor, minimo, estados.rows);
  // Na mini-pauta, a classificação das classes normais do ensino geral chama-se CF (como no mapa geral)
  const media = anual.nomeMedia === 'MFD' ? 'CF' : anual.nomeMedia;
  const perfil = [1, 2, 3].slice(0, ate ?? 3).map((k) => ({
    trimestre: k,
    linhas: [
      ...colunasTrimestre[k - 1].map(([campo, rotulo]) => linhaPerfil(rotulo, (l) => l.trimestres[k - 1]?.[campo] ?? null)),
      ...(final && k === 3 ? [linhaPerfil(media, (l) => l.media),
        ...(exame ? [linhaPerfil('PF', (l) => l.pf), linhaPerfil('CF', (l) => l.cf)] : [])] : []),
    ],
  }));

  return pdf.miniPautaModelo({
    ...ctx, final, ate: ate ?? 3, disciplina: anual.disciplina, professor: prof.rows[0]?.nome ?? '',
    classe: turma.classe_codigo, turmaNome: turma.nome + (turma.curso_sigla ? ` – ${turma.curso_sigla}` : ''),
    ciclo: cat.rows[0]?.ciclo, tecnico, exame, escala: turma.escala_maxima, notaMinima: minimo, nomeMedia: media,
    provas: [p1, p2], colunasTrimestre: colunasTrimestre.map((g) => g.map(([campo, titulo]) => ({ campo, titulo }))),
    linhas, perfil,
  });
}

/**
 * Visão única do mapa geral: todas as disciplinas da turma (o professor, só as que lecciona) numa tabela,
 * com as MT dos três trimestres e a nota final de cada aluno (CF nas classes de exame; MFD ou MF nas outras),
 * arredondada e com os votos do conselho.
 */
export async function visaoUnica(bd, u, turmaId) {
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  if (turma.avaliacao_qualitativa || turma.apenas_estagio) throw regra('Esta turma não tem notas numéricas por trimestre.');
  const todas = await disciplinasDaTurma(bd, turma);
  // O professor vê as disciplinas que lecciona (um director de turma sem aulas na turma vê todas)
  const disciplinas = u.perfil === 'professor' && !turma.ehDirectorTurma && turma.disciplinasDoProfessor.length
    ? todas.filter((d) => turma.disciplinasDoProfessor.includes(d.id))
    : todas;
  const ids = disciplinas.map((d) => d.id);
  const { rows: alunos } = await bd.query(`
    SELECT m.id AS matricula, json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 AND m.estado = ANY($2::text[]) ORDER BY a.nome`, [turmaId, ESTADOS_AVALIADOS]);
  const { rows: notas } = await bd.query(`
    SELECT n.matricula_id, n.disciplina_id, n.trimestre, n.mt FROM notas n JOIN matriculas m ON m.id = n.matricula_id
    WHERE m.turma_id = $1 AND n.disciplina_id = ANY($2::uuid[])`, [turmaId, ids]);
  const { rows: finais } = await bd.query(`
    SELECT r.matricula_id, r.disciplina_id, r.nota_final, coalesce(r.votos, 0) AS votos
    FROM v_resultados_disciplina r JOIN matriculas m ON m.id = r.matricula_id
    WHERE m.turma_id = $1 AND r.turma_id = $1 AND r.disciplina_id = ANY($2::uuid[])`, [turmaId, ids]);
  const chave = (mat, d) => `${mat}|${d}`;
  const mts = new Map();
  for (const n of notas) {
    const k = chave(n.matricula_id, n.disciplina_id);
    if (!mts.has(k)) mts.set(k, [null, null, null]);
    mts.get(k)[n.trimestre - 1] = n.mt === null ? null : Number(n.mt);
  }
  const fim = new Map(finais.map((f) => [chave(f.matricula_id, f.disciplina_id), f]));
  const linhas = alunos.map((a) => ({
    matricula: a.matricula, aluno: a.aluno,
    notas: Object.fromEntries(ids.map((d) => {
      const f = fim.get(chave(a.matricula, d));
      return [d, { mts: mts.get(chave(a.matricula, d)) ?? [null, null, null], final: f?.nota_final ?? null, votos: f?.votos ?? 0 }];
    })),
  }));
  // Média da turma em cada coluna (as notas que faltam não entram)
  const media = (vs) => {
    const v = vs.filter((x) => x !== null && x !== undefined);
    return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
  };
  const medias = Object.fromEntries(ids.map((d) => [d, {
    mts: [0, 1, 2].map((k) => media(linhas.map((l) => l.notas[d].mts[k]))),
    final: media(linhas.map((l) => l.notas[d].final)),
  }]));
  return {
    turma: { id: turma.id, designacao: turma.designacao_curta + (turma.curso_sigla ? ` – ${turma.curso_sigla}` : '') },
    classeDeExame: turma.classe_de_exame, tecnico: ehTecnico(turma), notaMinimaAprovacao: Number(turma.nota_minima_aprovacao),
    escalaMaxima: turma.escala_maxima, nomeFinal: turma.classe_de_exame ? 'CF' : nomeMedia(turma),
    disciplinas: disciplinas.map((d) => ({ id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave })),
    linhas, medias,
  };
}

export async function visaoUnicaPdf(bd, u, turmaId) {
  const v = await visaoUnica(bd, u, turmaId); // verifica o acesso
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  await registar(bd, u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_mapa_geral' });
  // O contexto vem depois: a turma do PDF é a designação, não o objecto da visão única
  return pdf.mapaGeralUnico({ ...v, ...(await contexto(bd, u, turma)), escala: turma.escala_maxima,
    professor: u.perfil === 'professor' ? u.nome : null });
}

// ----------------------------------------------------------------------
// Acta: abrir, actualizar, fechar e reabrir
// ----------------------------------------------------------------------

async function validarPresentes(bd, turma, presentes) {
  if (!presentes?.length) return;
  const validos = new Set((await professoresDaTurma(bd, turma)).map((p) => p.id));
  if (presentes.some((p) => !validos.has(p))) throw regra('Só os professores da turma podem constar como presentes.');
}

export async function abrir(bd, u, turmaId, { data, presentes = [] }) {
  const turma = await turmaDoConselho(bd, u, turmaId);
  exigirGestao(turma);
  if (!(await terceiroTrimestrePublicado(bd, turmaId))) {
    throw regra('O conselho de notas só se realiza depois de publicadas as notas do 3.º trimestre.');
  }
  await validarPresentes(bd, turma, presentes);
  await bd.transaccao(async (c) => {
    if (await conselhoDaTurma(c, turmaId, { bloquear: true })) throw conflito('O conselho de notas desta turma já foi aberto.');
    const { rows } = await c.query(`
      INSERT INTO conselhos_notas (escola_id, turma_id, data, presentes, aberto_por) VALUES ($1, $2, $3, $4::uuid[], $5)
      RETURNING *`, [u.escolaId, turmaId, data, presentes, u.id]);
    await registar(c, u, { entidade: 'conselho_notas', entidadeId: rows[0].id, accao: 'abrir', depois: { turma: turmaId, data, presentes } });
  });
  return obter(bd, u, turmaId);
}

export async function actualizar(bd, u, turmaId, dados) {
  const turma = await turmaDoConselho(bd, u, turmaId);
  exigirGestao(turma);
  await validarPresentes(bd, turma, dados.presentes);
  await bd.transaccao(async (c) => {
    const cn = await exigirAberto(c, turmaId);
    await c.query(`
      UPDATE conselhos_notas SET data = coalesce($2, data), presentes = coalesce($3::uuid[], presentes),
             observacoes = CASE WHEN $4::boolean THEN $5 ELSE observacoes END, actualizado_em = now()
      WHERE id = $1`, [cn.id, dados.data ?? null, dados.presentes ?? null, dados.observacoes !== undefined, dados.observacoes ?? null]);
    await registar(c, u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'actualizar',
                           antes: { data: cn.data, presentes: cn.presentes, observacoes: cn.observacoes }, depois: dados });
  });
  return obter(bd, u, turmaId);
}

export async function fechar(bd, u, turmaId) {
  const turma = await turmaDoConselho(bd, u, turmaId);
  exigirGestao(turma);
  await bd.transaccao(async (c) => {
    const cn = await exigirAberto(c, turmaId);
    const { rows } = await c.query('SELECT count(*)::int AS n, coalesce(sum(valores), 0)::int AS valores FROM votos_conselho WHERE conselho_id = $1', [cn.id]);
    await c.query(`UPDATE conselhos_notas SET estado = 'fechado', fechado_por = $2, fechado_em = now(), actualizado_em = now()
                   WHERE id = $1`, [cn.id, u.id]);
    await registar(c, u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'fechar', depois: { votos: rows[0].n, valores: rows[0].valores } });
  });
  return obter(bd, u, turmaId);
}

export async function reabrir(bd, u, turmaId, { motivo }) {
  if (!ehPedagogica(u)) throw proibido('Só a direcção pedagógica reabre a acta do conselho de notas.');
  await turmaDoConselho(bd, u, turmaId);
  await bd.transaccao(async (c) => {
    const cn = await conselhoDaTurma(c, turmaId, { bloquear: true });
    if (!cn) throw naoEncontrado('Conselho de notas');
    if (cn.estado !== 'fechado') throw regra('A acta do conselho de notas já está aberta.');
    await c.query(`UPDATE conselhos_notas SET estado = 'aberto', fechado_por = NULL, fechado_em = NULL, actualizado_em = now()
                   WHERE id = $1`, [cn.id]);
    await registar(c, u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'reabrir',
                           antes: { fechadoEm: cn.fechado_em }, justificacao: motivo });
  });
  return obter(bd, u, turmaId);
}

// ----------------------------------------------------------------------
// Votos
// ----------------------------------------------------------------------

/**
 * Regista os votos em lote. valores = 0 retira o voto. Um voto soma-se à nota final calculada,
 * que tem de existir (as 3 MT e, nas classes de exame, o exame); a nota votada não passa a escala.
 */
export async function votar(bd, u, turmaId, itens) {
  const turma = await turmaDoConselho(bd, u, turmaId);
  exigirGestao(turma);
  const disciplinas = new Map((await disciplinasDaTurma(bd, turma)).map((d) => [d.id, d]));

  await bd.transaccao(async (c) => {
    const cn = await exigirAberto(c, turmaId);
    const alteracoes = [];
    for (const [i, it] of itens.entries()) {
      const d = disciplinas.get(it.disciplina);
      if (!d) throw regra(`Voto ${i + 1}: a disciplina não pertence ao plano da turma.`);
      const m = (await c.query(`SELECT 1 FROM matriculas WHERE id = $1 AND turma_id = $2 AND estado = ANY($3::text[])`,
        [it.matricula, turmaId, ESTADOS_AVALIADOS])).rows[0];
      if (!m) throw regra(`Voto ${i + 1}: a matrícula não é de um aluno avaliado nesta turma.`);
      const r = (await c.query(`SELECT nota_calculada FROM v_resultados_disciplina WHERE matricula_id = $1 AND disciplina_id = $2`,
        [it.matricula, it.disciplina])).rows[0];
      const antes = (await c.query('SELECT valores, justificacao FROM votos_conselho WHERE matricula_id = $1 AND disciplina_id = $2',
        [it.matricula, it.disciplina])).rows[0];

      if (it.valores === 0) {
        if (!antes) continue;
        await c.query('DELETE FROM votos_conselho WHERE matricula_id = $1 AND disciplina_id = $2', [it.matricula, it.disciplina]);
      } else {
        if (r?.nota_calculada === null || r?.nota_calculada === undefined) {
          throw regra(`Voto ${i + 1}: o aluno ainda não tem nota final em ${d.sigla}.`);
        }
        if (r.nota_calculada + it.valores > turma.escala_maxima) {
          throw regra(`Voto ${i + 1}: a nota de ${d.sigla} passaria de ${turma.escala_maxima} (nota ${r.nota_calculada} + ${it.valores}).`);
        }
        await c.query(`
          INSERT INTO votos_conselho (escola_id, conselho_id, matricula_id, disciplina_id, valores, justificacao, registado_por)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (matricula_id, disciplina_id)
          DO UPDATE SET valores = EXCLUDED.valores, justificacao = EXCLUDED.justificacao, registado_por = EXCLUDED.registado_por,
                        actualizado_em = now()`,
          [u.escolaId, cn.id, it.matricula, it.disciplina, it.valores, it.justificacao ?? null, u.id]);
      }
      alteracoes.push({ matricula: it.matricula, disciplina: d.sigla, notaCalculada: r?.nota_calculada ?? null,
                        antes: antes?.valores ?? 0, depois: it.valores });
    }
    if (alteracoes.length) {
      await registar(c, u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'votar', depois: { votos: alteracoes } });
    }
  });
  return obter(bd, u, turmaId);
}

// ----------------------------------------------------------------------
// Relatório
// ----------------------------------------------------------------------

const percentagem = (parte, todo) => (todo ? Math.round((parte / todo) * 1000) / 10 : null);

/** Contagens por sexo: { total, M, F } */
function porSexo(lista) {
  return { total: lista.length, M: lista.filter((x) => x.sexo === 'M').length, F: lista.filter((x) => x.sexo === 'F').length };
}

/**
 * Relatório do conselho de notas: movimento de alunos (matriculados, desistentes, transferidos, avaliados),
 * aproveitamento (aprovados, reprovados, pendentes) por sexo, votos (alunos votados, valores votados,
 * aprovados graças aos votos), resultados por disciplina e lista de votos.
 */
export async function relatorio(bd, u, turmaId) {
  const turma = await turmaDoConselho(bd, u, turmaId);
  const painel = await obter(bd, u, turmaId);
  const { rows: matriculas } = await bd.query(`
    SELECT m.id, m.estado, a.nome, a.sexo,
           (SELECT h.motivo FROM matricula_historico h WHERE h.matricula_id = m.id AND h.accao = 'desistir'
            ORDER BY h.criado_em DESC LIMIT 1) AS motivo_desistencia
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 ORDER BY a.nome`, [turmaId]);

  const { linhas, disciplinas, votos } = painel;
  const sexoDe = new Map(matriculas.map((m) => [m.id, m.sexo]));
  const comSexo = (ls) => ls.map((l) => ({ ...l, sexo: sexoDe.get(l.matricula) }));
  const com = (situacoes) => comSexo(linhas.filter((l) => situacoes.includes(l.situacao)));
  const aprovados = com(['transita']);
  const reprovados = com(['nao_transita']);
  const pendentes = com(['pendente']);
  const desistentes = matriculas.filter((m) => m.estado === 'desistente');
  const transferidos = matriculas.filter((m) => m.estado === 'transferida');
  const anuladas = matriculas.filter((m) => m.estado === 'anulada');
  const matriculados = matriculas.filter((m) => m.estado !== 'anulada');

  const alunosVotados = new Set(votos.map((v) => v.matricula));
  const aprovadosPorVoto = aprovados.filter((l) => l.situacaoSemVotos !== 'transita');

  const porDisciplina = disciplinas.map((d) => {
    const finais = linhas.map((l) => l.notas[d.sigla].final).filter((v) => v !== null);
    const positivas = finais.filter((v) => v >= turma.nota_minima_aprovacao).length;
    const votosD = votos.filter((v) => v.disciplina === d.id);
    return {
      sigla: d.sigla, nome: d.nome, chave: d.chave, avaliados: finais.length, positivas, negativas: finais.length - positivas,
      percentagemPositivas: percentagem(positivas, finais.length),
      alunosVotados: votosD.length, valoresVotados: votosD.reduce((s, v) => s + v.valores, 0),
    };
  });

  return {
    turma: painel.turma,
    conselho: painel.conselho,
    estado: painel.estado,
    presentes: painel.professores.filter((p) => painel.conselho?.presentes.includes(p.id)).map((p) => p.nome),
    movimento: {
      matriculados: porSexo(matriculados),
      desistentes: porSexo(desistentes),
      transferidos: porSexo(transferidos),
      avaliados: porSexo(comSexo(linhas)),
      anuladas: anuladas.length,
    },
    aproveitamento: {
      aprovados: porSexo(aprovados),
      reprovados: porSexo(reprovados),
      pendentes: porSexo(pendentes),
      percentagemAprovados: percentagem(aprovados.length, linhas.length),
    },
    votos: {
      alunosVotados: alunosVotados.size,
      alunosVotadosPorSexo: porSexo([...alunosVotados].map((m) => ({ sexo: sexoDe.get(m) }))),
      disciplinasVotadas: votos.length,
      valoresVotados: votos.reduce((s, v) => s + v.valores, 0),
      aprovadosPorVoto: aprovadosPorVoto.map((l) => l.aluno.nome),
      lista: votos.map((v) => ({ aluno: v.aluno, sigla: v.sigla, notaCalculada: v.notaCalculada, valores: v.valores,
                                 notaFinal: v.notaFinal, justificacao: v.justificacao })),
    },
    porDisciplina,
    reprovados: reprovados.map((l) => ({ aluno: l.aluno.nome, motivos: l.motivos })),
    pendentes: pendentes.map((l) => l.aluno.nome),
    desistentes: desistentes.map((m) => ({ aluno: m.nome, motivo: m.motivo_desistencia })),
    transferidos: transferidos.map((m) => m.nome),
  };
}

export async function relatorioPdf(bd, u, turmaId) {
  const r = await relatorio(bd, u, turmaId);
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  await registar(bd, u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_relatorio_conselho' });
  // O contexto (cabeçalho) vem depois: a turma do PDF é a designação, não o objecto do relatório
  return pdf.relatorioConselho({ ...r, ...(await contexto(bd, u, turma)) });
}
