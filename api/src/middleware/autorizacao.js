import { proibido } from './erros.js';

/**
 * Perfis:
 *   admin_plataforma · director · subdirector_pedagogico · subdirector_administrativo
 *   · secretaria · coordenador · professor · encarregado · aluno
 * O "director de turma" é um professor com turmas em req.utilizador.turmasDirigidas.
 * As verificações por recurso (é o professor desta turma?) estão nos serviços.
 */
export const exigirPerfil = (...perfis) => (req, res, next) => {
  if (!perfis.includes(req.utilizador.perfil)) throw proibido();
  next();
};

// Os perfis e os grupos da direcção são regras do domínio (dominio/partilhado/perfis.js)
export {
  SUBDIRECTOR_PEDAGOGICO, SUBDIRECTOR_ADMINISTRATIVO, PERFIS_ESCOLA, GESTAO, PEDAGOGICA, ADMINISTRATIVA,
  ehPedagogica, ehAdministrativa,
} from '../dominio/partilhado/perfis.js';
