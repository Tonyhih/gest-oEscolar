import { proibido } from './erros.js';

/**
 * Perfis:
 *   admin_plataforma · director · subdirector_pedagogico · subdirector_administrativo
 *   · secretaria · professor · encarregado · aluno
 *   (o perfil «coordenador» foi retirado: as contas antigas ficaram inactivas)
 * O "director de turma" é um professor com turmas em req.utilizador.turmasDirigidas.
 * As verificações por recurso (é o professor desta turma?) estão nos serviços.
 */
export const exigirPerfil = (...perfis) => (req, res, next) => {
  if (!perfis.includes(req.utilizador.perfil)) throw proibido();
  next();
};

export const SUBDIRECTOR_PEDAGOGICO = 'subdirector_pedagogico';
export const SUBDIRECTOR_ADMINISTRATIVO = 'subdirector_administrativo';
export const PERFIS_ESCOLA = ['director', SUBDIRECTOR_PEDAGOGICO, SUBDIRECTOR_ADMINISTRATIVO, 'secretaria', 'professor'];
export const GESTAO = ['director', 'secretaria'];
/** Direcção pedagógica: o director e o subdirector pedagógico (notas, pautas, turmas, plano de estudos). */
export const PEDAGOGICA = ['director', SUBDIRECTOR_PEDAGOGICO];
/** Direcção administrativa: o director e o subdirector administrativo (matrículas, propinas, documentos). */
export const ADMINISTRATIVA = ['director', SUBDIRECTOR_ADMINISTRATIVO];
export const ehPedagogica = (u) => PEDAGOGICA.includes(u.perfil);
export const ehAdministrativa = (u) => ADMINISTRATIVA.includes(u.perfil);
