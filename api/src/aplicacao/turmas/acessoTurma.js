import { naoEncontrado } from '../../middleware/erros.js';
import { ConsultasTurmas } from '../../repositorios/RepositorioTurmas.js';

// Leituras da turma que os outros módulos usam (notas, conselho, documentos, faltas, provas, direcção de
// turma, portal). Ficam num ficheiro à parte do index.js do módulo para não criarem dependências circulares:
// só dependem do repositório. Funcionam sobre a ligação do pedido ou sobre o cliente de uma transacção.

/**
 * Carrega a turma e verifica o acesso:
 *   director, secretaria e coordenador: todas as turmas da escola;
 *   professor: só as turmas onde lecciona ou que dirige.
 * Devolve a linha da turma com { ehDirectorTurma, disciplinasDoProfessor }.
 */
export async function obterTurmaAcessivel(bd, u, turmaId, consultas = ConsultasTurmas.de(bd)) {
  const t = await consultas.turmaDaEscola(turmaId, u.escolaId);
  if (!t) throw naoEncontrado('Turma');
  t.ehDirectorTurma = u.turmasDirigidas.includes(t.id);
  t.disciplinasDoProfessor = [];
  if (u.perfil === 'professor') {
    t.disciplinasDoProfessor = await consultas.disciplinasDoProfessorNaTurma(turmaId, u.professorId);
    if (!t.ehDirectorTurma && t.disciplinasDoProfessor.length === 0) throw naoEncontrado('Turma');
  }
  return t;
}

/** Disciplinas do plano curricular da turma (com a marca de disciplina-chave). */
export function disciplinasDaTurma(bd, turma, consultas = ConsultasTurmas.de(bd)) {
  return consultas.disciplinasDoPlano(turma.classe_id, turma.curso_id);
}

// RN08 (só o professor atribuído lança notas e faltas): a regra está no domínio da avaliação
export { exigirProfessorDaDisciplina } from '../../dominio/avaliacao/AcessoNotas.js';
