import { camel, colunas } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { RegrasEstrutura } from '../../dominio/estrutura/index.js';
import { CasoDeUsoEstrutura } from './CasoDeUsoEstrutura.js';
import { verificarCoordenacao } from './partilhado.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Planos curriculares (RF13), com as disciplinas-chave e os componentes de formação. */
class CasoDeUsoPlanos extends CasoDeUsoEstrutura {
  verificarCoordenacao(u, cursoId) { return verificarCoordenacao(null, u, cursoId, this.consultas); }

  /** As linhas de plano_disciplinas (já validadas: sem disciplinas repetidas). */
  linhas(u, planoId, disciplinas) {
    RegrasEstrutura.exigirDisciplinasUnicas(disciplinas);
    return disciplinas.map((d) => colunas({
      escolaId: u.escolaId, planoId, disciplinaId: d.disciplina, cargaHorariaSemanal: d.cargaHorariaSemanal, chave: d.chave,
      componente: d.componente ?? null,
    }));
  }
}

export class ListarPlanos extends CasoDeUsoPlanos {
  async executar(u, filtros) { return camel(await this.consultas.planos(u.escolaId, filtros)); }
}

export class CriarPlano extends CasoDeUsoPlanos {
  async executar(u, { classe, curso, disciplinas }) {
    await this.verificarCoordenacao(u, curso);
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const plano = await uow.inserirPlano(colunas({ escolaId: u.escolaId, classeId: classe, cursoId: curso ?? null }));
      await uow.substituirDisciplinasDoPlano(plano.id, this.linhas(u, plano.id, disciplinas));
      eventos.registar(new DadosAlterados(u, { entidade: 'plano_curricular', entidadeId: plano.id, accao: 'criar', depois: { disciplinas } }));
      return plano.id;
    });
    return camel(await this.consultas.plano(id));
  }
}

export class SubstituirPlano extends CasoDeUsoPlanos {
  async executar(u, id, { disciplinas }) {
    const plano = await this.consultas.planoDaEscola(id, u.escolaId);
    if (!plano) throw naoEncontrado('Plano curricular');
    await this.verificarCoordenacao(u, plano.curso);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.substituirDisciplinasDoPlano(id, this.linhas(u, id, disciplinas));
      eventos.registar(new DadosAlterados(u, { entidade: 'plano_curricular', entidadeId: id, accao: 'substituir',
                                                      antes: { disciplinas: plano.disciplinas }, depois: { disciplinas } }));
    });
    return camel(await this.consultas.plano(id));
  }
}
