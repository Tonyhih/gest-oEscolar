// Catálogo nacional dos planos curriculares (cursos, disciplinas e grelhas por classe).
import { api } from '@/api/cliente.js';

export const cursosDoCatalogo = () => api.get('/catalogo/cursos');
export const disciplinasDoCatalogo = () => api.get('/catalogo/disciplinas');
export const grelhaDoCatalogo = (codigo, classe) =>
  api.get(`/catalogo/cursos/${encodeURIComponent(codigo)}/classes/${encodeURIComponent(classe)}`);
/** Cria ou substitui o plano da classe a partir de um curso do catálogo (cria o que falta na escola). */
export const gravarPlanoDoCatalogo = (corpo) => api.post('/planos-curriculares/do-catalogo', corpo);
