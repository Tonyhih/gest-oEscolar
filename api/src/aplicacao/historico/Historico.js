import { HistoricoEscolar } from '../../dominio/historico/index.js';

/**
 * Base dos casos de uso do histórico escolar (Fase 3, RF49). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioHistorico da ligação do pedido (consultas e emTransaccao)
 *   pessoas      { obterAluno(u, alunoId) }  o aluno, se o utilizador o pode ver
 *   auditoria    { registar(executor, u, registo) }
 *   camel        converte as linhas para camelCase
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoHistorico {
  constructor({ repositorio, pessoas, auditoria, camel }) {
    Object.assign(this, { repositorio, pessoas, auditoria, camel });
  }

  get consultas() { return this.repositorio.consultas; }
}

/** Histórico do aluno agrupado por classe, com o nome das disciplinas. */
export class ListarHistorico extends CasoDeUsoHistorico {
  async executar(u, alunoId) {
    await this.pessoas.obterAluno(u, alunoId);
    return HistoricoEscolar.porClasse(await this.consultas.doAluno(alunoId, u.escolaId));
  }
}

/**
 * Substitui as notas de uma classe do histórico. Recusa uma classe que o aluno já tem registada no sistema
 * (nesse caso as notas vêm das pautas). Fica na auditoria, com os valores anteriores.
 */
export class DefinirClasseHistorico extends CasoDeUsoHistorico {
  async executar(u, alunoId, classe, { anoLectivo, escolaOrigem, notas }) {
    await this.pessoas.obterAluno(u, alunoId);
    HistoricoEscolar.exigirForaDoSistema(classe, await this.consultas.classeNoSistema(alunoId, classe));
    HistoricoEscolar.validarNotas(classe, notas);
    await this.repositorio.emTransaccao(async (uow) => {
      const antes = await uow.notasGravadas(alunoId, classe);
      await uow.substituirClasse({ escolaId: u.escolaId, alunoId, classe, anoLectivo, escolaOrigem, notas, lancadoPor: u.id });
      await this.auditoria.registar(uow.cliente, u, { entidade: 'aluno', entidadeId: alunoId, accao: 'historico_escolar',
        antes: { classe, notas: this.camel(antes) }, depois: { classe, anoLectivo, escolaOrigem, notas } });
    });
    return new ListarHistorico(this).executar(u, alunoId);
  }
}
