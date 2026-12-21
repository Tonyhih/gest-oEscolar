import { Indicadores } from '../../dominio/painel/index.js';

/**
 * Painel do director, RF38 (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioPainel da ligação do pedido (consultas)
 *   camel        converte as linhas para camelCase
 *
 * Responsabilidade única: monta os indicadores do ano. Inversão de dependências: sem SQL nem Express.
 */
export class ObterPainel {
  constructor({ repositorio, camel }) {
    Object.assign(this, { repositorio, camel });
  }

  async executar(u, { anoLectivo } = {}) {
    const c = this.repositorio.consultas;
    const ano = Indicadores.exigirAno(await c.ano(u.escolaId, anoLectivo));
    const totais = await c.totais(ano.id, u.escolaId);
    const alunosPorClasse = await c.alunosPorClasse(ano.id);
    const linhas = await c.linhasTransicao(ano.id);
    const finais = await c.notasFinais(ano.id);
    return {
      anoLectivo: { id: ano.id, designacao: ano.designacao },
      totais: this.camel(totais),
      alunosPorClasse: this.camel(alunosPorClasse),
      aprovacaoPorClasse: Indicadores.aprovacaoPorClasse(linhas, finais),
    };
  }
}
