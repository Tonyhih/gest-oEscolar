// Recursos das finanças (Fase 5, F5.4): as rubricas e a geração das cobranças, as dívidas, o relatório do mês, a
// ficha financeira do aluno, os pagamentos e os recibos. As vistas não conhecem os URLs da API; cada função recebe os
// identificadores do caminho e passa o resto (query, corpo, opções, nome do ficheiro) a api/cliente.js tal como as
// vistas o passavam, por isso a fila sem rede e as chaves de envio dos pagamentos ficam iguais.
import { api, descarregar } from '@/api/cliente.js';

export const financas = {
  /** As rubricas (propinas, taxas) da escola. */
  rubricas: (...resto) => api.get('/financas/rubricas', ...resto),
  /** Cria uma rubrica. */
  criarRubrica: (...resto) => api.post('/financas/rubricas', ...resto),
  /** Muda uma rubrica. */
  actualizarRubrica: (rubricaId, ...resto) => api.patch(`/financas/rubricas/${rubricaId}`, ...resto),
  /** Apaga uma rubrica. */
  apagarRubrica: (rubricaId, ...resto) => api.delete(`/financas/rubricas/${rubricaId}`, ...resto),
  /** Gera as cobranças de uma rubrica para os alunos. */
  gerarCobrancas: (rubricaId, ...resto) => api.post(`/financas/rubricas/${rubricaId}/gerar`, ...resto),
  /** Os alunos com dívidas (query: filtros). */
  dividas: (...resto) => api.get('/financas/dividas', ...resto),
  /** A lista dos devedores em PDF (nome do ficheiro, query). */
  dividasPdf: (...resto) => descarregar('/financas/dividas/pdf', ...resto),
  /** O relatório financeiro do mês (query: mes). */
  relatorio: (...resto) => api.get('/financas/relatorio', ...resto),
  /** O relatório financeiro em PDF (nome do ficheiro, query). */
  relatorioPdf: (...resto) => descarregar('/financas/relatorio/pdf', ...resto),
  /** A ficha financeira do aluno. */
  fichaDoAluno: (alunoId, ...resto) => api.get(`/alunos/${alunoId}/financas`, ...resto),
  /** Cria uma cobrança avulsa para o aluno. */
  criarCobranca: (alunoId, ...resto) => api.post(`/alunos/${alunoId}/cobrancas`, ...resto),
  /** Regista o pagamento de cobranças do aluno. */
  registarPagamento: (alunoId, ...resto) => api.post(`/alunos/${alunoId}/pagamentos`, ...resto),
  /** O recibo de um pagamento em PDF (nome do ficheiro). */
  reciboPdf: (pagamentoId, ...resto) => descarregar(`/pagamentos/${pagamentoId}/recibo`, ...resto),
  /** A factura em PDF (nome do ficheiro, query, { formato: 'a4' | 'talao' }). A primeira vez sai o original. */
  facturaPdf: (facturaId, ...resto) => descarregar(`/facturacao/facturas/${facturaId}/impressoes`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/financas/rubricas"],
  ["post", "/financas/rubricas"],
  ["patch", "/financas/rubricas/:"],
  ["delete", "/financas/rubricas/:"],
  ["post", "/financas/rubricas/:/gerar"],
  ["get", "/financas/dividas"],
  ["ficheiro", "/financas/dividas/pdf"],
  ["get", "/financas/relatorio"],
  ["ficheiro", "/financas/relatorio/pdf"],
  ["get", "/alunos/:/financas"],
  ["post", "/alunos/:/cobrancas"],
  ["post", "/alunos/:/pagamentos"],
  ["ficheiro", "/pagamentos/:/recibo"],
  ["ficheiro", "/facturacao/facturas/:/impressoes"]]);
