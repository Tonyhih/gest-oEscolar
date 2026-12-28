import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { DadosFiscais, RegrasFiscais } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';
import { ObterDadosFiscais } from './ObterDadosFiscais.js';

/** O director grava os dados fiscais da sua escola. As regras que não vierem no pedido ficam como estavam. Fica na auditoria, com os anteriores. */
export class GravarDadosFiscais extends CasoDeUsoFacturacao {
  async executar(u, { regras = {}, ...dados }) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const linha = await uow.dadosFiscais(u.escolaId, { bloquear: true });
      const actuais = linha && DadosFiscais.daLinha(linha);
      const antes = actuais?.paraLinha() ?? null;
      const depois = DadosFiscais.gravar({ ...dados, regras: (actuais?.regras ?? RegrasFiscais.PADRAO).com(regras) }, { limite: this.relogio.limite() }).paraLinha();
      await uow.gravarDadosFiscais(u.escolaId, depois, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'gravar_dados_fiscais', antes, depois }));
    });
    return new ObterDadosFiscais(this).executar(u);
  }
}
