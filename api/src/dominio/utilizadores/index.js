// Utilizadores e perfis (Fase 2 do plano de refatoração). Importar sempre daqui: é aqui que a Factory
// Perfil.de fica a conhecer as subclasses.
import { Perfil } from './Perfil.js';
import {
  PerfilAdminPlataforma, PerfilDirector, PerfilSubdirectorPedagogico, PerfilSubdirectorAdministrativo,
  PerfilSecretaria, PerfilCoordenador, PerfilProfessor, PerfilEncarregado, PerfilAluno, PerfilSemAcesso,
} from './perfis.js';

Perfil.registar([
  PerfilAdminPlataforma, PerfilDirector, PerfilSubdirectorPedagogico, PerfilSubdirectorAdministrativo,
  PerfilSecretaria, PerfilCoordenador, PerfilProfessor, PerfilEncarregado, PerfilAluno,
], PerfilSemAcesso);

export { Perfil };
export * from './perfis.js';
export { Utilizador } from './Utilizador.js';
export { ACCOES, ehAccao } from './accoes.js';
