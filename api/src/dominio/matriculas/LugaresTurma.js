import { conflito, regra } from '../../middleware/erros.js';

/** RN07: uma turma activa com capacidade; reservar lugares recusa se não houver vagas para todos. */
export class LugaresTurma {
  constructor({ id, ano_lectivo_id: anoLectivoId, estado, capacidade, ordem }, ocupados) {
    this.id = id;
    this.anoLectivoId = anoLectivoId;
    this.ordem = ordem;
    this.activa = estado === 'activo';
    this.capacidade = capacidade;
    this.ocupados = ocupados;
    Object.freeze(this);
  }

  get vagas() { return Math.max(this.capacidade - this.ocupados, 0); }

  reservar(lugares = 1) {
    if (!this.activa) throw regra('A turma está inactiva.');
    if (this.ocupados + lugares > this.capacidade) {
      throw conflito(lugares === 1
        ? `A turma está cheia (${this.capacidade} alunos).`
        : `A turma só tem ${this.vagas} ${this.vagas === 1 ? 'vaga' : 'vagas'} e a lista tem ${lugares} alunos.`);
    }
    return this;
  }
}
