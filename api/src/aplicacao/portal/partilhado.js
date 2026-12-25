import { camel } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { decidirTransicao } from '../../dominio/avaliacao/RegraTransicao.js';
import { disciplinasDaTurma } from '../turmas/acessoTurma.js';
import { Portal } from '../../dominio/portal/index.js';
import { ConsultasPortal } from '../../repositorios/RepositorioPortal.js';

// O que outros módulos usam do portal (avisos, quadro de honra, recibos, declarações), sobre a ligação do
// pedido ou sobre o cliente de uma transacção. Num ficheiro à parte do index.js do módulo para não criar
// dependências circulares (o index.js depende das finanças e das provas; este não).

/** Alunos a que a conta tem acesso: os educandos do encarregado, ou o próprio aluno. */
export async function alunosPermitidos(bd, u, consultas = ConsultasPortal.de(bd)) {
  return camel(await consultas.alunosDaConta(u.id, u.perfil === 'encarregado'));
}

/** O aluno só vê as propinas (e os recibos) se a escola o permitir; o encarregado vê sempre. */
export async function exigirPropinasVisiveis(bd, u, consultas = ConsultasPortal.de(bd)) {
  if (u.perfil !== 'aluno') return;
  if (!(await consultas.propinasNoPortalAluno(u.escolaId))) throw naoEncontrado('Pagamento');
}

/**
 * Dados académicos de uma matrícula, só com o que já foi publicado: turma, MT dos trimestres publicados,
 * notas finais e situação com o 3.º trimestre publicado e faltas. Usado pelo portal e pelas declarações.
 * Os votos do conselho de notas contam nas declarações da escola; no portal (`votosSoNoFim`) só depois de a acta
 * estar fechada: até lá, o aluno e o encarregado vêem as notas do professor.
 * @param {{ id: string, turma_id: string, ano: string }} m
 * @param {{ votosSoNoFim?: boolean }} [opcoes]
 */
export async function resumoMatricula(bd, u, aluno, m, consultas = ConsultasPortal.de(bd), { votosSoNoFim = false } = {}) {
  const turma = await consultas.turmaDoResumo(m.turma_id);
  if (!turma) throw regra('Turma não encontrada.');

  const publicados = await consultas.trimestresPublicados(turma.id);
  const base = {
    aluno,
    matricula: {
      anoLectivo: m.ano, turma: turma.designacao_curta, turno: turma.turno, directorTurma: turma.director_turma,
      escalaMaxima: turma.escala_maxima, notaMinimaAprovacao: Number(turma.nota_minima_aprovacao),
    },
    trimestresPublicados: publicados,
  };
  const faltas = await consultas.faltasPorDisciplina(m.id);

  if (turma.avaliacao_qualitativa) {
    return { ...base, tipo: 'descritiva', descritivas: await consultas.descritivasPublicadas(m.id, publicados), faltas };
  }
  if (turma.apenas_estagio) {
    const e = await consultas.estagio(m.id);
    return { ...base, tipo: 'estagio', estagio: e ? camel(e) : null, faltas };
  }

  // Notas: só as MT dos trimestres publicados, com as ACs, o MAC e as provas para a mini pauta do portal
  const disciplinas = await disciplinasDaTurma(bd, turma);
  const anoFechado = publicados.includes(3);
  const comVotos = !votosSoNoFim || (anoFechado && await consultas.conselhoFechado(turma.id));
  const mts = await consultas.notasPublicadas(m.id, publicados, { comVotos });
  const mt = new Map(mts.map((n) => [`${n.disciplina_id}|${n.trimestre}`, n.mt]));
  const avaliacao = new Map(mts.map((n) => [`${n.disciplina_id}|${n.trimestre}`, n]));
  const num = (v) => (v === null || v === undefined ? null : Number(v));
  const detalhe = (n) => (n ? { ac: [n.ac1, n.ac2, n.ac3, n.ac4, n.ac5].map(num), mac: num(n.mac), npp: n.so_mac ? null : num(n.npp), npt: n.so_mac ? null : num(n.npt), mt: num(n.mt),
    soMac: Boolean(n.so_mac) } : null);
  const finais = anoFechado ? new Map((await consultas.resultadosFinais(m.id, { comVotos })).map((r) => [r.disciplina_id, r])) : new Map();

  const linhas = disciplinas.map((d) => ({
    sigla: d.sigla, nome: d.nome, chave: d.chave,
    trimestres: [1, 2, 3].map((t) => (publicados.includes(t) ? mt.get(`${d.id}|${t}`) ?? null : null)),
    avaliacoes: [1, 2, 3].map((t) => (publicados.includes(t) ? detalhe(avaliacao.get(`${d.id}|${t}`)) : null)),
    exame: anoFechado ? finais.get(d.id)?.exame ?? null : null,
    notaFinal: anoFechado ? finais.get(d.id)?.nota_final ?? null : null,
  }));
  const situacao = anoFechado ? decidirTransicao({
    notaMinimaAprovacao: Number(turma.nota_minima_aprovacao), minimoNegativa: Number(turma.minimo_negativa),
    maxNegativas: turma.max_negativas, classeDeExame: turma.classe_de_exame,
  }, linhas.map((l) => ({ notaFinal: l.notaFinal, chave: l.chave }))) : null;

  return { ...base, tipo: 'notas', classeDeExame: turma.classe_de_exame, nomesProvas: Portal.nomesProvas(turma.ramo_classe), disciplinas: linhas, situacao, faltas };
}
