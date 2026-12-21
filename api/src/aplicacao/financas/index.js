// Casos de uso das cobranças e dos pagamentos (fase 4 da arquitectura-alvo, docs/08). O preçário e os
// relatórios continuam em services/financas.js (leitura e CRUD simples, sem estados).
import { RepositorioFinancas } from '../../repositorios/RepositorioFinancas.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { recibo } from '../avisos/index.js';
import { ObterFichaFinanceira } from './ObterFichaFinanceira.js';
import { GerarPropinas } from './GerarPropinas.js';
import { CriarCobranca } from './CriarCobranca.js';
import { RegistarPagamento } from './RegistarPagamento.js';
import { AnularCobranca, AnularPagamento } from './Anulacoes.js';

export { ObterFichaFinanceira, GerarPropinas, CriarCobranca, RegistarPagamento, AnularPagamento, AnularCobranca };

const relogio = { hoje: () => new Date().toISOString().slice(0, 10) };

export function dependenciasFinancas(ligacao) {
  return {
    repositorio: new RepositorioFinancas(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
    avisos: { recibo },
    relogio,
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
