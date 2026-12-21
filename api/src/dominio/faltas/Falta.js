import { conflito, proibido, regra } from '../partilhado/erros.js';

/**
 * Falta de um aluno numa aula (F1.4). Uma falta de presença pode ser justificada pelo director de turma; uma
 * falta vermelha (disciplinar) não se justifica, só o director a anula. Sem SQL nem HTTP: as mudanças
 * devolvem o que se grava e o serviço grava-o.
 */
export class Falta {
  static TIPOS = Object.freeze(['presenca', 'disciplinar']);
  static ESTADOS = Object.freeze(['injustificada', 'justificada', 'anulada']);

  /** Não se registam faltas numa data futura (as datas são texto aaaa-mm-dd). */
  static exigirDataRegistavel(data, hoje) {
    if (data > hoje) throw regra('Não pode registar faltas numa data futura.');
  }

  /** A 13.ª classe é só estágio e TFC: não tem aulas onde se marquem faltas. */
  static exigirTurmaComAulas(turma) {
    if (turma.apenas_estagio) throw regra('A 13.ª classe é só de estágio.');
  }

  /**
   * Uma falta vermelha nova numa aula onde o aluno já tem uma activa é recusada; uma falta de presença na mesma
   * aula passa a vermelha.
   * @param {Falta|null} existente a falta que o aluno já tem nessa aula, se tiver
   */
  static exigirDisciplinarNova(existente) {
    if (existente && existente.tipo === 'disciplinar' && existente.estado !== 'anulada') {
      throw conflito('O aluno já tem falta vermelha nesta aula.');
    }
  }

  #id;
  #tipo;
  #estado;
  #turmaId;

  /** @param {{ id: string, tipo: string, estado: string, turmaId?: string|null }} dados */
  constructor({ id, tipo, estado, turmaId = null }) {
    if (!Falta.TIPOS.includes(tipo)) throw new TypeError(`Tipo de falta desconhecido: ${tipo}`);
    if (!Falta.ESTADOS.includes(estado)) throw new TypeError(`Estado de falta desconhecido: ${estado}`);
    this.#id = id;
    this.#tipo = tipo;
    this.#estado = estado;
    this.#turmaId = turmaId;
  }

  /** Da linha da tabela faltas (com o turma_id da matrícula, quando a consulta o traz). */
  static daLinha(linha) {
    return new Falta({ id: linha.id, tipo: linha.tipo, estado: linha.estado, turmaId: linha.turma_id ?? null });
  }

  get id() { return this.#id; }
  get tipo() { return this.#tipo; }
  get estado() { return this.#estado; }

  /**
   * RF36: só o director de turma justifica, e só faltas de presença ainda injustificadas.
   * @returns {{ estado: 'justificada', motivo: string }} o que se grava
   */
  justificar(utilizador, motivo) {
    if (!utilizador.turmasDirigidas.includes(this.#turmaId)) throw proibido('Só o director de turma pode justificar faltas.');
    if (this.#tipo === 'disciplinar') throw regra('As faltas vermelhas (disciplinares) não se justificam; só o director as anula.');
    if (this.#estado !== 'injustificada') throw regra('Só se justificam faltas injustificadas.');
    this.#estado = 'justificada';
    return { estado: this.#estado, motivo };
  }

  /**
   * Só se anula uma falta vermelha activa (marcada por engano), com motivo. Quem pode anular decide a rota.
   * @returns {{ estado: 'anulada', motivo: string }} o que se grava
   */
  anular(motivo) {
    if (this.#tipo !== 'disciplinar' || this.#estado === 'anulada') throw regra('Só se anulam aqui faltas vermelhas activas.');
    this.#estado = 'anulada';
    return { estado: this.#estado, motivo };
  }

  paraLinha() { return { id: this.#id, tipo: this.#tipo, estado: this.#estado }; }
}
