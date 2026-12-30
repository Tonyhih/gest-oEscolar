import { EstadoComunicado } from './EstadoComunicado.js';
import { naoEncontrado, regra } from '../partilhado/erros.js';

/**
 * Comunicado livre (domínio, AGENTS.md §3 a §8). Responsabilidade única: as regras de um comunicado — existe,
 * que transições de estado são válidas e que destinos são aceitáveis. Quem lê e grava é o repositório; quem
 * decide quem pode é o perfil (comunicados.gerir). Sem SQL, sem HTTP.
 */
export const Comunicado = {
  /** O comunicado tem de existir (na escola do pedido; a RLS garante a escola). */
  existe(c) { if (!c) throw naoEncontrado('Comunicado'); },

  /** O estado gravado, como objecto do padrão State. */
  estado(c) { return EstadoComunicado.de(c.estado); },

  /** Publicar: só a partir do rascunho. Devolve o valor do novo estado. */
  publicar(c) { return this.estado(c).publicar().valor; },

  /** Arquivar: a partir do rascunho ou do publicado. Devolve o valor do novo estado. */
  arquivar(c) { return this.estado(c).arquivar().valor; },

  /** Editar: só enquanto não está arquivado. */
  exigirEditavel(c) {
    if (!this.estado(c).editavel) throw regra('Um comunicado arquivado já não se pode alterar.');
  },

  /** Os destinos que chegaram no pedido têm de existir na escola (turmas e níveis conhecidos). */
  exigirDestinosValidos({ turmasEmFalta = [], niveisEmFalta = [] } = {}) {
    if (turmasEmFalta.length) throw regra('Há turmas no destino que não são desta escola.');
    if (niveisEmFalta.length) throw regra('Há níveis (classes) no destino que não são desta escola.');
  },
};
