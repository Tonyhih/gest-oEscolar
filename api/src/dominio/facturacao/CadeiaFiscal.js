import { ConteudoFiscal } from './ConteudoFiscal.js';

/**
 * @typedef {{ tipo: 'alterado'|'ligacao'|'refeito'|'assinatura'|'em_falta'|'a_mais', serie: string, de: number, ate: number }} ProblemaFiscal
 *   alterado: o conteúdo já não dá o resumo com que foi fechado;
 *   ligacao: não continua o documento que tem antes, que foi trocado;
 *   refeito: está certo por dentro, mas não é o que a última verificação viu;
 *   assinatura: a assinatura não foi feita com a chave da escola, ou é de outro conteúdo;
 *   em_falta: números dados pela série sem documento;
 *   a_mais: um documento com um número que a série não deu.
 */

/**
 * Confere os documentos de uma série, do primeiro ao último, contra os resumos com que foram fechados. Recebe-os por
 * ordem e aos poucos (conferir), para uma série com muitos milhares não ter de caber na memória, e no fim (terminar) diz
 * o que encontrou. Não sabe reparar nada: só aponta.
 */
export class CadeiaFiscal {
  #serie;
  #resumir;
  #assinaturaConfere;
  #ponta;
  #esperado;
  #anterior = null;
  #seguidos = true;
  #documentos = 0;
  /** @type {{ sequencia: number, resumo: string }|null} */
  #ultimo = null;
  /** @type {ProblemaFiscal[]} */
  #problemas = [];

  /**
   * @param {{ codigo: string, primeiro: number, proximo: number }} serie
   * @param {{ resumir: (texto: string) => string, assinaturaConfere?: (documento: any) => boolean, ponta?: { sequencia: number, resumo: string }|null }} opcoes
   *   resumir: o SHA-256 do texto; assinaturaConfere: se a assinatura é do conteúdo que o documento tem; ponta: até onde e com que resumo a última verificação sem problemas viu esta série
   */
  constructor(serie, { resumir, assinaturaConfere = () => true, ponta = null }) {
    this.#serie = serie;
    this.#resumir = resumir;
    this.#assinaturaConfere = assinaturaConfere;
    this.#ponta = ponta;
    this.#esperado = serie.primeiro;
  }

  /** O resumo com que se fecha um documento. */
  static resumoDe(documento, anterior, resumir) { return resumir(ConteudoFiscal.texto(documento, anterior)); }

  /** @param {any} documento em texto (ConteudoFiscal), com as linhas, o resumo, o resumo_anterior e, se já foi assinado, a assinatura */
  conferir(documento) {
    const n = Number(documento.sequencia);
    this.#documentos += 1;
    if (n < this.#esperado || n >= this.#serie.proximo) this.#apontar('a_mais', n);
    if (n > this.#esperado) {
      if (this.#esperado < this.#serie.proximo) this.#apontar('em_falta', this.#esperado, Math.min(n, this.#serie.proximo) - 1);
      this.#seguidos = false; // já se disse que falta um: não se acusa também o seguinte de não o continuar
    }
    if (CadeiaFiscal.resumoDe(documento, documento.resumo_anterior, this.#resumir) !== documento.resumo) this.#apontar('alterado', n);
    else if (this.#seguidos && documento.resumo_anterior !== this.#anterior) this.#apontar('ligacao', n);
    else if (this.#ponta?.sequencia === n && this.#ponta.resumo !== documento.resumo) this.#apontar('refeito', n);
    else if (documento.assinatura && !this.#assinaturaConfere(documento)) this.#apontar('assinatura', n);
    this.#anterior = documento.resumo;
    this.#seguidos = true;
    this.#esperado = Math.max(this.#esperado, n + 1);
    this.#ultimo = { sequencia: n, resumo: documento.resumo };
  }

  /** @returns {{ documentos: number, problemas: ProblemaFiscal[], ultimo: { sequencia: number, resumo: string }|null }} */
  terminar() {
    // A última verificação pode ter visto mais do que a série agora diz ter dado
    const ultimoDado = Math.max(this.#serie.proximo - 1, this.#ponta?.sequencia ?? 0);
    if (this.#esperado <= ultimoDado) this.#apontar('em_falta', this.#esperado, ultimoDado);
    return { documentos: this.#documentos, problemas: this.#problemas, ultimo: this.#ultimo };
  }

  #apontar(tipo, de, ate = de) { this.#problemas.push({ tipo, serie: this.#serie.codigo, de, ate }); }
}
