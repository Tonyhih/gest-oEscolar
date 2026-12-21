/**
 * Erros do domínio. O domínio diz que regra falhou; não sabe nada de HTTP. Quem traduz para a resposta
 * (código HTTP e JSON) é o `tratarErros` em middleware/erros.js.
 *
 * Cada erro tem a mensagem para o utilizador, um código estável para o front-end e, se for preciso,
 * detalhes (por exemplo, as células de uma grelha de notas que estão fora da escala).
 */
export class ErroDominio extends Error {
  /** O código estável de cada subclasse (REGRA, CONFLITO...). @type {string|undefined} */
  static CODIGO;

  /**
   * @param {string} mensagem
   * @param {{ codigo?: string, detalhes?: Array }} [opcoes]
   */
  constructor(mensagem, { codigo, detalhes } = {}) {
    super(mensagem);
    this.name = new.target.name;
    this.codigo = codigo ?? new.target.CODIGO;
    if (detalhes !== undefined) this.detalhes = detalhes;
  }
}

/** Uma regra de negócio não deixa fazer a operação (por exemplo, a matrícula não está activa). */
export class RegraViolada extends ErroDominio { static CODIGO = 'REGRA'; }

/** O estado actual não permite a operação (por exemplo, a cobrança já foi paga, a turma está cheia). */
export class Conflito extends ErroDominio { static CODIGO = 'CONFLITO'; }

/**
 * Os dados mudaram desde que a pessoa os abriu (por exemplo, outra pessoa gravou a mesma grelha de notas):
 * gravar por cima apagaria a alteração da outra pessoa sem ninguém saber.
 */
export class ConflitoDeVersao extends Conflito { static CODIGO = 'CONFLITO_VERSAO'; }

/** O utilizador não pode fazer a operação com o seu perfil. */
export class SemPermissao extends ErroDominio { static CODIGO = 'PROIBIDO'; }

/** Um registo pedido não existe. */
export class NaoEncontrado extends ErroDominio { static CODIGO = 'NAO_ENCONTRADO'; }

// Atalhos com os mesmos nomes e as mesmas mensagens por omissão de middleware/erros.js
export const regra = (m) => new RegraViolada(m);
export const conflito = (m) => new Conflito(m);
export const proibido = (m = 'Não tem permissão para esta operação.') => new SemPermissao(m);
export const naoEncontrado = (o = 'Registo') => new NaoEncontrado(`${o} não encontrado.`);
