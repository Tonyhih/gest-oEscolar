import { normalizarTelefone } from '../partilhado/telefone.js';

/**
 * Bloqueio por conta, RF05 (Fase 3, domínio): além do limite por IP, ao fim de MAX_FALHAS tentativas falhadas em
 * JANELA_MINUTOS com o mesmo identificador, a entrada com esse identificador fica bloqueada durante JANELA_MINUTOS,
 * venha de onde vier. Conta igualmente para identificadores sem conta, para não revelar quais existem. O login, a
 * activação e a recuperação somam no mesmo contador. Responsabilidade única: as regras; quem conta é o repositório.
 */
export const MAX_FALHAS = 10;
export const JANELA_MINUTOS = 15;

export const BloqueioEntrada = {
  /** O identificador sempre na mesma forma: email em minúsculas, telemóvel normalizado, n.º de processo só A-Z e 0-9. */
  identificador(tipo, valor) {
    const v = String(valor ?? '').trim();
    const normal = tipo === 'email' ? v.toLowerCase()
      : tipo === 'telefone' ? normalizarTelefone(v)
        : v.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return `${tipo}:${normal}`;
  },

  /** À MAX_FALHAS.ª falha dentro da janela, bloqueia. */
  deveBloquear(falhas) { return falhas >= MAX_FALHAS; },

  mensagemBloqueado() {
    return `Demasiadas tentativas falhadas. Por segurança, espere ${JANELA_MINUTOS} minutos antes de tentar de novo.`;
  },
};
