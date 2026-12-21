/**
 * «Acesso restrito» do administrador da plataforma (Fase 3, domínio): a redefinição da palavra-passe dos
 * directores só abre depois de o administrador confirmar outra vez a sua palavra-passe. Confirmada, a sessão
 * (o jti do token) fica com o acesso aberto durante MINUTOS_ABERTO. Responsabilidade única: as regras do estado.
 */
export const MINUTOS_ABERTO = 15;

export const AcessoRestrito = {
  /** O estado da sessão a partir da linha gravada (null se não está aberto). */
  estado(linha) { return { aberto: Boolean(linha), ate: linha?.ate ?? null }; },

  /** Só uma sessão com jti (tokens recentes) pode abrir o acesso restrito. */
  podeAbrir(sessao) { return Boolean(sessao?.jti); },

  fechado() { return { aberto: false }; },
};
