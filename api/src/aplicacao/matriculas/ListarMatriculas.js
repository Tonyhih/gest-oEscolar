import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';
import { AcessoMatriculas } from '../../dominio/matriculas/index.js';

export class ListarMatriculas extends CasoDeUsoMatriculas {
  executar(u, { anoLectivo, turma }) {
    new AcessoMatriculas(u).exigirLeitura(turma);
    return this.repositorio.listar({ anoLectivo, turma });
  }
}
