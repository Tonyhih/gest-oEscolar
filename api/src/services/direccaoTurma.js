// Painel do director de turma: num só pedido, o estado do trimestre (quem falta lançar), as faltas por
// justificar, os alunos em risco e o aproveitamento por disciplina. Também os contactos dos encarregados
// da turma e a lista para a reunião de pais (PDF).
import { naoEncontrado, proibido } from '../middleware/erros.js';
import { camel } from '../util/sql.js';
import { nota as fNota } from '../util/extenso.js';
import { ehPedagogica } from '../middleware/autorizacao.js';
import { obterTurmaAcessivel } from '../aplicacao/turmas/acessoTurma.js';
import { SQL_ESTADO_ACESSO } from '../repositorios/sqlPartilhado.js';
import { contexto } from './cabecalhoDocumentos.js';
import { registar } from './auditoria.js';
import * as pdf from '../pdf/gerador.js';

const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
const designacao = (t) => [t.designacao_curta, t.curso_sigla, TURNOS[t.turno]].filter(Boolean).join(' – ');
const tipoAvaliacao = (t) => (t.apenas_estagio ? 'estagio' : t.avaliacao_qualitativa ? 'descritiva' : 'numerica');

/** O painel é do director de turma; a direcção pedagógica também o pode abrir. */
async function turmaDirigida(bd, u, turmaId) {
  const t = await obterTurmaAcessivel(bd, u, turmaId);
  if (u.perfil === 'professor' && !t.ehDirectorTurma) throw proibido('Só o director de turma vê o painel desta turma.');
  return t;
}

/** Os contactos são do director de turma, da secretaria e da direcção. */
async function turmaDosContactos(bd, u, turmaId) {
  const t = await obterTurmaAcessivel(bd, u, turmaId);
  if (u.perfil === 'professor' && !t.ehDirectorTurma) throw proibido('Só o director de turma vê os contactos dos encarregados.');
  return t;
}

/** Trimestre em foco: o pedido; senão o primeiro por publicar; senão o 3.º. */
function trimestreEmFoco(trimestres, pedido) {
  if (pedido) return pedido;
  return trimestres.find((t) => t.estado !== 'publicado')?.numero ?? 3;
}

/**
 * Motivos de risco de um aluno no trimestre, com as mesmas regras da transição (RN13–RN17),
 * aplicadas às MT do trimestre: é um alerta, não uma decisão.
 */
export function motivosDeRisco(classe, mts, faltas, limiteFaltas) {
  const motivos = [];
  const negativas = mts.filter((m) => m.mt !== null && m.mt < classe.notaMinimaAprovacao);
  const lista = (xs) => xs.map((x) => x.sigla).join(', ');
  if (classe.classeDeExame) {
    if (negativas.length) {
      motivos.push(`${negativas.length === 1 ? '1 negativa' : `${negativas.length} negativas`} (${lista(negativas)}) numa classe de exame`);
    }
  } else {
    if (negativas.length > classe.maxNegativas) motivos.push(`${negativas.length} negativas (${lista(negativas)})`);
    const baixas = negativas.filter((m) => m.mt <= classe.minimoNegativa);
    if (baixas.length) motivos.push(`Nota igual ou abaixo de ${fNota(classe.minimoNegativa)} (${baixas.map((m) => `${m.sigla} ${fNota(m.mt)}`).join(', ')})`);
    const chave = negativas.filter((m) => m.chave);
    if (chave.length) motivos.push(`Negativa em disciplina-chave (${lista(chave)})`);
  }
  for (const f of faltas.filter((x) => x.injustificadas >= limiteFaltas)) {
    motivos.push(`${f.injustificadas} faltas injustificadas a ${f.sigla}`);
  }
  const vermelhas = faltas.reduce((s, x) => s + x.disciplinares, 0);
  if (vermelhas) motivos.push(vermelhas === 1 ? '1 falta vermelha' : `${vermelhas} faltas vermelhas`);
  return motivos;
}

