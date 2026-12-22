// Recursos da escola e da equipa (Fase 5, F5.4): os dados da escola e a autorização das turmas, os utilizadores e as
// suas credenciais, e a auditoria da escola. As vistas não conhecem os URLs da API; cada função recebe os
// identificadores do caminho e passa o resto (query, corpo, opções, nome do ficheiro) a api/cliente.js tal como as
// vistas o passavam.
import { api, descarregar } from '@/api/cliente.js';

export const escola = {
  /** Os dados da escola do utilizador. */
  obter: (...resto) => api.get('/escola', ...resto),
  /** Muda os dados da escola. */
  actualizar: (...resto) => api.patch('/escola', ...resto),
  /** Grava a autorização das turmas. */
  gravarAutorizacaoTurmas: (...resto) => api.put('/escola/autorizacao-turmas', ...resto),
  /** A auditoria da escola (query: filtros). */
  auditoria: (...resto) => api.get('/auditoria', ...resto),
};

export const utilizadores = {
  /** Os utilizadores da escola. */
  listar: (...resto) => api.get('/utilizadores', ...resto),
  /** Cria um utilizador. */
  criar: (...resto) => api.post('/utilizadores', ...resto),
  /** Importa uma lista de utilizadores. */
  importar: (...resto) => api.post('/utilizadores/importar', ...resto),
  /** Muda um utilizador. */
  actualizar: (utilizadorId, ...resto) => api.patch(`/utilizadores/${utilizadorId}`, ...resto),
  /** Apaga um utilizador. */
  apagar: (utilizadorId, ...resto) => api.delete(`/utilizadores/${utilizadorId}`, ...resto),
  /** Gera uma palavra-passe nova para o utilizador. */
  reporPalavraPasse: (utilizadorId, ...resto) => api.post(`/utilizadores/${utilizadorId}/repor-palavra-passe`, ...resto),
  /** As credenciais dos utilizadores em PDF (nome do ficheiro, query). */
  credenciaisPdf: (...resto) => descarregar('/utilizadores/credenciais/pdf', ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/escola"],
  ["patch", "/escola"],
  ["put", "/escola/autorizacao-turmas"],
  ["get", "/auditoria"],
  ["get", "/utilizadores"],
  ["post", "/utilizadores"],
  ["post", "/utilizadores/importar"],
  ["patch", "/utilizadores/:"],
  ["delete", "/utilizadores/:"],
  ["post", "/utilizadores/:/repor-palavra-passe"],
  ["ficheiro", "/utilizadores/credenciais/pdf"]]);
