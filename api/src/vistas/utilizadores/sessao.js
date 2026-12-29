import { Perfil } from '../../dominio/utilizadores/index.js';

/**
 * Dados da sessão enviados ao front-end (UtilizadorSessao). `permissoes` e `painel` vêm do perfil
 * (Fase 2, F2.5): o front-end usa-os no menu e nas guardas das rotas; o servidor continua a verificar tudo.
 */
export function sessao(u) {
  const perfil = Perfil.de(u);
  // A facturação só existe nas escolas com o interruptor ligado (RF122): nas outras a sessão é a de sempre
  const facturacao = Boolean(u.escola?.facturacao);
  const painel = perfil.painel();
  return {
    id: u.id, nome: u.nome, email: u.email, telefone: u.telefone ?? null, perfil: u.perfil,
    nomeUtilizador: u.nomeUtilizador ?? null,
    // Ninguém é obrigado a trocar a palavra-passe ao entrar, e todos a podem mudar no perfil. Os dois campos ficam
    // sempre a falso para as aplicações instaladas antes disto, que ainda os lêem (AGENTS.md, secção 12)
    trocarPalavraPasse: false, senhaGerida: false,
    // Só um email confirmado serve para recuperar a palavra-passe
    emailConfirmado: Boolean(u.emailConfirmado),
    escola: u.escola ? { id: u.escola.id, nome: u.escola.nome, ...(facturacao ? { facturacao } : {}) } : null,
    turmasDirigidas: u.turmasDirigidas, professorId: u.professorId ?? null,
    permissoes: perfil.permissoes().filter((a) => facturacao || a !== 'facturacao.gerir'),
    painel: facturacao && perfil.pode('facturacao.gerir') ? { ...painel, paginas: [...painel.paginas, 'facturacao'] } : painel,
  };
}
