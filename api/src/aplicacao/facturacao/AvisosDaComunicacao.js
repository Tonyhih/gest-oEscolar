import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { DadosFiscais } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** O director diz que já informou a AGT de que a escola emitiu em contingência (Decreto Presidencial 71/25, artigo 18.º, n.º 4). */
export class MarcarContingenciaAvisada extends CasoDeUsoFacturacao {
  async executar(u, id) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const c = await uow.comunicacao.marcarAvisada(id, u.escolaId, u.id);
      if (!c) throw naoEncontrado('Contingência por avisar');
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'avisar_agt_contingencia', depois: { inicio: c.inicio } }));
      return { id };
    });
  }
}

/** O director já viu uma diferença entre o que a AGT tem e o que o PJschool tem. Uma factura recusada pelo encarregado não basta ver: trata-se (TratarRecusa). */
export class MarcarDiferencaVista extends CasoDeUsoFacturacao {
  async executar(u, id) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const d = await uow.diferenca(id, u.escolaId);
      if (!d) throw naoEncontrado('Diferença por ver');
      if (d.tipo === 'comprador') throw regra('Uma factura recusada pelo encarregado não basta ver: diga porque a recusou e o que se decidiu.');
      await uow.marcarDiferencaVista(id, u.escolaId, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'ver_diferenca_agt', depois: { tipo: d.tipo, numero: d.numero } }));
      return { id };
    });
  }
}

/**
 * Uma factura que o encarregado recusou na AGT, em três passos: guardar porque a recusou; se está errada, passar a nota de
 * crédito e a factura nova; se está certa, mantê-la e guardar a prova do serviço. Pode gravar-se só o motivo e decidir depois.
 *
 * A lei não diz o que a recusa faz à factura. Se a AGT ou o contabilista disserem que a anula sempre, a escola muda a regra
 * (RegrasFiscais.recusadaPodeManter) e uma recusada só se fecha com a nota de crédito.
 */
export class TratarRecusa extends CasoDeUsoFacturacao {
  /** @param {any} u @param {string} id @param {{ motivo: string, decisao?: 'errada'|'certa', prova?: string }} pedido */
  async executar(u, id, { motivo, decisao = null, prova = null }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const d = await uow.diferenca(id, u.escolaId);
      if (d?.tipo !== 'comprador') throw naoEncontrado('Factura recusada por tratar');
      if (decisao === 'errada' && !d.com_nota) {
        throw conflito(`Passe primeiro a nota de crédito da ${d.numero}: anule o pagamento, ou devolva a parte errada, na ficha do aluno.`);
      }
      if (decisao === 'certa') {
        if (!DadosFiscais.daLinha(await uow.dadosFiscais(u.escolaId)).regras.recusadaPodeManter) {
          throw regra('A escola anula sempre com nota de crédito uma factura recusada pelo encarregado (Configuração › Dados fiscais).');
        }
        if (!prova) throw regra('Diga que prova tem do serviço: por exemplo, a matrícula, as presenças ou o contrato, e onde está guardada.');
      }
      await uow.tratarRecusa(id, u.escolaId, { motivo, decisao, prova: decisao === 'certa' ? prova : null }, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'tratar_factura_recusada',
        depois: { numero: d.numero, motivo, ...(decisao ? { decisao } : {}), ...(decisao === 'certa' ? { prova } : {}) } }));
      return { id, tratada: decisao !== null };
    });
  }
}
