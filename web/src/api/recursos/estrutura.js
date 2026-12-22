// Recursos da estrutura da escola (Fase 5, F5.4): os anos lectivos e os seus trimestres, as classes oferecidas, os
// cursos, as disciplinas e os planos curriculares. As vistas não conhecem os URLs da API; cada função recebe os
// identificadores do caminho e passa o resto (query, corpo, opções) a api/cliente.js tal como as vistas o passavam.
// O catálogo nacional dos planos continua em recursos/catalogo.js.
import { api } from '@/api/cliente.js';

export const anosLectivos = {
  /** Os anos lectivos da escola, com os trimestres. */
  listar: (...resto) => api.get('/anos-lectivos', ...resto),
  /** Cria um ano lectivo. */
  criar: (...resto) => api.post('/anos-lectivos', ...resto),
  /** Muda um ano lectivo (trimestres, datas). */
  actualizar: (anoId, ...resto) => api.patch(`/anos-lectivos/${anoId}`, ...resto),
  /** Apaga um ano lectivo. */
  apagar: (anoId, ...resto) => api.delete(`/anos-lectivos/${anoId}`, ...resto),
  /** Torna um ano lectivo o activo. */
  activar: (anoId, ...resto) => api.post(`/anos-lectivos/${anoId}/activar`, ...resto),
  /** Os prazos prolongados por turma no ano lectivo. */
  prolongamentos: (anoId, ...resto) => api.get(`/anos-lectivos/${anoId}/prolongamentos`, ...resto),
};

export const classes = {
  /** As classes que a escola oferece. */
  listar: (...resto) => api.get('/classes', ...resto),
  /** Passa a oferecer uma classe. */
  criar: (...resto) => api.post('/classes', ...resto),
  /** Muda as regras de avaliação de uma classe. */
  actualizar: (classeId, ...resto) => api.patch(`/classes/${classeId}`, ...resto),
  /** Deixa de oferecer uma classe. */
  apagar: (classeId, ...resto) => api.delete(`/classes/${classeId}`, ...resto),
  /** As classes do catálogo nacional. */
  doCatalogo: (...resto) => api.get('/catalogo/classes', ...resto),
};

export const cursos = {
  /** Os cursos da escola. */
  listar: (...resto) => api.get('/cursos', ...resto),
  /** Cria um curso. */
  criar: (...resto) => api.post('/cursos', ...resto),
  /** Apaga um curso. */
  apagar: (cursoId, ...resto) => api.delete(`/cursos/${cursoId}`, ...resto),
};

export const disciplinas = {
  /** As disciplinas da escola. */
  listar: (...resto) => api.get('/disciplinas', ...resto),
  /** Cria uma disciplina. */
  criar: (...resto) => api.post('/disciplinas', ...resto),
  /** Apaga uma disciplina. */
  apagar: (disciplinaId, ...resto) => api.delete(`/disciplinas/${disciplinaId}`, ...resto),
};

export const planosCurriculares = {
  /** Os planos curriculares (query: classe, curso). */
  listar: (...resto) => api.get('/planos-curriculares', ...resto),
  /** Cria o plano curricular de uma classe. */
  criar: (...resto) => api.post('/planos-curriculares', ...resto),
  /** Grava as disciplinas e a carga horária de um plano. */
  gravar: (planoId, ...resto) => api.put(`/planos-curriculares/${planoId}`, ...resto),
  /** Apaga um plano curricular. */
  apagar: (planoId, ...resto) => api.delete(`/planos-curriculares/${planoId}`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/anos-lectivos"],
  ["post", "/anos-lectivos"],
  ["patch", "/anos-lectivos/:"],
  ["delete", "/anos-lectivos/:"],
  ["post", "/anos-lectivos/:/activar"],
  ["get", "/anos-lectivos/:/prolongamentos"],
  ["get", "/classes"],
  ["post", "/classes"],
  ["patch", "/classes/:"],
  ["delete", "/classes/:"],
  ["get", "/catalogo/classes"],
  ["get", "/cursos"],
  ["post", "/cursos"],
  ["delete", "/cursos/:"],
  ["get", "/disciplinas"],
  ["post", "/disciplinas"],
  ["delete", "/disciplinas/:"],
  ["get", "/planos-curriculares"],
  ["post", "/planos-curriculares"],
  ["put", "/planos-curriculares/:"],
  ["delete", "/planos-curriculares/:"]]);
