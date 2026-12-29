/**
 * Um edifício da escola onde se presta o serviço, com o código que tem na AGT. Não se apaga: deixa de estar activo,
 * porque as séries e as facturas dele têm de continuar a poder ser lidas.
 */
export class Estabelecimento {
  #nome;
  #morada;
  #codigoAgt;
  #activo;

  /** @param {{ nome: string, morada: string, codigoAgt?: string|null, activo?: boolean }} dados */
  constructor({ nome, morada, codigoAgt = null, activo = true }) {
    this.#nome = nome;
    this.#morada = morada;
    this.#codigoAgt = codigoAgt || null;
    this.#activo = activo;
  }

  static daLinha(linha) {
    return new Estabelecimento({ nome: linha.nome, morada: linha.morada, codigoAgt: linha.codigo_agt, activo: linha.activo });
  }

  get nome() { return this.#nome; }
  get codigoAgt() { return this.#codigoAgt; }
  get activo() { return this.#activo; }

  /** Pode ter séries e facturas: está activo e tem o código da AGT. */
  get prontoParaFacturar() { return this.#activo && this.#codigoAgt !== null; }

  /** Muda só o que vem; um código vazio ('') apaga-o. */
  alterar({ nome, morada, codigoAgt, activo }) {
    if (nome !== undefined) this.#nome = nome;
    if (morada !== undefined) this.#morada = morada;
    if (codigoAgt !== undefined) this.#codigoAgt = codigoAgt || null;
    if (activo !== undefined) this.#activo = activo;
  }

  paraLinha() { return { nome: this.#nome, morada: this.#morada, codigo_agt: this.#codigoAgt, activo: this.#activo }; }
}
