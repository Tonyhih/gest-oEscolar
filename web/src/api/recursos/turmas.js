// Recursos das turmas (Fase 5, F5.4): a turma, a distribuição das disciplinas, a direcção de turma, o ranking, a
// visão única, os encarregados e os acessos ao portal da turma. As vistas não conhecem os URLs da API. Cada função
// recebe os identificadores do caminho e passa o resto (query, corpo, opções) a api/cliente.js tal como as vistas o
// passavam, por isso os pedidos, a fila sem rede e as chaves de envio ficam iguais.
import { api, descarregar } from '@/api/cliente.js';

export const turmas = {
  /** As turmas (query: anoLectivo). */
  listar: (...resto) => api.get('/turmas', ...resto),
  /** Cria uma turma. */
  criar: (...resto) => api.post('/turmas', ...resto),
  /** Uma turma, com os alunos e as regras da classe. */
  obter: (turmaId, ...resto) => api.get(`/turmas/${turmaId}`, ...resto),
  /** Muda dados da turma (por exemplo, o director de turma). */
  actualizar: (turmaId, ...resto) => api.patch(`/turmas/${turmaId}`, ...resto),
  /** Apaga uma turma. */
  apagar: (turmaId, ...resto) => api.delete(`/turmas/${turmaId}`, ...resto),
  /** Quem lecciona cada disciplina da turma. */
  atribuicoes: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/atribuicoes`, ...resto),
  /** Grava a distribuição das disciplinas pelos professores. */
  gravarAtribuicoes: (turmaId, ...resto) => api.put(`/turmas/${turmaId}/atribuicoes`, ...resto),
  /** Os resultados de uma disciplina (MT, MFD, CF). */
  resultados: (turmaId, disciplinaId, ...resto) => api.get(`/turmas/${turmaId}/disciplinas/${disciplinaId}/resultados`, ...resto),
  /** O painel do director de turma (query: trimestre). */
  direccao: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/direccao`, ...resto),
  /** Os contactos dos encarregados da turma. */
  encarregados: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/encarregados`, ...resto),
  /** A lista dos encarregados em PDF (nome do ficheiro, query). */
  encarregadosPdf: (turmaId, ...resto) => descarregar(`/turmas/${turmaId}/encarregados/pdf`, ...resto),
  /** O ranking da turma (query: trimestre). */
  ranking: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/ranking`, ...resto),
  /** A visão única da turma. */
  visaoUnica: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/visao-unica`, ...resto),
  /** A visão única em PDF (nome do ficheiro). */
  visaoUnicaPdf: (turmaId, ...resto) => descarregar(`/turmas/${turmaId}/visao-unica/pdf`, ...resto),
  /** O estado dos acessos dos encarregados ao portal. */
  acessosEncarregados: (turmaId, ...resto) => api.get(`/turmas/${turmaId}/acessos-encarregados`, ...resto),
  /** Activa os acessos dos encarregados da turma. */
  activarAcessosEncarregados: (turmaId, ...resto) => api.post(`/turmas/${turmaId}/acessos-encarregados`, ...resto),
  /** Activa os acessos dos alunos da turma. */
  activarAcessosAlunos: (turmaId, ...resto) => api.post(`/turmas/${turmaId}/acessos-alunos`, ...resto),
  /** Prolonga o prazo de lançamento de um trimestre. */
  prolongarTrimestre: (turmaId, trimestre, ...resto) => api.put(`/turmas/${turmaId}/trimestres/${trimestre}/prolongamento`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/turmas"],
  ["post", "/turmas"],
  ["get", "/turmas/:"],
  ["patch", "/turmas/:"],
  ["delete", "/turmas/:"],
  ["get", "/turmas/:/atribuicoes"],
  ["put", "/turmas/:/atribuicoes"],
  ["get", "/turmas/:/disciplinas/:/resultados"],
  ["get", "/turmas/:/direccao"],
  ["get", "/turmas/:/encarregados"],
  ["ficheiro", "/turmas/:/encarregados/pdf"],
  ["get", "/turmas/:/ranking"],
  ["get", "/turmas/:/visao-unica"],
  ["ficheiro", "/turmas/:/visao-unica/pdf"],
  ["get", "/turmas/:/acessos-encarregados"],
  ["post", "/turmas/:/acessos-encarregados"],
  ["post", "/turmas/:/acessos-alunos"],
  ["put", "/turmas/:/trimestres/:/prolongamento"]]);
