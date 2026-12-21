// Fase 3: a tesouraria (preçário, dívidas, resumo, relatório e recibo) passou para src/aplicacao/financas/Tesouraria.js,
// com as contas em src/dominio/financas/RelatorioFinanceiro.js e o SQL em src/repositorios/RepositorioTesouraria.js.
// Já ninguém importa este ficheiro; fica só a reencaminhar até ser apagado.
export { fichaFinanceira } from '../aplicacao/financas/index.js';
export { mesAnterior, nomeMes, resumirDescricoes } from '../dominio/financas/index.js';
