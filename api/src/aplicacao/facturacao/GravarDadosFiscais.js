import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { DadosFiscais } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';
import { ObterDadosFiscais } from './ObterDadosFiscais.js';

/** O director grava os dados fiscais da sua escola. Fica na auditoria, com os anteriores. */
export class GravarDadosFiscais extends CasoDeUsoFacturacao {
  async executar(u, dados) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const linha = await uow.dadosFiscais(u.escolaId, { bloquear: true });
      const antes = linha && DadosFiscais.daLinha(linha).paraLinha();
      const depois = DadosFiscais.gravar(dados, { limite: this.relogio.limite() }).paraLinha();
      await uow.gravarDadosFiscais(u.escolaId, depois, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'gravar_dados_fiscais', antes, depois }));
    });
    return new ObterDadosFiscais(this).executar(u);
  }
}
