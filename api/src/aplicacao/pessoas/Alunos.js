import { colunas } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { Aluno } from '../../dominio/pessoas/index.js';
import { CasoDeUsoPessoas } from './CasoDeUsoPessoas.js';
import { inserirAluno } from './partilhado.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Alunos da escola, paginados e pesquisáveis; o professor só lista os de uma turma sua (regra do Aluno). */
export class ListarAlunos extends CasoDeUsoPessoas {
  async executar(u, filtros) {
    Aluno.exigirListagemPor(u, filtros.turma);
    return this.consultas.pesquisarAlunos(u.escolaId, filtros);
  }
}

export class ObterAluno extends CasoDeUsoPessoas {
  executar(u, id) { return this.ficha(u, id); }
}

export class CriarAluno extends CasoDeUsoPessoas {
  async executar(u, dados) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const aluno = await inserirAluno(uow.cliente, u, dados, { consultas: uow, eventos });
      return this.ficha(u, aluno.id, uow);
    });
  }
}

export class ActualizarAluno extends CasoDeUsoPessoas {
  async executar(u, id, dados) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.aluno(id, u.escolaId);
      if (!antes) throw naoEncontrado('Aluno');
      const depois = await uow.actualizarAluno(id, u.escolaId, colunas(Aluno.camposDoPedido(dados)));
      eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: id, accao: 'actualizar', antes, depois }));
      return this.ficha(u, id, uow);
    });
  }
}

/** RF16: substitui a lista de encarregados do aluno (exactamente um principal: regra do Aluno). */
export class DefinirEncarregados extends CasoDeUsoPessoas {
  async executar(u, id, lista) {
    Aluno.exigirEncarregados(lista);
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      if (!(await uow.aluno(id, u.escolaId))) throw naoEncontrado('Aluno');
      await uow.substituirEncarregadosDoAluno(id, lista.map((e) => colunas({
        escolaId: u.escolaId, alunoId: id, encarregadoId: e.encarregado, parentesco: e.parentesco, principal: e.principal,
      })));
      eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: id, accao: 'definir_encarregados', depois: { lista } }));
      return this.ficha(u, id, uow);
    });
  }
}

