// Recursos do conselho de notas (Fase 5, F5.4): a acta, os votos, o fecho e a reabertura, e o relatório. As vistas
// não conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto (corpo, query,
// nome do ficheiro) a api/cliente.js tal como as vistas o passavam.
import { api, descarregar } from '@/api/cliente.js';

export const conselho = {
  /** O conselho de notas da turma (ou «por abrir»). */
  obter: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/conselho`, ...resto),
  /** Abre o conselho de notas (data, presentes, observações). */
  abrir: (turmaId, ...resto) => api.post(`/turmas/${turmaId}/conselho`, ...resto),
  /** Muda os dados da acta aberta. */
  actualizar: (turmaId, ...resto) => api.patch(`/turmas/${turmaId}/conselho`, ...resto),
  /** Grava os votos do conselho. */
  gravarVotos: (turmaId, ...resto) => api.put(`/turmas/${turmaId}/conselho/votos`, ...resto),
  /** Fecha a acta. */
  fechar: (turmaId, ...resto) => api.post(`/turmas/${turmaId}/conselho/fechar`, ...resto),
  /** Reabre a acta fechada, com motivo. */
  reabrir: (turmaId, ...resto) => api.post(`/turmas/${turmaId}/conselho/reabrir`, ...resto),
  /** O relatório do aproveitamento da turma. */
  relatorio: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/conselho/relatorio`, ...resto),
  /** O relatório num ficheiro (nome do ficheiro, query: formato). */
  relatorioPdf: (turmaId, ...resto) => descarregar(`/turmas/${turmaId}/conselho/relatorio`, ...resto),
  /** As turmas com conselho de notas e o estado de cada uma (a direcção pedagógica: todas; o professor: as que dirige). */
  listar: (...resto) => api.get('/conselhos', ...resto),
  /** Liberta o acesso mestre do director de turma para o dia do conselho (corpo: dia; sem ele, hoje). */
  libertar: (turmaId, ...resto) => api.post(`/turmas/${turmaId}/conselho/libertar`, ...resto),
  /** Retira o acesso mestre libertado. */
  retirarLibertacao: (turmaId, ...resto) => api.delete(`/turmas/${turmaId}/conselho/libertar`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/turmas/:/conselho"],
  ["post", "/turmas/:/conselho"],
  ["patch", "/turmas/:/conselho"],
  ["put", "/turmas/:/conselho/votos"],
  ["post", "/turmas/:/conselho/fechar"],
  ["post", "/turmas/:/conselho/reabrir"],
  ["get", "/turmas/:/conselho/relatorio"],
  ["ficheiro", "/turmas/:/conselho/relatorio"],
  ["get", "/conselhos"],
  ["post", "/turmas/:/conselho/libertar"],
  ["delete", "/turmas/:/conselho/libertar"]]);
