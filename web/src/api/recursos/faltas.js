// Recursos das faltas (Fase 5, F5.4): as faltas da turma e o resumo, marcar as faltas de uma aula e as faltas
// vermelhas, justificar e anular. As vistas não conhecem os URLs da API; cada função recebe os identificadores do
// caminho e passa o resto (corpo, query, opções) a api/cliente.js tal como as vistas o passavam.
import { api, descarregar } from '@/api/cliente.js';

export const faltas = {
  /** As faltas da turma (query: trimestre, aluno). */
  daTurma: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/faltas`, ...resto),
  /** Os totais por aluno e disciplina no trimestre. */
  resumo: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/faltas/resumo`, ...resto),
  /** Regista as faltas de uma aula (query: data). */
  marcar: (turmaId, disciplinaId, ...resto) => api.put(`/turmas/${turmaId}/disciplinas/${disciplinaId}/faltas`, ...resto),
  /** Marca uma falta vermelha com a ocorrência. */
  marcarDisciplinar: (turmaId, disciplinaId, ...resto) => api.post(`/turmas/${turmaId}/disciplinas/${disciplinaId}/faltas-disciplinares`, ...resto),
  /** Justifica uma falta (director de turma). */
  justificar: (faltaId, ...resto) => api.post(`/faltas/${faltaId}/justificar`, ...resto),
  /** Anula uma falta vermelha (director), com motivo. */
  anular: (faltaId, ...resto) => api.post(`/faltas/${faltaId}/anular`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/turmas/:/faltas"],
  ["get", "/turmas/:/faltas/resumo"],
  ["put", "/turmas/:/disciplinas/:/faltas"],
  ["post", "/turmas/:/disciplinas/:/faltas-disciplinares"],
  ["post", "/faltas/:/justificar"],
  ["post", "/faltas/:/anular"]]);
