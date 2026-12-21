import { Perfil } from '../../dominio/utilizadores/index.js';

/**
 * Dados da sessão enviados ao front-end (UtilizadorSessao). `permissoes` e `painel` vêm do perfil
 * (Fase 2, F2.5): o front-end usa-os no menu e nas guardas das rotas; o servidor continua a verificar tudo.
 */
export function sessao(u) {
  const perfil = Perfil.de(u);
  return {
    id: u.id, nome: u.nome, email: u.email, telefone: u.telefone ?? null, perfil: u.perfil,
    nomeUtilizador: u.nomeUtilizador ?? null, senhaGerida: Boolean(u.senhaGerida),
    // Só um email confirmado serve para recuperar a palavra-passe
    emailConfirmado: Boolean(u.emailConfirmado),
    escola: u.escola ? { id: u.escola.id, nome: u.escola.nome } : null,
    trocarPalavraPasse: u.trocarPalavraPasse, turmasDirigidas: u.turmasDirigidas, professorId: u.professorId ?? null,
    permissoes: perfil.permissoes(), painel: perfil.painel(),
  };
}