export async function painel(bd, u, turmaId, { trimestre: pedido } = {}) {
  const t = await turmaDirigida(bd, u, turmaId);
  const avaliacao = tipoAvaliacao(t);
  const classe = {
    notaMinimaAprovacao: Number(t.nota_minima_aprovacao), minimoNegativa: Number(t.minimo_negativa),
    maxNegativas: t.max_negativas, classeDeExame: t.classe_de_exame,
  };

  const trimestres = (await bd.query(`
    SELECT tr.numero, tr.inicio, tr.fim, trimestre_aberto(tr.ano_lectivo_id, tr.numero, $2::uuid) AS aberto,
           EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = $2 AND p.trimestre = tr.numero) AS publicado
    FROM trimestres tr WHERE tr.ano_lectivo_id = $1 ORDER BY tr.numero`, [t.ano_lectivo_id, t.id])).rows
    .map((r) => ({ numero: r.numero, inicio: r.inicio, fim: r.fim, estado: r.publicado ? 'publicado' : r.aberto ? 'aberto' : 'fechado' }));
  const n = trimestreEmFoco(trimestres, pedido);
  const estado = trimestres.find((x) => x.numero === n)?.estado ?? 'fechado';

  const alunos = camel((await bd.query(`
    SELECT m.id AS matricula, a.id, a.nome, a.numero_processo FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [t.id])).rows);

  // Disciplinas do plano, com o professor e quantos alunos já têm MT no trimestre
  const disciplinas = avaliacao === 'numerica' ? camel((await bd.query(`
    SELECT d.id, d.sigla, d.nome, pd.chave,
           (SELECT us.nome FROM atribuicoes at JOIN professores p ON p.id = at.professor_id
            JOIN utilizadores us ON us.id = p.utilizador_id
            WHERE at.turma_id = $1 AND at.disciplina_id = d.id LIMIT 1) AS professor,
           (SELECT count(*)::int FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
            WHERE m.turma_id = $1 AND nt.disciplina_id = d.id AND nt.trimestre = $4 AND nt.mt IS NOT NULL) AS com_media
    FROM planos_curriculares pc JOIN plano_disciplinas pd ON pd.plano_id = pc.id JOIN disciplinas d ON d.id = pd.disciplina_id
    WHERE pc.classe_id = $2 AND pc.curso_id IS NOT DISTINCT FROM $3 ORDER BY d.nome`,
  [t.id, t.classe_id, t.curso_id, n])).rows) : [];

  let lancamento = null;
  if (avaliacao === 'numerica') {
    const emFalta = disciplinas.reduce((s, d) => s + (alunos.length - d.comMedia), 0);
    lancamento = {
      alunos: alunos.length, emFalta,
      disciplinas: disciplinas.map(({ chave, ...d }) => ({ ...d, chave, alunos: alunos.length, emFalta: alunos.length - d.comMedia })),
    };
  } else if (avaliacao === 'descritiva') {
    const feitas = (await bd.query(`
      SELECT count(*)::int AS n FROM avaliacoes_descritivas d JOIN matriculas m ON m.id = d.matricula_id AND m.estado = 'activa'
      WHERE m.turma_id = $1 AND d.trimestre = $2`, [t.id, n])).rows[0].n;
    lancamento = { alunos: alunos.length, emFalta: alunos.length - feitas, disciplinas: [] };
  }
  if (lancamento) {
    lancamento.podePublicar = estado !== 'publicado' && alunos.length > 0 && lancamento.emFalta === 0;
  }

  // Faltas do trimestre, por aluno e disciplina
  const limiteFaltas = (await bd.query('SELECT limite_aviso_faltas FROM escolas WHERE id = $1', [u.escolaId])).rows[0].limite_aviso_faltas;
  const faltasAluno = camel((await bd.query(`
    SELECT f.matricula_id AS matricula, d.sigla,
           count(*) FILTER (WHERE f.estado = 'injustificada' AND f.tipo <> 'disciplinar')::int AS injustificadas,
           count(*) FILTER (WHERE f.estado = 'justificada')::int AS justificadas,
           count(*) FILTER (WHERE f.tipo = 'disciplinar')::int AS disciplinares
    FROM faltas f JOIN matriculas m ON m.id = f.matricula_id AND m.estado = 'activa' JOIN disciplinas d ON d.id = f.disciplina_id
    WHERE m.turma_id = $1 AND f.trimestre = $2 AND f.estado <> 'anulada'
    GROUP BY f.matricula_id, d.sigla ORDER BY d.sigla`, [t.id, n])).rows);
  const soma = (k) => faltasAluno.reduce((s, x) => s + x[k], 0);
  const faltas = { porJustificar: soma('injustificadas'), justificadas: soma('justificadas'), disciplinares: soma('disciplinares'), limite: limiteFaltas };

  // MT de cada aluno no trimestre (para o risco) e aproveitamento por disciplina nos 3 trimestres
  const mtsAluno = new Map();
  let aproveitamento = [];
  if (avaliacao === 'numerica') {
    const { rows } = await bd.query(`
      SELECT nt.matricula_id, nt.disciplina_id, nt.trimestre, nt.mt
      FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
      WHERE m.turma_id = $1 AND nt.mt IS NOT NULL`, [t.id]);
    const porDisciplina = new Map(disciplinas.map((d) => [d.id, d]));
    for (const r of rows.filter((x) => x.trimestre === n)) {
      const d = porDisciplina.get(r.disciplina_id);
      if (!d) continue;
      if (!mtsAluno.has(r.matricula_id)) mtsAluno.set(r.matricula_id, []);
      mtsAluno.get(r.matricula_id).push({ sigla: d.sigla, chave: d.chave, mt: Number(r.mt) });
    }
    aproveitamento = disciplinas.map((d) => ({
      id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave,
      trimestres: [1, 2, 3].map((k) => {
        const mts = rows.filter((r) => r.disciplina_id === d.id && r.trimestre === k).map((r) => Number(r.mt));
        if (!mts.length) return { numero: k, avaliados: 0, positivas: 0, media: null };
        return {
          numero: k, avaliados: mts.length, positivas: mts.filter((v) => v >= classe.notaMinimaAprovacao).length,
          media: Math.round((mts.reduce((s, v) => s + v, 0) / mts.length) * 10) / 10,
        };
      }),
    }));
  }

  const emRisco = alunos.map((a) => ({
    aluno: { id: a.id, nome: a.nome, numeroProcesso: a.numeroProcesso },
    motivos: motivosDeRisco(classe, mtsAluno.get(a.matricula) ?? [], faltasAluno.filter((f) => f.matricula === a.matricula), limiteFaltas),
  })).filter((r) => r.motivos.length);

  return {
    turma: {
      id: t.id, designacao: designacao(t), sala: t.sala, totalAlunos: alunos.length, avaliacao,
      classeDeExame: t.classe_de_exame, escalaMaxima: t.escala_maxima, notaMinimaAprovacao: classe.notaMinimaAprovacao,
    },
    podePublicar: ehPedagogica(u) || t.ehDirectorTurma,
    trimestres, trimestre: n, estado, lancamento, faltas, emRisco, aproveitamento,
  };
}

/** Encarregados de cada aluno da turma, com o telefone e o estado do acesso ao portal. */
export async function contactos(bd, u, turmaId) {
  const t = await turmaDosContactos(bd, u, turmaId);
  const { rows } = await bd.query(`
    SELECT a.id, a.nome, a.numero_processo,
           coalesce(json_agg(json_build_object(
             'id', e.id, 'nome', e.nome, 'parentesco', ae.parentesco, 'principal', ae.principal,
             'telefone', e.telefone, 'telefoneNormalizado', e.telefone_normalizado,
             'estadoAcesso', ${SQL_ESTADO_ACESSO('e')}) ORDER BY ae.principal DESC, e.nome) FILTER (WHERE e.id IS NOT NULL), '[]') AS encarregados
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    LEFT JOIN aluno_encarregados ae ON ae.aluno_id = a.id
    LEFT JOIN encarregados e ON e.id = ae.encarregado_id
    WHERE m.turma_id = $1 AND m.estado = 'activa'
    GROUP BY a.id, a.nome, a.numero_processo ORDER BY a.nome`, [t.id]);
  return { turma: { id: t.id, designacao: designacao(t) }, alunos: camel(rows) };
}

/** Lista da turma para a reunião de pais: aluno, encarregado, telefone e espaço para a assinatura. */
export async function listaReuniaoPdf(bd, u, turmaId) {
  const t = await turmaDosContactos(bd, u, turmaId);
  const { alunos } = await contactos(bd, u, turmaId);
  await registar(bd, u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_lista_encarregados' });
  return pdf.listaReuniaoPais({
    ...(await contexto(bd, u, t)),
    linhas: alunos.map((a) => {
      const e = a.encarregados[0];
      const parentesco = e?.parentesco && !/^encarregad/i.test(e.parentesco) ? ` (${e.parentesco})` : '';
      return { aluno: a.nome, encarregado: e ? `${e.nome}${parentesco}` : '', telefone: e?.telefone ?? '' };
    }),
  });
}

/** Para o código de acesso: o director de turma só trata dos encarregados dos alunos que dirige. */
export async function exigirEncarregadoDaTurmaDirigida(bd, u, encarregadoId) {
  if (u.perfil !== 'professor') return;
  const r = await bd.query(`
    SELECT 1 FROM aluno_encarregados ae JOIN matriculas m ON m.aluno_id = ae.aluno_id AND m.estado = 'activa'
    WHERE ae.encarregado_id = $1 AND m.turma_id = ANY($2::uuid[]) LIMIT 1`, [encarregadoId, u.turmasDirigidas]);
  if (!r.rows.length) throw naoEncontrado('Encarregado');
}
