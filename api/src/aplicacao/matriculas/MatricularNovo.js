import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';

/**
 * Ficha de matrícula de um aluno novo: aluno, encarregado e matrícula numa só operação, e o código de
 * acesso do encarregado ao portal se pedido. Se alguma parte falhar, nada fica gravado.
 */
export class MatricularNovo extends CasoDeUsoMatriculas {
  async executar(u, { chave, aluno, encarregado, turma, acessoPortal }) {
    let acesso = null;
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const t = (await uow.turma(turma)).reservar();
      const r = await this.criarAlunoEMatricular(uow, eventos, u, t, { aluno, encarregado });
      if (acessoPortal && r.encarregadoId) acesso = await this.acessos.codigoNaMatricula(uow.cliente, u, chave, r.encarregadoId, eventos);
      return r.id;
    });
    return { matricula: await this.repositorio.obter(id), acesso };
  }
}
