/**
 * A verificação diária: confere as facturas de todas as escolas, uma de cada vez. Uma escola que falhe (a base em baixo, por
 * exemplo) não impede as outras; fica no resultado, porque não ter verificado não é o mesmo que estar tudo bem.
 */
export class VerificarTodasAsEscolas {
  #escolas;
  #verificar;

  /** @param {{ escolas: () => Promise<{ id: string, codigo: string }[]>, verificar: (escolaId: string) => Promise<any> }} dependencias */
  constructor({ escolas, verificar }) {
    this.#escolas = escolas;
    this.#verificar = verificar;
  }

  /** @returns {Promise<{ codigo: string, integra?: boolean, documentos?: number, problemas?: any[], erro?: Error }[]>} */
  async executar() {
    const resultados = [];
    for (const { id, codigo } of await this.#escolas()) {
      try {
        resultados.push({ codigo, ...await this.#verificar(id) });
      } catch (erro) {
        resultados.push({ codigo, erro });
      }
    }
    return resultados;
  }
}
