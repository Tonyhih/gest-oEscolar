// Casos de uso das finanças: as cobranças e os pagamentos (fase 4 da arquitectura-alvo, docs/08) e a tesouraria
// (Fase 3: preçário, dívidas, resumo, relatório e recibo). Raiz de composição do módulo.
import { RepositorioFinancas } from '../../repositorios/RepositorioFinancas.js';
import { RepositorioTesouraria } from '../../repositorios/RepositorioTesouraria.js';
import { anoActivo } from '../estrutura/partilhado.js';
import { dadosEscola } from '../cabecalho/index.js';
import { alunosPermitidos, exigirPropinasVisiveis } from '../portal/partilhado.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { ApresentadorFinancas } from '../../vistas/financas/ApresentadorFinancas.js';
import { camel } from '../../util/sql.js';
import { ConsultasFacturacao } from '../../repositorios/RepositorioFacturacao.js';
import { publicador } from '../observadores/index.js';
import { ObterFichaFinanceira } from './ObterFichaFinanceira.js';
import { GerarPropinas } from './GerarPropinas.js';
import { CriarCobranca } from './CriarCobranca.js';
import { RegistarPagamento } from './RegistarPagamento.js';
import { AnularCobranca, AnularPagamento } from './Anulacoes.js';

import {
  ListarRubricas, CriarRubrica, ActualizarRubrica, ListarDividas, DividasPdf, ResumoFinanceiro, RelatorioDoMes, RelatorioDoMesPdf,
  ReciboPdf, ReciboPdfDoPortal,
} from './Tesouraria.js';

export { ObterFichaFinanceira, GerarPropinas, CriarCobranca, RegistarPagamento, AnularPagamento, AnularCobranca };
export {
  ListarRubricas, CriarRubrica, ActualizarRubrica, ListarDividas, DividasPdf, ResumoFinanceiro, RelatorioDoMes, RelatorioDoMesPdf,
  ReciboPdf, ReciboPdfDoPortal,
};

const relogio = { hoje: () => new Date().toISOString().slice(0, 10) };

/** As facturas que a PJ Facturação passou por cada pagamento da escola. */
const facturasDe = (ligacao) => ({ dosPagamentos: (ids) => ConsultasFacturacao.de(ligacao).dosPagamentos(ligacao.contexto.escolaId, ids) });

export function dependenciasFinancas(ligacao) {
  return {
    // Os eventos das finanças vão para a auditoria (F4.2) e para o aviso do recibo (F4.3), pelos observadores
    repositorio: new RepositorioFinancas(ligacao, ligacao.contexto, { publicador }),
    relogio,
    facturas: facturasDe(ligacao),
  };
}

/** Os casos de uso das finanças de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoFinancas(ligacao) {
  const deps = dependenciasFinancas(ligacao);
  return {
    get obterFicha() { return new ObterFichaFinanceira(deps); },
    get gerarPropinas() { return new GerarPropinas(deps); },
    get criarCobranca() { return new CriarCobranca(deps); },
    get registarPagamento() { return new RegistarPagamento(deps); },
    get anularPagamento() { return new AnularPagamento(deps); },
    get anularCobranca() { return new AnularCobranca(deps); },
  };
}

/** As dependências da tesouraria, sobre a ligação do pedido. */
export function dependenciasTesouraria(ligacao) {
  const pdf = geradorPdf(ligacao);
  return {
    repositorio: new RepositorioTesouraria(ligacao, ligacao.contexto, { publicador }),
    anos: { activo: (escolaId) => anoActivo(ligacao, escolaId) },
    cabecalho: { escola: (escolaId) => dadosEscola(ligacao, escolaId) },
    pdf: { listaDevedores: pdf.listaDevedores, relatorioFinanceiro: pdf.relatorioFinanceiro, recibo: pdf.recibo },
    portal: { alunosPermitidos: (u) => alunosPermitidos(ligacao, u), exigirPropinasVisiveis: (u) => exigirPropinasVisiveis(ligacao, u) },
    camel,
    relogio,
    facturas: facturasDe(ligacao),
  };
}

/** Os casos de uso da tesouraria de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoTesouraria(ligacao) {
  const deps = dependenciasTesouraria(ligacao);
  return {
    get rubricas() { return new ListarRubricas(deps); },
    get criarRubrica() { return new CriarRubrica(deps); },
    get actualizarRubrica() { return new ActualizarRubrica(deps); },
    get dividas() { return new ListarDividas(deps); },
    get dividasPdf() { return new DividasPdf(deps); },
    get resumo() { return new ResumoFinanceiro(deps); },
    get relatorio() { return new RelatorioDoMes(deps); },
    get relatorioPdf() { return new RelatorioDoMesPdf(deps); },
    get recibo() { return new ReciboPdf(deps); },
    get reciboPortal() { return new ReciboPdfDoPortal(deps); },
  };
}

/** Para o portal, que monta a ficha dentro do seu próprio caso de uso: a ficha financeira do aluno, no JSON da API. */
export async function fichaFinanceira(ligacao, u, alunoId) {
  return ApresentadorFinancas.ficha(await casosDeUsoFinancas(ligacao).obterFicha.executar(u, { alunoId }));
}
