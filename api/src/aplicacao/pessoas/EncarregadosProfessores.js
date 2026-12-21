import { camel, colunas } from '../../util/sql.js';
import { conflito, naoEncontrado, regra } from '../../middleware/erros.js';
import { Encarregado } from '../../dominio/pessoas/index.js';
import { CasoDeUsoPessoas } from './CasoDeUsoPessoas.js';
import { encarregadoPorTelefone } from './partilhado.js';

// ---------------------------------------------------------------------- Encarregados (RF16)

export class ListarEncarregados extends CasoDeUsoPessoas {
  async executar(u, { pesquisa }) { return camel(await this.consultas.pesquisarEncarregados(u.escolaId, pesquisa)); }
}

/** Se o número já for de um encarregado da escola, devolve esse (reutilizado: true) em vez de criar outro. */
export class CriarEncarregado extends CasoDeUsoPessoas {
  async executar(u, dados) {
    const existente = await encarregadoPorTelefone(null, u.escolaId, dados.telefone, this.consultas);
    if (existente) return { ...camel(existente), reutilizado: true };
    return camel(await this.consultas.inserirEncarregado(Encarregado.novo(u.escolaId, dados).paraLinha()));
  }
}

// ---------------------------------------------------------------------- Professores (RF18)

export class ListarProfessores extends CasoDeUsoPessoas {
  async executar(u) { return camel(await this.consultas.professores(u.escolaId)); }
}

/** A ficha de professor de um utilizador com o perfil de professor (uma só por utilizador). */
export class CriarProfessor extends CasoDeUsoPessoas {
  async executar(u, { utilizador, disciplinas, ...dados }) {
    return this.repositorio.emTransaccao(async (uow) => {
      const perfil = await uow.perfilDoUtilizador(utilizador, u.escolaId);
      if (!perfil) throw naoEncontrado('Utilizador');
      if (perfil !== 'professor') throw regra('O utilizador tem de ter o perfil de professor.');
      if (await uow.temFichaDeProfessor(utilizador)) throw conflito('Este utilizador já tem ficha de professor.');
      const p = await uow.inserirProfessor(colunas({ ...dados, utilizadorId: utilizador, escolaId: u.escolaId }));
      if (disciplinas) await uow.substituirDisciplinasDoProfessor(u.escolaId, p.id, disciplinas);
      return camel(await uow.professor(p.id));
    });
  }
}

export class ActualizarProfessor extends CasoDeUsoPessoas {
  async executar(u, id, { disciplinas, utilizador, ...dados }) {
    return this.repositorio.emTransaccao(async (uow) => {
      const p = await uow.actualizarProfessor(id, u.escolaId, colunas(dados));
      if (!p) throw naoEncontrado('Professor');
      if (disciplinas) await uow.substituirDisciplinasDoProfessor(u.escolaId, id, disciplinas);
      return camel(await uow.professor(id));
    });
  }
}
