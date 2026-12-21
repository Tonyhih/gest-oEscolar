import { camel, colunas } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { RegrasEstrutura } from '../../dominio/estrutura/index.js';
import { CasoDeUsoEstrutura } from './CasoDeUsoEstrutura.js';

/** Cursos (RF12) e disciplinas (RF13). O coordenador indicado tem de ser um coordenador desta escola. */
class CasoDeUsoCursos extends CasoDeUsoEstrutura {
  async validarCoordenador(u, coordenadorId) {
    if (!coordenadorId) return;
    if (!(await this.consultas.ehCoordenadorDaEscola(coordenadorId, u.escolaId))) {
      throw regra('O coordenador indicado não é um coordenador desta escola.');
    }
  }
}

export class ListarCursos extends CasoDeUsoEstrutura {
  async executar(u) { return camel(await this.consultas.cursos(u.escolaId)); }
}

/** Um coordenador que cria um curso fica como seu coordenador. */
export class CriarCurso extends CasoDeUsoCursos {
  async executar(u, dados) {
    const coordenador = u.perfil === 'coordenador' ? u.id : dados.coordenador;
    await this.validarCoordenador(u, coordenador);
    return camel(await this.consultas.inserirCurso(colunas({
      escolaId: u.escolaId, nome: dados.nome, sigla: dados.sigla, ramo: dados.ramo, coordenadorId: coordenador,
    })));
  }
}

export class ActualizarCurso extends CasoDeUsoCursos {
  async executar(u, id, dados) {
    const curso = await this.consultas.curso(id, u.escolaId);
    if (!curso) throw naoEncontrado('Curso');
    RegrasEstrutura.exigirCoordenadorDoCurso(u, curso, dados.coordenador);
    await this.validarCoordenador(u, dados.coordenador);
    const { coordenador, ...resto } = dados;
    return camel(await this.consultas.actualizarCurso(id, u.escolaId, colunas({ ...resto, coordenadorId: coordenador })));
  }
}

export class ListarDisciplinas extends CasoDeUsoEstrutura {
  async executar(u) { return camel(await this.consultas.disciplinas(u.escolaId)); }
}

export class CriarDisciplina extends CasoDeUsoEstrutura {
  async executar(u, dados) { return camel(await this.consultas.inserirDisciplina(colunas({ escolaId: u.escolaId, ...dados }))); }
}

export class ActualizarDisciplina extends CasoDeUsoEstrutura {
  async executar(u, id, dados) {
    const d = await this.consultas.actualizarDisciplina(id, u.escolaId, colunas(dados));
    if (!d) throw naoEncontrado('Disciplina');
    return camel(d);
  }
}
