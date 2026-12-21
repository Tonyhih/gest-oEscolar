import { proibido, regra } from '../../middleware/erros.js';
import { ConsultasEstrutura } from '../../repositorios/RepositorioEstrutura.js';

// Leituras da estrutura que outros módulos usam (finanças, apagar). Num ficheiro à parte do index.js para
// não criar dependências circulares; funcionam sobre a ligação ou sobre o cliente de uma transacção.

/** Ano lectivo activo da escola (ou erro 422). */
export async function anoActivo(bd, escolaId, consultas = ConsultasEstrutura.de(bd)) {
  const ano = await consultas.anoActivo(escolaId);
  if (!ano) throw regra('A escola não tem um ano lectivo activo.');
  return ano;
}

/** O coordenador só gere os planos dos cursos que coordena (os outros perfis passam). */
export async function verificarCoordenacao(bd, u, cursoId, consultas = ConsultasEstrutura.de(bd)) {
  if (u.perfil !== 'coordenador') return;
  if (!(await consultas.coordenaCurso(cursoId, u.id))) throw proibido('Só pode gerir os planos dos cursos que coordena.');
}
