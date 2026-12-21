// Bloqueio por conta nas entradas, RF05 (Fase 3): o login, a activação, a recuperação e o acesso restrito usam
// estas funções sobre a ligação ou o cliente que já têm. As regras estão no domínio (BloqueioEntrada) e o SQL no
// repositório (ConsultasTentativas); aqui fica a orquestração e o erro HTTP 429.
import { createHash } from 'node:crypto';
import { ErroAplicacao } from '../../middleware/erros.js';
import { BloqueioEntrada, MAX_FALHAS, JANELA_MINUTOS } from '../../dominio/autenticacao/BloqueioEntrada.js';
import { ConsultasTentativas } from '../../repositorios/RepositorioTentativas.js';

export { MAX_FALHAS, JANELA_MINUTOS };

/** Chave do contador: email, telemóvel ou n.º de processo, sempre na mesma forma, em resumo (sem o identificador). */
export function chaveEntrada(tipo, valor) {
  return createHash('sha256').update(BloqueioEntrada.identificador(tipo, valor)).digest('hex');
}

export const ERRO_BLOQUEADO = () => new ErroAplicacao(BloqueioEntrada.mensagemBloqueado(), 429, 'BLOQUEADO');

/**
 * O contador de tentativas de uma ligação. Dependências pelo construtor: consultas (ConsultasTentativas) e
 * aleatorio (para a limpeza ocasional). Responsabilidade única; inversão de dependências: sem SQL nem Express.
 */
export class BloqueioPorConta {
  constructor({ consultas, aleatorio = Math.random }) {
    Object.assign(this, { consultas, aleatorio });
  }

  /** Recusa logo, sem verificar a palavra-passe nem o código, se o identificador estiver bloqueado. */
  async exigirNaoBloqueado(chaves) {
    if (await this.consultas.algumaBloqueada(chaves)) throw ERRO_BLOQUEADO();
  }

  /** Mais uma falha; à MAX_FALHAS.ª dentro da janela, bloqueia (e devolve true). */
  async registarFalha(chave) {
    const falhas = await this.consultas.somarFalha(chave, JANELA_MINUTOS);
    const bloqueou = BloqueioEntrada.deveBloquear(falhas);
    if (bloqueou) await this.consultas.bloquear(chave, JANELA_MINUTOS);
    // Limpeza ocasional das linhas antigas
    if (this.aleatorio() < 0.02) await this.consultas.limparAntigas();
    return bloqueou;
  }

  /** Entrada certa: o contador volta a zero. */
  limparFalhas(chaves) { return this.consultas.limpar(chaves); }

  /**
   * Corre uma tentativa de entrada com o bloqueio por identificador: recusa se estiver bloqueado; regista a falha
   * se `tentativa` lançar um erro 400/401; limpa no êxito.
   */
  async comBloqueio(chave, tentativa) {
    try {
      await this.exigirNaoBloqueado([chave]);
      let r;
      try {
        r = await tentativa();
      } catch (erro) {
        if (erro instanceof ErroAplicacao && (erro.estado === 400 || erro.estado === 401)) erro.bloqueou = await this.registarFalha(chave);
        throw erro;
      }
      await this.limparFalhas([chave]);
      return r;
    } catch (erro) {
      // Para o registo de eventos de segurança: o início do resumo, nunca o identificador
      if (erro instanceof ErroAplicacao) erro.chaveEntrada = chave.slice(0, 12);
      throw erro;
    }
  }
}

const sobre = (bd) => new BloqueioPorConta({ consultas: ConsultasTentativas.de(bd) });

// As funções de sempre, sobre a ligação ou o cliente de quem chama
export const exigirNaoBloqueado = (bd, chaves) => sobre(bd).exigirNaoBloqueado(chaves);
export const registarFalha = (bd, chave) => sobre(bd).registarFalha(chave);
export const limparFalhas = (bd, chaves) => sobre(bd).limparFalhas(chaves);
export const comBloqueio = (bd, chave, tentativa) => sobre(bd).comBloqueio(chave, tentativa);
