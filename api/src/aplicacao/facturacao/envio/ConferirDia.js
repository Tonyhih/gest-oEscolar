import { Conferencia } from '../../../dominio/facturacao/index.js';
import { chaveDeHoje } from './abrirChave.js';

/**
 * Compara as facturas de um dia com a lista que a AGT tem dele (Conferencia) e guarda as diferenças, que aparecem ao director.
 *
 * Se a AGT tiver um número que nós ainda íamos dar, repôs-se uma cópia da base sem o dizer, ou alguém emite por fora na mesma
 * série: a emissão fecha-se logo, como numa reposição, antes de sair um número repetido.
 */
export class ConferirDia {
  #repositorio;
  #ligacoes;
  #meios;
  #pausar;
  #facturasDaEscola;

  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioConferenciaFiscal.js').RepositorioConferenciaFiscal, ligacoes: Map<string, any>, cofre: any,
   *   gerarChave: () => Promise<any>, pausar: () => Promise<void>,
   *   facturasDaEscola: (escolaId: string, onde: { nif: string, ambiente: string }, facturas: any[]) => Promise<any[]> }} dependencias
   *   facturasDaEscola: tira de uma lista da AGT as de outras escolas com o mesmo NIF
   */
  constructor({ repositorio, ligacoes, cofre, gerarChave, pausar, facturasDaEscola }) {
    this.#repositorio = repositorio;
    this.#ligacoes = ligacoes;
    this.#meios = { cofre, gerarChave };
    this.#pausar = pausar;
    this.#facturasDaEscola = facturasDaEscola;
  }

  /**
   * @param {string} escolaId
   * @param {{ nif: string, ambiente: string, dia: string, volta: number }} pedido
   * @returns {Promise<{ novas: number, fechou: boolean }>} novas: as diferenças que ainda não se conheciam
   */
  async executar(escolaId, { nif, ambiente, dia, volta }) {
    const chave = await chaveDeHoje(this.#repositorio.chaves, this.#meios, escolaId, { nif, ambiente });
    if (!chave) throw new Error('falta a chave da AGT');
    await this.#pausar();
    const r = await this.#ligacoes.get(ambiente).facturasEntre({ nif, de: dia, ate: dia, chave });
    if (r.tipo !== 'facturas') throw new Error(r.tipo === 'recusado' ? `a AGT recusou a lista das facturas: ${r.erros.map((e) => e.codigo).join(', ')}` : r.falha);
    const naAgt = await this.#facturasDaEscola(escolaId, { nif, ambiente }, r.facturas);

    return this.#repositorio.emTransaccao(async ({ conferencia, reposicoes, facturacao }) => {
      const onde = { nif, ambiente, dia };
      await facturacao.comunicacao.respondeu(escolaId, onde);
      const aqui = await conferencia.doDia(escolaId, onde);
      const diferencas = Conferencia.comparar({ aqui, naAgt });
      const novas = await conferencia.guardarDiferencas(escolaId, onde, diferencas);
      await conferencia.registar(escolaId, { ...onde, volta, naAgt: naAgt.length, aqui: aqui.length, diferencas: diferencas.length });
      const fechou = await this.#numerosPorDar(conferencia, escolaId, onde, diferencas);
      if (fechou) await reposicoes.abrir(escolaId, { copiaDe: `${dia}T00:00:00+01:00`, causa: 'descoberta' });
      return { novas, fechou };
    });
  }

  /** Se a AGT já tem algum número que ainda vamos dar. */
  async #numerosPorDar(conferencia, escolaId, onde, diferencas) {
    const numeros = diferencas.filter((d) => d.tipo === 'so_na_agt').map((d) => d.numero.split(' ').at(-1).split('/'));
    if (!numeros.length) return false;
    const proximos = new Map((await conferencia.proximos(escolaId, onde, [...new Set(numeros.map(([codigo]) => codigo))])).map((s) => [s.codigo, s.proximo]));
    return numeros.some(([codigo, n]) => Number(n) >= (proximos.get(codigo) ?? Infinity));
  }
}
