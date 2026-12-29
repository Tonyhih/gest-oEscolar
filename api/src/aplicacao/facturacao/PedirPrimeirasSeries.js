import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { regra } from '../../dominio/partilhado/erros.js';
import { DadosFiscais, Serie, SeriesNecessarias } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/**
 * O director pede as séries à AGT. Da primeira vez, é com isto que a escola passa a facturar pelo PJschool, e por isso é ele
 * que o diz: quando elas chegarem, cada pagamento cria uma factura. Daí em diante o enviador pede sozinho as que faltarem, e isto
 * só serve para insistir numa que a AGT recusou.
 *
 * Aqui só fica escrito o pedido. Quem fala com a AGT é o enviador (envio/PedirSeries.js).
 */
export class PedirPrimeirasSeries extends CasoDeUsoFacturacao {
  /** @param {any} dependencias mais seriesDe: as ConsultasSeriesFiscais sobre o cliente de uma transacção */
  constructor({ seriesDe, ...deps }) {
    super(deps);
    this.seriesDe = seriesDe;
  }

  /** @returns {Promise<{ pedidas: number }>} */
  async executar(u) {
    return this.repositorio.emTransaccao(async (uow, eventos, { cliente }) => {
      const series = this.seriesDe(cliente);
      await this.exigirLigada(uow, u.escolaId);
      const dados = await uow.dadosFiscais(u.escolaId, { bloquear: true });
      if (!dados) throw regra('Faltam os dados fiscais da escola.');
      DadosFiscais.daLinha(dados).exigirProntos();
      if (dados.ambiente !== 'simulado' && !(await uow.chaveEmVigor(u.escolaId, dados))) throw regra('Falta guardar a chave que a AGT deu à escola.');
      if (await uow.rubricasPorConfirmar(u.escolaId)) throw regra('Falta dizer o que é cada rubrica do preçário e que IVA leva.');
      const estabelecimentos = await series.estabelecimentos(u.escolaId);
      if (!estabelecimentos.length) throw regra('Falta um estabelecimento em uso com o código que a AGT lhe deu.');
      if ((await uow.comunicacao.situacao(u.escolaId, dados)).impedimento === 'reposicao') {
        throw regra('Foi reposta uma cópia da base de dados: as séries novas pedem-se sozinhas quando a AGT confirmar os últimos números.');
      }
      const hoje = hojeEmAngola((await uow.agora()).getTime());
      const abertas = await series.abertas(u.escolaId, dados);
      await series.apressar(u.escolaId);
      let pedidas = 0;
      for (const uso of SeriesNecessarias.emFalta({ hoje, estabelecimentos, series: abertas.map((l) => Serie.daLinha(l)) })) {
        pedidas += Number(await series.pedir(u.escolaId, { ...uso, nif: dados.nif, ambiente: dados.ambiente }, u.id));
      }
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'pedir_series_fiscais', depois: { pedidas, ambiente: dados.ambiente } }));
      return { pedidas };
    });
  }
}
