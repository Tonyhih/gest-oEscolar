import { conflito, regra } from '../../middleware/erros.js';

/**
 * Base dos casos de uso das matrículas (fase 4). Dependências (injecção manual):
 *   repositorio  RepositorioMatriculas da ligação do pedido
 *   auditoria    { registar(executor, u, registo) }
 *   pessoas      { inserirAluno(c, u, dados), inserirEncarregadoPrincipal(c, u, alunoId, dados) }
 *   acessos      { codigoNaMatricula(c, u, chave, encarregadoId) }
 */
export class CasoDeUsoMatriculas {
  constructor({ repositorio, auditoria, pessoas, acessos }) {
    this.repositorio = repositorio;
    this.auditoria = auditoria;
    this.pessoas = pessoas;
    this.acessos = acessos;
  }

  /** Uma transacção; a violação do índice «uma matrícula activa por ano» passa a uma mensagem clara (RN06). */
  async emTransaccao(fn) {
    try {
      return await this.repositorio.emTransaccao(fn);
    } catch (erro) {
      if (erro.code === '23505' && String(erro.message).includes('matriculas_uma_activa')) {
        throw conflito('O aluno já tem uma matrícula activa neste ano lectivo.');
      }
      throw erro;
    }
  }

  /** Cria a matrícula na turma já reservada, com o histórico e a auditoria. */
  async criarMatricula(uow, u, { alunoId, turma, tipo = 'matricula', anteriorId, accao = 'criar' }) {
    const m = await uow.criar({ alunoId, turma, tipo, anteriorId });
    await uow.historico(m.id, accao, u.id);
    await this.auditoria.registar(uow.cliente, u, { entidade: 'matricula', entidadeId: m.id, accao, depois: m });
    return m;
  }

  /** Cria o aluno (e o encarregado, se indicado) e matricula-o. */
  async criarAlunoEMatricular(uow, u, turma, { aluno, encarregado }) {
    const a = await this.pessoas.inserirAluno(uow.cliente, u, aluno);
    const ee = encarregado ? await this.pessoas.inserirEncarregadoPrincipal(uow.cliente, u, a.id, encarregado) : null;
    const m = await this.criarMatricula(uow, u, { alunoId: a.id, turma });
    return { id: m.id, encarregadoId: ee?.id ?? null };
  }

  static exigirAlunoActivo(estado) {
    if (estado !== 'activo') throw regra('O aluno está inactivo.');
  }
}
