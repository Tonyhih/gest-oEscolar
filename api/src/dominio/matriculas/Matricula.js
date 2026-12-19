import { regra } from '../../middleware/erros.js';
import { EstadoMatricula } from './EstadoMatricula.js';

/**
 * Uma matrícula: um aluno numa turma de um ano lectivo. As mudanças devolvem o que se grava (o novo
 * estado ou a nova turma) e a acção para o histórico; o repositório grava-as. Sem SQL nem HTTP.
 */
export class Matricula {
  #estado;

  /** @param {{ id: string, aluno_id: string, turma_id: string, ano_lectivo_id: string, estado: string, ordem?: number }} linha */
  constructor(linha) {
    this.id = linha.id;
    this.alunoId = linha.aluno_id;
    this.turmaId = linha.turma_id;
    this.anoLectivoId = linha.ano_lectivo_id;
    /** Ordem da classe no catálogo (para a confirmação não descer de classe) */
    this.ordem = linha.ordem;
    this.#estado = EstadoMatricula.de(linha.estado);
  }

  get estado() { return this.#estado; }

  /** O que se verifica antes de bloquear a turma nova: só a matrícula activa muda, e para outra turma. */
  exigirMudancaPara(turmaId) {
    this.#estado.mudarTurma();
    if (turmaId === this.turmaId) throw regra('O aluno já está nesta turma.');
  }

  /** RF23: outra turma, do mesmo ano lectivo. */
  mudarTurma(turma) {
    this.exigirMudancaPara(turma.id);
    if (turma.anoLectivoId !== this.anoLectivoId) throw regra('A nova turma tem de ser do mesmo ano lectivo.');
    return { turmaAnterior: this.turmaId, turma: turma.id };
  }

  anular() { this.#estado = this.#estado.anular(); return { estado: this.#estado, accao: 'anular' }; }
  desistir() { this.#estado = this.#estado.desistir(); return { estado: this.#estado, accao: 'desistir' }; }

  /**
   * RF22: confirmação no ano lectivo seguinte, numa turma de classe igual ou superior. Diz se esta
   * matrícula passa a concluída (se ainda estava activa).
   */
  exigirConfirmavel() {
    if (!this.#estado.confirmavel) throw regra('Só se confirma a partir de uma matrícula activa ou concluída.');
  }

  confirmarPara(turma) {
    this.exigirConfirmavel();
    if (turma.anoLectivoId === this.anoLectivoId) throw regra('A confirmação é para outro ano lectivo.');
    if (turma.ordem < this.ordem) throw regra('A nova classe não pode ser inferior à anterior.');
    const concluir = this.#estado.activa;
    if (concluir) this.#estado = this.#estado.concluir();
    return { concluirAnterior: concluir };
  }
}
