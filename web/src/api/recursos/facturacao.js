// Recursos da ligação à PJ Facturação (RF122): a página do director, o aviso a quem trata dos pagamentos, o interruptor
// de cada escola (administração da plataforma) e os PDF das facturas. As vistas não conhecem os URLs da API.
import { api, descarregar } from '@/api/cliente.js';

export const facturacao = {
  /** A que empresa a escola está ligada, o que falta e o que espera. */
  estado: (...resto) => api.get('/facturacao', ...resto),
  /** Liga a escola com o código da PJ Facturação. */
  ligar: (...resto) => api.post('/facturacao/ligacao', ...resto),
  /** Em que estabelecimento da empresa se factura. */
  escolherEstabelecimento: (...resto) => api.patch('/facturacao/ligacao', ...resto),
  /** Deixa de pedir facturas. */
  desligar: (...resto) => api.delete('/facturacao/ligacao', ...resto),
  /** Repete já os pedidos que esperam. */
  tentar: (...resto) => api.post('/facturacao/tentar', ...resto),
  /** Quantos pagamentos estão sem factura. */
  aviso: (...resto) => api.get('/facturacao/aviso', ...resto),
  /** Uma factura ou nota de crédito em PDF (nome do ficheiro). */
  documentoPdf: (documentoId, ...resto) => descarregar(`/facturacao/documentos/${documentoId}/pdf`, ...resto),
  /** O mesmo, no portal. */
  documentoPdfPortal: (documentoId, ...resto) => descarregar(`/portal/facturas/${documentoId}/pdf`, ...resto),
  /** O interruptor de uma escola. */
  interruptor: (escolaId, ...resto) => api.patch(`/plataforma/escolas/${escolaId}/facturacao`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/facturacao"],
  ["post", "/facturacao/ligacao"],
  ["patch", "/facturacao/ligacao"],
  ["delete", "/facturacao/ligacao"],
  ["post", "/facturacao/tentar"],
  ["get", "/facturacao/aviso"],
  ["ficheiro", "/facturacao/documentos/:/pdf"],
  ["ficheiro", "/portal/facturas/:/pdf"],
  ["patch", "/plataforma/escolas/:/facturacao"]]);
