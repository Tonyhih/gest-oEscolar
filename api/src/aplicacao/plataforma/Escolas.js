import { camel } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { CasoDeUsoPlataforma } from './CasoDeUsoPlataforma.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { CodigoEscola } from '../../dominio/plataforma/index.js';

/** RF01, RF04: escolas com totais agregados (sem dados pessoais). Com a PJ Facturação no servidor, também o interruptor de cada uma (RF122). */
export class ListarEscolas extends CasoDeUsoPlataforma {
  async executar(filtros) {
    const lista = await this.consultas.escolas(filtros);
    if (!this.facturacao) return lista;
    const activas = await this.facturacao.activas(lista.dados.map((e) => e.id));
    return { ...lista, dados: lista.dados.map((e) => ({ ...e, facturacao: activas.has(e.id) })) };
  }
}

/** RF01. O código não vem do formulário: é a sigla da província e o número seguinte dela (HLA-01). */
export class CriarEscola extends CasoDeUsoPlataforma {
  async executar(u, dados) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const sigla = CodigoEscola.siglaDe(dados.provincia);
      const codigo = new CodigoEscola(sigla, await uow.proximoNumeroEscola(sigla)).valor;
      const escola = await uow.inserirEscola({ ...dados, codigo });
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: escola.id, accao: 'criar', depois: escola }));
      return camel(escola);
    });
  }
}

/** RF03: activar ou desactivar (nunca apagar). */
export class MudarEstadoEscola extends CasoDeUsoPlataforma {
  async executar(u, id, { estado }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const escola = await uow.mudarEstadoEscola(id, estado);
      if (!escola) throw naoEncontrado('Escola');
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: id, accao: `estado_${estado}` }));
      return camel(escola);
    });
  }
}

/** O nome da escola (corrigir um erro ou acompanhar uma mudança oficial). Fica na auditoria, com o antigo. */
export class MudarNomeEscola extends CasoDeUsoPlataforma {
  async executar(u, id, { nome }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.nomeDaEscola(id);
      if (!antes) throw naoEncontrado('Escola');
      const escola = await uow.mudarNome(id, nome);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: id, accao: 'actualizar_nome', antes, depois: { nome } }));
      return camel(escola);
    });
  }
}

/** Província e município da escola (da lista oficial; o esquema de validação já os uniformiza). */
export class MudarLocalEscola extends CasoDeUsoPlataforma {
  async executar(u, id, { provincia, municipio }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.localDaEscola(id);
      if (!antes) throw naoEncontrado('Escola');
      const escola = await uow.mudarLocal(id, { provincia, municipio });
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: id, accao: 'actualizar_local', antes, depois: { provincia, municipio } }));
      return camel(escola);
    });
  }
}
