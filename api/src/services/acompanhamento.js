// Acompanhamento pedagógico da escola (director e subdirector pedagógico): num trimestre, o lançamento de notas
// de cada turma e disciplina (com o professor e o prazo), o aproveitamento por classe e disciplina e os alunos
// em risco de todas as turmas — as mesmas regras do painel do director de turma, juntas para a escola toda.
import { camel } from '../util/sql.js';
import { normalizarTelefone } from '../util/telefone.js';
import { motivosDeRisco } from './direccaoTurma.js';
import { dadosEscola } from './cabecalhoDocumentos.js';
import { registar } from './auditoria.js';
import * as pdf from '../pdf/gerador.js';

const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
const hoje = () => new Date().toISOString().slice(0, 10);
const umaCasa = (x) => Math.round(x * 10) / 10;
const pct = (parte, total) => (total ? Math.round((100 * parte) / total) : null);

/** Datas do pg (Date à meia-noite local ou texto) em AAAA-MM-DD. */
function data(v) {
  if (!v || typeof v === 'string') return v ? v.slice(0, 10) : null;
  return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** O trimestre em curso pela data; fora das datas, o último aberto; senão, o último que já começou; senão o 1.º. */
export function trimestreCorrente(trimestres, dia = hoje()) {
  return (trimestres.find((t) => t.inicio <= dia && dia <= t.fim)
    ?? trimestres.filter((t) => t.aberto).at(-1)
    ?? trimestres.filter((t) => t.inicio <= dia).at(-1)
    ?? trimestres[0])?.numero ?? 1;
}

/** Dias inteiros de hoje até ao fim do trimestre (negativo depois do fim). */
const diasAte = (fim, dia = hoje()) => Math.round((Date.parse(fim) - Date.parse(dia)) / 86400000);

/** Agregados de uma lista de MT: avaliados, positivas, % de positivas e média. */
function agregado(mts, minima) {
  const positivas = mts.filter((v) => v >= minima).length;
  return {
    avaliados: mts.length, positivas, percentagem: pct(positivas, mts.length),
    media: mts.length ? umaCasa(mts.reduce((s, v) => s + v, 0) / mts.length) : null,
  };
}

export async function obter(bd, u, { trimestre: pedido } = {}) {
  const ano = (await bd.query('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [u.escolaId])).rows[0];
  if (!ano) return { anoLectivo: null, trimestres: [], trimestre: null, lancamento: null, aproveitamento: null, emRisco: [] };

  const trimestres = (await bd.query('SELECT numero, inicio, fim, trimestre_aberto(ano_lectivo_id, numero) AS aberto FROM trimestres WHERE ano_lectivo_id = $1 ORDER BY numero', [ano.id]))
    .rows.map((t) => ({ numero: t.numero, inicio: data(t.inicio), fim: data(t.fim), aberto: t.aberto }));
  const n = pedido ?? trimestreCorrente(trimestres);
  const tr = trimestres.find((t) => t.numero === n) ?? null;

  const turmas = camel((await bd.query(`
    SELECT t.id, t.nome, t.turno, t.classe_id, t.curso_id, cu.sigla AS curso_sigla, cc.codigo AS classe_codigo,
           cc.designacao AS classe, cc.ordem, c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas, c.classe_de_exame,
           (c.avaliacao_qualitativa OR c.apenas_estagio) AS sem_notas,
           EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = t.id AND p.trimestre = $3) AS publicado,
           (SELECT count(*)::int FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'activa') AS alunos
    FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    LEFT JOIN cursos cu ON cu.id = t.curso_id
    WHERE t.escola_id = $1 AND t.ano_lectivo_id = $2 AND t.estado = 'activo'
    ORDER BY cc.ordem, t.nome, t.turno`, [u.escolaId, ano.id, n])).rows);
  for (const t of turmas) {
    t.designacao = [`${t.classeCodigo === 'INI' ? 'Iniciação' : `${t.classeCodigo}.ª`} ${t.nome}`, t.cursoSigla, TURNOS[t.turno]]
      .filter(Boolean).join(' – ');
    t.regras = {
      notaMinimaAprovacao: Number(t.notaMinimaAprovacao), minimoNegativa: Number(t.minimoNegativa),
      maxNegativas: t.maxNegativas, classeDeExame: t.classeDeExame,
    };
  }
  const porId = new Map(turmas.map((t) => [t.id, t]));
  const numericas = turmas.filter((t) => !t.semNotas);
  const idsNum = numericas.map((t) => t.id);

  // ---- Lançamento: cada disciplina do plano de cada turma, com o professor e quantos alunos já têm MT
  const celulas = camel((await bd.query(`
    SELECT t.id AS turma_id, d.id, d.sigla, d.nome, pd.chave,
           us.id AS professor_utilizador, us.nome AS professor, us.telefone AS professor_telefone,
           (SELECT count(*)::int FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
            WHERE m.turma_id = t.id AND nt.disciplina_id = d.id AND nt.trimestre = $2 AND nt.mt IS NOT NULL) AS com_media
    FROM turmas t
    JOIN planos_curriculares pc ON pc.classe_id = t.classe_id AND pc.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = pc.id JOIN disciplinas d ON d.id = pd.disciplina_id
    LEFT JOIN atribuicoes at ON at.turma_id = t.id AND at.disciplina_id = d.id
    LEFT JOIN professores p ON p.id = at.professor_id LEFT JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE t.id = ANY($1::uuid[])
    ORDER BY d.nome`, [idsNum, n])).rows);
  const linhasLancamento = [];
  for (const t of numericas) {
    for (const c of celulas.filter((x) => x.turmaId === t.id)) {
      linhasLancamento.push({
        turma: { id: t.id, designacao: t.designacao }, classe: t.classeCodigo,
        disciplina: { id: c.id, sigla: c.sigla, nome: c.nome },
        professor: c.professor
          ? { utilizador: c.professorUtilizador, nome: c.professor, telefone: c.professorTelefone, telefoneNormalizado: c.professorTelefone ? normalizarTelefone(c.professorTelefone) : null }
          : null,
        alunos: t.alunos, comMedia: Math.min(c.comMedia, t.alunos), emFalta: Math.max(0, t.alunos - c.comMedia), publicado: t.publicado,
      });
    }
  }
  const totalAlunosDisc = linhasLancamento.reduce((s, l) => s + l.alunos, 0);
  const totalComMedia = linhasLancamento.reduce((s, l) => s + l.comMedia, 0);
  const lancamento = {
    prazo: tr?.fim ?? null, aberto: tr?.aberto ?? false, diasParaFechar: tr ? diasAte(tr.fim) : null,
    percentagem: pct(totalComMedia, totalAlunosDisc), emFalta: totalAlunosDisc - totalComMedia,
    disciplinasEmAtraso: linhasLancamento.filter((l) => l.emFalta > 0 && !l.publicado).length,
    turmasPublicadas: numericas.filter((t) => t.publicado).length, turmas: numericas.length,
    linhas: linhasLancamento,
  };

  // ---- MT do trimestre (aproveitamento e risco)
  const mts = camel((await bd.query(`
    SELECT nt.matricula_id, m.turma_id, nt.disciplina_id, d.sigla, d.nome, nt.mt
    FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
    JOIN disciplinas d ON d.id = nt.disciplina_id
    WHERE m.turma_id = ANY($1::uuid[]) AND nt.trimestre = $2 AND nt.mt IS NOT NULL`, [idsNum, n])).rows)
    .map((r) => ({ ...r, mt: Number(r.mt) }));

  // Aproveitamento por classe e, dentro de cada classe, por disciplina
  const classes = [];
  for (const t of numericas) {
    let k = classes.find((x) => x.codigo === t.classeCodigo);
    if (!k) {
      k = { codigo: t.classeCodigo, designacao: t.classe, minima: t.regras.notaMinimaAprovacao, turmas: [], disciplinas: new Map() };
      classes.push(k);
    }
    k.turmas.push(t.id);
  }
  const aproveitamento = classes.map((k) => {
    const daClasse = mts.filter((r) => k.turmas.includes(r.turmaId));
    const disciplinas = new Map();
    for (const r of daClasse) {
      if (!disciplinas.has(r.disciplinaId)) disciplinas.set(r.disciplinaId, { id: r.disciplinaId, sigla: r.sigla, nome: r.nome, mts: [] });
      disciplinas.get(r.disciplinaId).mts.push(r.mt);
    }
    return {
      codigo: k.codigo, designacao: k.designacao, notaMinimaAprovacao: k.minima, turmas: k.turmas.length,
      ...agregado(daClasse.map((r) => r.mt), k.minima),
      disciplinas: [...disciplinas.values()].map(({ mts: v, ...d }) => ({ ...d, ...agregado(v, k.minima) }))
        .sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt')),
    };
  });
  // As disciplinas com menos positivas (só com alunos avaliados), para a reunião pedagógica
  const maisFracas = aproveitamento
    .flatMap((k) => k.disciplinas.map((d) => ({ classe: k.designacao, ...d })))
    .filter((d) => d.avaliados > 0 && d.percentagem < 100)
    .sort((a, b) => a.percentagem - b.percentagem || (a.media ?? 0) - (b.media ?? 0))
    .slice(0, 5);
  const todas = mts.map((r) => ({ v: r.mt, minima: porId.get(r.turmaId).regras.notaMinimaAprovacao }));
  const positivasEscola = todas.filter((x) => x.v >= x.minima).length;

  // ---- Alunos em risco: as regras do director de turma (RN13–RN17) às MT do trimestre, e as faltas
  const limiteFaltas = (await bd.query('SELECT limite_aviso_faltas FROM escolas WHERE id = $1', [u.escolaId])).rows[0].limite_aviso_faltas;
  const ids = turmas.map((t) => t.id);
  const alunos = camel((await bd.query(`
    SELECT m.id AS matricula, m.turma_id, a.id, a.nome, a.numero_processo
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = ANY($1::uuid[]) AND m.estado = 'activa' ORDER BY a.nome`, [ids])).rows);
  const chaves = new Set((await bd.query(`
    SELECT t.id || ':' || pd.disciplina_id AS k FROM turmas t
    JOIN planos_curriculares pc ON pc.classe_id = t.classe_id AND pc.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = pc.id WHERE t.id = ANY($1::uuid[]) AND pd.chave`, [idsNum])).rows.map((r) => r.k));
  const faltas = camel((await bd.query(`
    SELECT f.matricula_id AS matricula, d.sigla,
           count(*) FILTER (WHERE f.estado = 'injustificada' AND f.tipo <> 'disciplinar')::int AS injustificadas,
           count(*) FILTER (WHERE f.tipo = 'disciplinar')::int AS disciplinares
    FROM faltas f JOIN matriculas m ON m.id = f.matricula_id AND m.estado = 'activa' JOIN disciplinas d ON d.id = f.disciplina_id
    WHERE m.turma_id = ANY($1::uuid[]) AND f.trimestre = $2 AND f.estado <> 'anulada'
    GROUP BY f.matricula_id, d.sigla ORDER BY d.sigla`, [ids, n])).rows);
  const mtsPorMatricula = new Map();
  for (const r of mts) {
    if (!mtsPorMatricula.has(r.matriculaId)) mtsPorMatricula.set(r.matriculaId, []);
    mtsPorMatricula.get(r.matriculaId).push({ sigla: r.sigla, chave: chaves.has(`${r.turmaId}:${r.disciplinaId}`), mt: r.mt });
  }
  const faltasPorMatricula = new Map();
  for (const f of faltas) {
    if (!faltasPorMatricula.has(f.matricula)) faltasPorMatricula.set(f.matricula, []);
    faltasPorMatricula.get(f.matricula).push(f);
  }
  const emRisco = alunos.map((a) => {
    const t = porId.get(a.turmaId);
    const motivos = motivosDeRisco(t.regras, mtsPorMatricula.get(a.matricula) ?? [], faltasPorMatricula.get(a.matricula) ?? [], limiteFaltas);
    return { aluno: { id: a.id, nome: a.nome, numeroProcesso: a.numeroProcesso }, turma: { id: t.id, designacao: t.designacao }, classe: t.classeCodigo, ordem: t.ordem, motivos };
  }).filter((r) => r.motivos.length)
    .sort((a, b) => a.ordem - b.ordem || a.turma.designacao.localeCompare(b.turma.designacao, 'pt') || a.aluno.nome.localeCompare(b.aluno.nome, 'pt'))
    .map(({ ordem, ...r }) => r);

  return {
    anoLectivo: ano, trimestres, trimestre: n,
    lancamento,
    aproveitamento: {
      escola: { avaliados: todas.length, positivas: positivasEscola, percentagem: pct(positivasEscola, todas.length) },
      classes: aproveitamento, maisFracas,
    },
    emRisco,
  };
}

/** Relatório de aproveitamento da escola num trimestre, para a reunião pedagógica (PDF). */
export async function aproveitamentoPdf(bd, u, { trimestre } = {}) {
  const a = await obter(bd, u, { trimestre });
  await registar(bd, u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'exportar_aproveitamento' });
  return pdf.aproveitamentoEscola({
    escola: await dadosEscola(bd, u.escolaId), hoje: hoje(), anoLectivo: a.anoLectivo?.designacao, trimestre: a.trimestre,
    aproveitamento: a.aproveitamento, emRisco: a.emRisco.length, lancamento: a.lancamento,
  });
}
