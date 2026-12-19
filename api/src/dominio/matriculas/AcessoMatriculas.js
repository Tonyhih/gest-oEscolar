import { proibido } from '../../middleware/erros.js';

/** Quem consulta as matrículas: a direcção e a secretaria todas; o professor só as das turmas que dirige. */
export class AcessoMatriculas {
  constructor(utilizador) { this.utilizador = utilizador; }

  exigirLeitura(turmaId) {
    const u = this.utilizador;
    if (u.perfil === 'professor' && (!turmaId || !u.turmasDirigidas.includes(turmaId))) {
      throw proibido('Só pode consultar as matrículas das turmas que dirige.');
    }
  }
}
