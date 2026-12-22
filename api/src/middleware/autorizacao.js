import { proibido } from './erros.js';
import { Perfil, ehAccao } from '../dominio/utilizadores/index.js';
import { ETAPAS, naEtapa } from './cadeia.js';

/**
 * Perfis:
 *   admin_plataforma · director · subdirector_pedagogico · subdirector_administrativo
 *   · secretaria · coordenador · professor · encarregado · aluno
 * O "director de turma" é um professor com turmas em req.utilizador.turmasDirigidas.
 * As verificações por recurso (é o professor desta turma?) estão nos serviços.
 */
export const exigirPerfil = (...perfis) => {
  const middleware = (req, res, next) => {
    if (!perfis.includes(req.utilizador.perfil)) throw proibido();
    next();
  };
  // Para o teste que compara as listas antigas com as permissões dos perfis (tests/unit/perfis-rotas.test.js)
  middleware.perfis = Object.freeze([...perfis]);
  return naEtapa(ETAPAS.PERMISSAO, middleware);
};

/**
 * Exige que o perfil do utilizador tenha a acção (Fase 2, F2.3): o perfil decide, em vez de uma lista de
 * perfis em cada rota. Uma acção fora do catálogo (dominio/utilizadores/accoes.js) falha ao montar as rotas.
 * @param {string} accao
 */
export const exigirPermissao = (accao) => {
  if (!ehAccao(accao)) throw new TypeError(`Acção desconhecida: ${accao}`);
  const middleware = (req, res, next) => {
    if (!Perfil.de(req.utilizador).pode(accao)) throw proibido();
    next();
  };
  middleware.accao = accao;
  return naEtapa(ETAPAS.PERMISSAO, middleware);
};

// Os perfis e os grupos da direcção são regras do domínio (dominio/partilhado/perfis.js)
export {
  SUBDIRECTOR_PEDAGOGICO, SUBDIRECTOR_ADMINISTRATIVO, PERFIS_ESCOLA, GESTAO, PEDAGOGICA, ADMINISTRATIVA,
  ehPedagogica, ehAdministrativa,
} from '../dominio/partilhado/perfis.js';
