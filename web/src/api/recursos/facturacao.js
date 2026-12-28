// Recursos da facturação electrónica: os dados fiscais, os estabelecimentos, o IVA das rubricas e a chave da escola (só o director, com o módulo
// ligado). As vistas não conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto a
// api/cliente.js tal como as vistas o passam.
import { api } from '@/api/cliente.js';

export const facturacao = {
  /** Os dados fiscais, os estabelecimentos e o que falta para facturar. */
  dadosFiscais: (...resto) => api.get('/facturacao/dados-fiscais', ...resto),
  /** Grava os dados fiscais. */
  gravarDadosFiscais: (...resto) => api.put('/facturacao/dados-fiscais', ...resto),
  /** Cria um estabelecimento. */
  criarEstabelecimento: (...resto) => api.post('/facturacao/estabelecimentos', ...resto),
  /** Muda um estabelecimento (ou deixa de o usar). */
  actualizarEstabelecimento: (estabelecimentoId, ...resto) => api.patch(`/facturacao/estabelecimentos/${estabelecimentoId}`, ...resto),
  /** As rubricas em uso, com o tipo de operação e o IVA, e o regime da escola. */
  rubricas: (...resto) => api.get('/facturacao/rubricas', ...resto),
  /** Grava o tipo de operação e o IVA de uma ou mais rubricas. */
  gravarRubricas: (...resto) => api.put('/facturacao/rubricas', ...resto),
  /** Guarda a chave privada da escola, ou troca-a. Sempre com { fila: false }: nunca pode ficar no telemóvel. */
  guardarChave: (...resto) => api.put('/facturacao/chave', ...resto),
  /** O que a AGT recusou ou ainda não recebeu, as notas de crédito e o que está por facturar. */
  acompanhamento: (...resto) => api.get('/facturacao/acompanhamento', ...resto),
  /** Pede as séries à AGT: da primeira vez, é com isto que a escola passa a facturar. Sempre com { fila: false }. */
  pedirSeries: (...resto) => api.post('/facturacao/series', ...resto),
  /** O director já informou a AGT de uma contingência. */
  marcarContingenciaAvisada: (contingenciaId, ...resto) => api.post(`/facturacao/contingencias/${contingenciaId}/avisada`, ...resto),
  /** O director já viu uma diferença entre a AGT e o PJschool. */
  marcarDiferencaVista: (diferencaId, ...resto) => api.post(`/facturacao/diferencas/${diferencaId}/vista`, ...resto),
  /** O que se fez com uma factura que o encarregado recusou na AGT: o motivo e, quando a houver, a decisão. */
  tratarRecusa: (diferencaId, ...resto) => api.post(`/facturacao/diferencas/${diferencaId}/recusa`, ...resto),
  /** Factura um pagamento que se registou com a emissão parada. */
  facturarPagamento: (pagamentoId, ...resto) => api.post(`/facturacao/pagamentos/${pagamentoId}/facturar`, ...resto),
  /** Factura os meses de um adiantamento que já começaram. */
  facturarMeses: (facturaId, ...resto) => api.post(`/facturacao/adiantamentos/${facturaId}/facturar`, ...resto),
  /** Uma factura com as linhas e o que ainda se pode devolver de cada uma. */
  factura: (facturaId, ...resto) => api.get(`/facturacao/facturas/${facturaId}`, ...resto),
  /** Passa uma nota de crédito que devolve parte de uma factura. */
  passarNotaDeCredito: (facturaId, ...resto) => api.post(`/facturacao/facturas/${facturaId}/notas-credito`, ...resto),
  /** Emite outro documento no lugar de um que a AGT rejeitou. */
  substituir: (documentoId, ...resto) => api.post(`/facturacao/facturas/${documentoId}/substituir`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/facturacao/dados-fiscais"],
  ["put", "/facturacao/dados-fiscais"],
  ["post", "/facturacao/estabelecimentos"],
  ["patch", "/facturacao/estabelecimentos/:"],
  ["get", "/facturacao/rubricas"],
  ["put", "/facturacao/rubricas"],
  ["put", "/facturacao/chave"],
  ["get", "/facturacao/acompanhamento"],
  ["post", "/facturacao/series"],
  ["post", "/facturacao/contingencias/:/avisada"],
  ["post", "/facturacao/diferencas/:/vista"],
  ["post", "/facturacao/diferencas/:/recusa"],
  ["post", "/facturacao/pagamentos/:/facturar"],
  ["post", "/facturacao/adiantamentos/:/facturar"],
  ["get", "/facturacao/facturas/:"],
  ["post", "/facturacao/facturas/:/notas-credito"],
  ["post", "/facturacao/facturas/:/substituir"]]);
