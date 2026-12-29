/**
 * Quem repôs uma cópia da base de dados di-lo aqui, antes de a API voltar a abrir. Fecha a emissão de todas as escolas com séries,
 * porque os números que saíram depois da cópia perderam-se e iam repetir-se. O enviador trata do resto (envio/ConfirmarReposicao.js).
 */
export class RegistarReposicao {
  #escolas;
  #abrir;
  #agora;

  /**
   * @param {{ escolas: () => Promise<{ id: string, codigo: string }[]>, abrir: (escolaId: string, dados: any) => Promise<{ ordem: number }>, agora?: () => Date }} dependencias
   */
  constructor({ escolas, abrir, agora = () => new Date() }) {
    this.#escolas = escolas;
    this.#abrir = abrir;
    this.#agora = agora;
  }

  /**
   * @param {{ copiaDe: string, jaHouve?: number }} dados copiaDe: o momento da cópia, com o fuso; jaHouve: quantas reposições já se
   *   fizeram, contadas fora da base (a própria cópia pode não trazer as anteriores)
   * @returns {Promise<{ codigo: string, ordem: number }[]>}
   */
  async executar({ copiaDe, jaHouve = 0 }) {
    const momento = /[Zz]$|[+-]\d\d:\d\d$/.test(copiaDe ?? '') ? new Date(copiaDe) : null;
    if (!momento || Number.isNaN(momento.getTime())) throw new TypeError('indique o dia e a hora da cópia com o fuso, por exemplo 2026-12-28T02:15:00+01:00');
    if (momento > this.#agora()) throw new TypeError('a cópia não pode ser do futuro');
    const feitas = [];
    for (const { id, codigo } of await this.#escolas()) {
      feitas.push({ codigo, ordem: (await this.#abrir(id, { copiaDe: momento, causa: 'registada', ordem: jaHouve + 1 })).ordem });
    }
    return feitas;
  }
}
