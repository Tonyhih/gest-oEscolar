import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Anular (RF23) ou registar a desistência de uma matrícula activa. O registo não se apaga: muda o estado.
 * Na desistência a matrícula sai da turma (não conta nos avaliados), mas as notas e as faltas ficam.
 */
class TerminarMatricula extends CasoDeUsoMatriculas {
  /** @returns {'anular'|'desistir'} */
  get accao() { throw new TypeError('Subclasse sem acção.'); }

  async executar(u, { id, motivo }) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const m = await uow.matricula(id);
      const { estado, accao } = m[this.accao]();
      await uow.gravarEstado(id, estado);
      await uow.historico(id, accao, u.id, { motivo });
      eventos.registar(new DadosAlterados(u, { entidade: 'matricula', entidadeId: id, accao, justificacao: motivo }));
    });
    return this.repositorio.obter(id);
  }
}

export class AnularMatricula extends TerminarMatricula { get accao() { return 'anular'; } }
export class DesistirMatricula extends TerminarMatricula { get accao() { return 'desistir'; } }
