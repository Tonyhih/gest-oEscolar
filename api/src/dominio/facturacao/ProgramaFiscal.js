/** A versão do módulo de facturação, não a do PJschool: é a que a AGT certifica, e só muda com a facturação. */
const VERSAO = '1.0';

/** O programa que factura, tal como está registado na AGT. Value Object imutável. */
export class ProgramaFiscal {
  static get VERSAO() { return VERSAO; }

  #nome;
  #validacao;
  #versaoAssinatura;

  /**
   * @param {{ nome: string, validacao: string, versaoAssinatura?: number|null }} dados
   *   validacao: o número que a AGT deu ao programa; versaoAssinatura: qual das chaves do produtor assina, se a AGT o pedir
   */
  constructor({ nome, validacao, versaoAssinatura = null }) {
    if (!nome || !validacao) throw new TypeError('O programa de facturação precisa do nome e do número de validação da AGT.');
    if (versaoAssinatura !== null && !(Number.isInteger(versaoAssinatura) && versaoAssinatura > 0)) throw new TypeError('Versão da assinatura inválida.');
    this.#nome = nome;
    this.#validacao = validacao;
    this.#versaoAssinatura = versaoAssinatura;
    Object.freeze(this);
  }

  get nome() { return this.#nome; }
  get versao() { return VERSAO; }
  get validacao() { return this.#validacao; }
  get versaoAssinatura() { return this.#versaoAssinatura; }
}
