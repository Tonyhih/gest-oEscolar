import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { FiscalidadeRubrica } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';
import { ListarRubricasFiscais } from './ListarRubricasFiscais.js';

/**
 * O director confirma o tipo de operação e o IVA de uma ou mais rubricas da sua escola. Ou ficam todas gravadas ou
 * nenhuma; uma rubrica de outra escola não existe: 404. Só o que mudou vai para a auditoria. Vale para as facturas
 * seguintes: as emitidas guardam a sua cópia.
 */
export class GravarRubricasFiscais extends CasoDeUsoFacturacao {
  async executar(u, pedidas) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirLigada(uow, u.escolaId);
      const actuais = new Map((await uow.rubricasParaAlterar(pedidas.map((p) => p.id), u.escolaId)).map((l) => [l.id, l]));
      const antes = [];
      const depois = [];
      for (const p of pedidas) {
        const actual = actuais.get(p.id);
        if (!actual) throw naoEncontrado('Rubrica');
        const nova = new FiscalidadeRubrica(p);
        if (nova.igual(FiscalidadeRubrica.daLinha(actual))) continue;
        antes.push({ id: p.id, nome: actual.nome, tipo_operacao: actual.tipo_operacao, tratamento_iva: actual.tratamento_iva });
        depois.push({ id: p.id, nome: actual.nome, ...nova.paraLinha() });
        await uow.gravarFiscalidadeRubrica(p.id, u.escolaId, nova.paraLinha());
      }
      if (depois.length) {
        eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'gravar_iva_rubricas',
          antes: { rubricas: antes }, depois: { rubricas: depois } }));
      }
    });
    return new ListarRubricasFiscais(this).executar(u);
  }
}
