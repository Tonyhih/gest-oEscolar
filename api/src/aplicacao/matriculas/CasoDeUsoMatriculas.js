import { conflito, regra } from '../../middleware/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso das matrículas (fase 4). Dependências (injecção manual):
 *   repositorio  RepositorioMatriculas da ligação do pedido
 *   pessoas      { inserirAluno(c, u, dados, { eventos }), inserirEncarregadoPrincipal(c, u, alunoId, dados) }
 *   acessos      { codigoNaMatricula(c, u, chave, encarregadoId, eventos) }
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (emTransaccao(async (uow,
 * eventos) => ...)) e o observador grava-o na mesma transacção.
 */
export class CasoDeUsoMatriculas {
  constructor({ repositorio, pessoas, acessos }) {
    this.repositorio = repositorio;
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

  /** Cria a matrícula na turma já reservada, com o histórico e o evento para a auditoria. */
  async criarMatricula(uow, eventos, u, { alunoId, turma, tipo = 'matricula', anteriorId, accao = 'criar' }) {
    const m = await uow.criar({ alunoId, turma, tipo, anteriorId });
    await uow.historico(m.id, accao, u.id);
    eventos.registar(new DadosAlterados(u, { entidade: 'matricula', entidadeId: m.id, accao, depois: m }));
    return m;
  }

  /** Cria o aluno (e o encarregado, se indicado) e matricula-o. */
  async criarAlunoEMatricular(uow, eventos, u, turma, { aluno, encarregado }) {
    const a = await this.pessoas.inserirAluno(uow.cliente, u, aluno, { eventos });
    const ee = encarregado ? await this.pessoas.inserirEncarregadoPrincipal(uow.cliente, u, a.id, encarregado) : null;
    const m = await this.criarMatricula(uow, eventos, u, { alunoId: a.id, turma });
    return { id: m.id, encarregadoId: ee?.id ?? null };
  }

  static exigirAlunoActivo(estado) {
    if (estado !== 'activo') throw regra('O aluno está inactivo.');
  }
}
