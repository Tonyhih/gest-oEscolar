// Avisos da direcção para a equipa da escola. Por agora, o lembrete aos professores com notas em atraso:
// a direcção pedagógica envia-o do Acompanhamento e cada professor vê-o no seu Início, até o marcar como lido.
import { camel } from '../util/sql.js';
import { dataCurta } from '../util/extenso.js';
import { registar } from './auditoria.js';
import * as acompanhamento from './acompanhamento.js';

const hojeAngola = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

/** Texto do lembrete de um professor: as turmas e disciplinas que faltam, com quantos alunos, e o prazo. */
export function textoLembrete(trimestre, prazo, linhas) {
  const partes = linhas.map((l) => `${l.turma.designacao}, ${l.disciplina.nome} (${l.emFalta} ${l.emFalta === 1 ? 'aluno' : 'alunos'})`);
  return {
    titulo: `Notas em falta no ${trimestre}.º trimestre`,
    mensagem: `A direcção pede que lance as notas que faltam: ${partes.join('; ')}.`
      + (prazo ? ` O prazo é ${dataCurta(prazo)}.` : ''),
  };
}

/**
 * Envia o lembrete na app a cada professor com notas em falta no trimestre (turmas por publicar).
 * Um por professor e por dia: repetir no mesmo dia não volta a avisar quem já foi avisado.
 */
export async function lembrarProfessores(bd, u, { trimestre }) {
  const a = await acompanhamento.obter(bd, u, { trimestre });
  if (!a.lancamento) return { trimestre: a.trimestre, avisados: 0, jaAvisados: 0, professores: [] };
  const porProfessor = new Map();
  for (const l of a.lancamento.linhas) {
    if (l.publicado || l.emFalta <= 0 || !l.professor?.utilizador) continue;
    const p = porProfessor.get(l.professor.utilizador) ?? { utilizador: l.professor.utilizador, nome: l.professor.nome, linhas: [] };
    p.linhas.push(l);
    porProfessor.set(p.utilizador, p);
  }
  const chave = `lembrete-notas:${a.anoLectivo.id}:${a.trimestre}:${hojeAngola()}`;
  const professores = [];
  for (const p of porProfessor.values()) {
    const { titulo, mensagem } = textoLembrete(a.trimestre, a.lancamento.prazo, p.linhas);
    const { rowCount } = await bd.query(`
      INSERT INTO avisos_equipa (escola_id, utilizador_id, tipo, titulo, mensagem, chave, criado_por)
      VALUES ($1, $2, 'notas_em_falta', $3, $4, $5, $6) ON CONFLICT (utilizador_id, chave) DO NOTHING`,
    [u.escolaId, p.utilizador, titulo, mensagem, chave, u.id]);
    professores.push({ nome: p.nome, disciplinas: p.linhas.length, avisado: rowCount > 0 });
  }
  const avisados = professores.filter((p) => p.avisado).length;
  if (avisados) {
    await registar(bd, u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'lembrar_professores',
      depois: { trimestre: a.trimestre, professores: professores.filter((p) => p.avisado).map((p) => p.nome) } });
  }
  return { trimestre: a.trimestre, avisados, jaAvisados: professores.length - avisados, professores };
}

/** Os avisos da conta nos últimos 30 dias, do mais recente para o mais antigo. */
export async function listar(bd, u) {
  const { rows } = await bd.query(`
    SELECT v.id, v.tipo, v.titulo, v.mensagem, v.criado_em, (v.lido_em IS NOT NULL) AS lido, us.nome AS enviado_por
    FROM avisos_equipa v LEFT JOIN utilizadores us ON us.id = v.criado_por
    WHERE v.utilizador_id = $1 AND v.criado_em > now() - interval '30 days'
    ORDER BY v.criado_em DESC LIMIT 20`, [u.id]);
  const avisos = camel(rows);
  return { naoLidos: avisos.filter((x) => !x.lido).length, avisos };
}

/** Marca como lidos os avisos indicados da conta (ou todos). */
export async function marcarLidos(bd, u, { avisos }) {
  await bd.query(`
    UPDATE avisos_equipa SET lido_em = now()
    WHERE utilizador_id = $1 AND lido_em IS NULL AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))`, [u.id, avisos ?? null]);
  return listar(bd, u);
}
