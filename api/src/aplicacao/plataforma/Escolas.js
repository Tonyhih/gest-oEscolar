import { camel } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { CasoDeUsoPlataforma } from './CasoDeUsoPlataforma.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { CodigoEscola } from '../../dominio/plataforma/index.js';

/** RF01, RF04: escolas com totais agregados (sem dados pessoais). */
export class ListarEscolas extends CasoDeUsoPlataforma {
  executar(filtros) { return this.consultas.escolas(filtros); }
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

/**
 * O interruptor da facturação electrónica de uma escola (desligado por omissão). Desligar não apaga os dados fiscais já
 * gravados: só deixam de se ver e de se mudar. Fica na auditoria da escola, para o director saber quem o mudou.
 */
export class LigarFacturacao extends CasoDeUsoPlataforma {
  async executar(u, id, { ligada }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.facturacaoDaEscola(id);
      if (!antes) throw naoEncontrado('Escola');
      if (antes.ligada !== ligada) {
        await uow.ligarFacturacao(id, ligada);
        eventos.registar(new DadosAlterados({ id: u.id, escolaId: id }, {
          entidade: 'escola', entidadeId: id, accao: ligada ? 'ligar_facturacao' : 'desligar_facturacao', antes, depois: { ligada },
        }));
      }
      return { escolaId: id, facturacaoElectronica: ligada };
    });
  }
}
