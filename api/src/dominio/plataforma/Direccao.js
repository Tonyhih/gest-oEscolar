import { conflito, regra } from '../partilhado/erros.js';

/** Funções da equipa que podem passar a director (e que o director anterior pode ficar a ter). */
export const PERFIS_EQUIPA = Object.freeze(['subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']);

/**
 * A direcção de uma escola vista pelo administrador da plataforma (Fase 3, saiu de services/plataforma.js):
 * criar o director, escolher quem passa a director, a quem se redefine a palavra-passe. Sem SQL nem HTTP.
 */
export class Direccao {
  /** Uma escola tem no máximo um director activo criado pela plataforma. */
  static exigirSemDirector(directoresActivos) {
    if (directoresActivos.length) throw conflito('A escola já tem um director activo.');
  }

  /** A pessoa escolhida para director ainda não o é. */
  static exigirNovoDirector(directoresActivos, utilizadorId) {
    if (directoresActivos.some((a) => a.id === utilizadorId)) throw regra('Essa pessoa já é a directora ou o director da escola.');
  }

  /**
   * O director activo a quem se redefine a palavra-passe: o indicado, ou o único que houver.
   * @param {{ id: string }[]} directores
   */
  static alvoDaRedefinicao(directores, utilizadorId) {
    if (!directores.length) throw regra('Esta escola não tem director activo. Use «Director» para criar a conta.');
    if (utilizadorId) {
      const alvo = directores.find((d) => d.id === utilizadorId);
      if (!alvo) throw regra('Essa pessoa não é a directora ou o director activo desta escola.');
      return alvo;
    }
    if (directores.length > 1) throw regra('A escola tem mais de um director activo: escolha qual.');
    return directores[0];
  }

  static exigirPedidoSeObrigatorio(temPedido, obrigatorio) {
    if (!temPedido && obrigatorio) {
      throw regra('Anexe o pedido assinado e carimbado pelo director: está definido como obrigatório em «Acesso restrito».');
    }
  }
}
