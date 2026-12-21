/**
 * Perfis da escola e os grupos da direcção. São regras do negócio (quem decide o quê), por isso vivem no
 * domínio; middleware/autorizacao.js reexporta-os para as rotas e os serviços.
 */
export const SUBDIRECTOR_PEDAGOGICO = 'subdirector_pedagogico';
export const SUBDIRECTOR_ADMINISTRATIVO = 'subdirector_administrativo';
export const PERFIS_ESCOLA = ['director', SUBDIRECTOR_PEDAGOGICO, SUBDIRECTOR_ADMINISTRATIVO, 'secretaria', 'coordenador', 'professor'];
export const GESTAO = ['director', 'secretaria'];
/** Direcção pedagógica: o director e o subdirector pedagógico (notas, pautas, turmas, plano de estudos). */
export const PEDAGOGICA = ['director', SUBDIRECTOR_PEDAGOGICO];
/** Direcção administrativa: o director e o subdirector administrativo (matrículas, propinas, documentos). */
export const ADMINISTRATIVA = ['director', SUBDIRECTOR_ADMINISTRATIVO];
export const ehPedagogica = (u) => PEDAGOGICA.includes(u.perfil);
export const ehAdministrativa = (u) => ADMINISTRATIVA.includes(u.perfil);
