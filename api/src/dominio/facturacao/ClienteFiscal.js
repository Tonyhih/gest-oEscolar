import { regra } from '../partilhado/erros.js';
import { Nif } from './Nif.js';

/**
 * A quem se factura, copiado para o documento. O NIF só é obrigatório para quem compra como empresa ou profissional:
 * sem ele é consumidor final, e quem fala com a AGT é que põe o NIF genérico. Value Object imutável.
 */
export class ClienteFiscal {
  #nome;
  #morada;
  #nif;

  /** @param {{ nome: string, morada?: string|null, nif?: string|null }} dados */
  constructor({ nome, morada = null, nif = null }) {
    const limpo = String(nome ?? '').trim();
    if (!limpo) throw regra('Falta o nome de quem recebe a factura.');
    if (limpo.length > 200) throw regra('O nome de quem recebe a factura tem mais de 200 caracteres.');
    this.#nome = limpo;
    this.#morada = String(morada ?? '').trim() || null;
    this.#nif = nif ? Nif.de(nif).valor : null;
    Object.freeze(this);
  }

  get nome() { return this.#nome; }
  get morada() { return this.#morada; }
  get nif() { return this.#nif; }
  get consumidorFinal() { return this.#nif === null; }

  /** O mesmo cliente noutro documento: pelo NIF e, sem ele, pelo nome (a morada pode ter mudado). */
  mesmoQue(outro) { return this.#nif || outro.nif ? this.#nif === outro.nif : this.#nome === outro.nome; }
}
