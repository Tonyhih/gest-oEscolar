import { camel, colunas } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { RegrasEstrutura } from '../../dominio/estrutura/index.js';
import { CasoDeUsoEstrutura } from './CasoDeUsoEstrutura.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** O catálogo nacional de classes (Iniciação à 13.ª). */
export class CatalogoClasses extends CasoDeUsoEstrutura {
  async executar() { return camel(await this.consultas.catalogo()); }
}

export class ListarClasses extends CasoDeUsoEstrutura {
  async executar(u) { return camel(await this.consultas.classes(u.escolaId)); }
}

/** Cria a classe da escola com a configuração de avaliação por omissão (RF11, RF14), que o pedido pode mudar. */
export class CriarClasse extends CasoDeUsoEstrutura {
  async executar(u, { codigo, ramo = 'geral', ...config }) {
    const cat = await this.consultas.classeDoCatalogo(codigo);
    if (!cat) throw regra('Classe inexistente no catálogo nacional.');
    RegrasEstrutura.exigirRamoDaClasse(codigo, cat.ciclo, ramo);
    const dados = { ...RegrasEstrutura.configPorOmissao(codigo, cat.ciclo), ...config };
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const classe = await uow.inserirClasse(colunas({ escolaId: u.escolaId, codigo, ramo, ...dados }));
      eventos.registar(new DadosAlterados(u, { entidade: 'classe', entidadeId: classe.id, accao: 'criar', depois: classe }));
      return camel(await uow.classe(classe.id));
    });
  }
}

/** Muda a configuração de avaliação; com novos pesos das ACs, recalcula o MAC dos trimestres não publicados. */
export class ActualizarClasse extends CasoDeUsoEstrutura {
  async executar(u, id, config) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.classeSimples(id, u.escolaId);
      if (!antes) throw naoEncontrado('Classe');
      const depois = await uow.actualizarClasse(id, u.escolaId, colunas(config));
      const macsRecalculados = RegrasEstrutura.pesosMudaram(config.pesosAc, antes.pesos_ac)
        ? await uow.recalcularMacs(id, config.pesosAc, u.escolaId) : undefined;
      eventos.registar(new DadosAlterados(u, { entidade: 'classe', entidadeId: id, accao: 'actualizar_avaliacao', antes,
                                                      depois: macsRecalculados === undefined ? depois : { ...depois, macsRecalculados } }));
      return camel(await uow.classe(id));
    });
  }
}
