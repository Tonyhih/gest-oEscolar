import { regra } from '../../middleware/erros.js';
import { Falta } from '../../dominio/faltas/index.js';

/**
 * Base dos casos de uso das faltas (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioFaltas da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (para a turma acessível)
 *   turmas       { obterTurmaAcessivel(bd, u, id), exigirProfessorDaDisciplina(u, turma, disciplinaId) }
 *   relogio      { hoje() } a data de hoje (aaaa-mm-dd)
 *
 * Auditoria e avisos (Fase 4, F4.2 e F4.3): os casos de uso registam o evento na unidade de trabalho e os observadores
 * gravam a auditoria e avisam os encarregados, na mesma transacção.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoFaltas {
  constructor({ repositorio, ligacao, turmas, relogio }) {
    Object.assign(this, { repositorio, ligacao, turmas, relogio });
  }

  get consultas() { return this.repositorio.consultas; }

  turmaAcessivel(u, turmaId) { return this.turmas.obterTurmaAcessivel(this.ligacao, u, turmaId); }

  /** A turma onde o professor desta disciplina regista faltas na data, e o trimestre dessa data. */
  async aulaRegistavel(u, turmaId, disciplinaId, data) {
    const turma = await this.turmaAcessivel(u, turmaId);
    this.turmas.exigirProfessorDaDisciplina(u, turma, disciplinaId);
    Falta.exigirTurmaComAulas(turma);
    Falta.exigirDataRegistavel(data, this.relogio.hoje());
    const trimestre = await this.consultas.trimestreDaData(turma.ano_lectivo_id, data);
    if (!trimestre) throw regra('A data não pertence a nenhum trimestre do ano lectivo.');
    return { turma, trimestre };
  }
}
