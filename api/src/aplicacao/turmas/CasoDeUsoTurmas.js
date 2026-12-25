import { naoEncontrado } from '../../middleware/erros.js';
import { RegrasTurma } from '../../dominio/turmas/index.js';
import { ApresentadorTurma } from '../../vistas/turmas/ApresentadorTurma.js';
import { obterTurmaAcessivel, disciplinasDaTurma } from './acessoTurma.js';

/**
 * Base dos casos de uso das turmas (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioTurmas da ligação do pedido (consultas e emTransaccao)
 *   conselho     { acessoMestre(turmaId) } (opcional: só para a página da turma do director de turma)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação; esta base junta as leituras que várias usam.
 * Inversão de dependências: sem SQL nem Express; tudo chega pelo construtor.
 */
export class CasoDeUsoTurmas {
  constructor({ repositorio, conselho = null }) {
    Object.assign(this, { repositorio, conselho });
  }

  get consultas() { return this.repositorio.consultas; }

  turmaAcessivel(u, turmaId) { return obterTurmaAcessivel(null, u, turmaId, this.consultas); }
  disciplinasDe(turma) { return disciplinasDaTurma(null, turma, this.consultas); }

  /** As turmas do ano (filtros); o professor só vê as que lecciona ou dirige. Já formatadas. */
  async listarTurmas(u, { anoLectivo, classe, turno } = {}) {
    const linhas = await this.consultas.listar(u.escolaId, {
      anoLectivo, classe, turno, professorId: u.perfil === 'professor' ? u.professorId : null,
    });
    return linhas.map(ApresentadorTurma.json);
  }

  /** O director de turma tem de ser um professor desta escola com a conta activa. */
  async validarDirectorTurma(consultas, u, professorId) {
    if (!professorId) return;
    const estado = await consultas.estadoDoProfessor(professorId, u.escolaId);
    if (estado === null) throw naoEncontrado('Professor');
    RegrasTurma.exigirDirectorActivo(estado);
  }
}
