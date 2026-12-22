import { CasoDeUsoMatriculas } from './CasoDeUsoMatriculas.js';

/**
 * Ficha de matrícula de um aluno novo: aluno, encarregado e matrícula numa só operação, e o código de
 * acesso do encarregado ao portal se pedido. Se alguma parte falhar, nada fica gravado.
 *
 * Façade (Fase 5, F5.1): é a única entrada para matricular um aluno novo. Quem matricula alunos novos noutra
 * operação (a importação de uma lista) usa matricularNaUnidade dentro da sua transacção, em vez de repetir a
 * sequência aluno → encarregado → matrícula → código.
 */
export class MatricularNovo extends CasoDeUsoMatriculas {
  async executar(u, { chave, aluno, encarregado, turma, acessoPortal }) {
    let acesso = null;
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const t = (await uow.turma(turma)).reservar();
      const r = await this.matricularNaUnidade(uow, eventos, u, t, { aluno, encarregado, chave, acessoPortal });
      acesso = r.acesso;
      return r.id;
    });
    return { matricula: await this.repositorio.obter(id), acesso };
  }

  /**
   * Matricula um aluno novo numa transacção já aberta, na turma já reservada (a vaga é de quem chama): cria o aluno,
   * o encarregado (se indicado), a matrícula e, se pedido, o código de acesso do encarregado ao portal.
   * @returns {Promise<{ id: string, encarregadoId: string|null, acesso: any }>}
   */
  async matricularNaUnidade(uow, eventos, u, turmaReservada, { aluno, encarregado, chave, acessoPortal = false }) {
    const a = await this.pessoas.inserirAluno(uow.cliente, u, aluno, { eventos });
    const ee = encarregado ? await this.pessoas.inserirEncarregadoPrincipal(uow.cliente, u, a.id, encarregado) : null;
    const m = await this.criarMatricula(uow, eventos, u, { alunoId: a.id, turma: turmaReservada });
    const acesso = acessoPortal && ee ? await this.acessos.codigoNaMatricula(uow.cliente, u, chave, ee.id, eventos) : null;
    return { id: m.id, encarregadoId: ee?.id ?? null, acesso };
  }
}
