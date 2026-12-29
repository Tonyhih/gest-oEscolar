import { abrirChave } from './abrirChave.js';

/** Mais do que a ligação à AGT pode demorar nas duas perguntas de um envio (30 s cada). */
const RESERVA_SEGUNDOS = 120;

/**
 * Pega num envio e dá-lhe o passo seguinte: entrega-o ou pergunta o resultado. Primeiro reserva-o; depois fala com a AGT, sem
 * nenhuma transacção aberta; no fim regista a resposta (RegistarResposta).
 *
 * Se cair a meio, nada se perde: a reserva passa e outro repete o mesmo pedido, que a AGT reconhece.
 */
export class TratarEnvio {
  #repositorio;
  #ligacoes;
  #cofre;
  #registar;
  #pausar;

  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioEnviosFiscais.js').RepositorioEnviosFiscais, ligacoes: Map<string, any>, cofre: any,
   *   registar: import('./RegistarResposta.js').RegistarResposta, pausar: () => Promise<void> }} dependencias
   *   ligacoes: a LigacaoAgt de cada ambiente; pausar: devolve a ligação à base enquanto se espera pela AGT
   */
  constructor({ repositorio, ligacoes, cofre, registar, pausar }) {
    this.#repositorio = repositorio;
    this.#ligacoes = ligacoes;
    this.#cofre = cofre;
    this.#registar = registar;
    this.#pausar = pausar;
  }

  /**
   * @param {string} escolaId
   * @param {string} envioId
   * @returns {Promise<{ estado: string, avisos: string[] }|null>} null se outro já o tinha, ou se lho tiraram a meio
   */
  async executar(escolaId, envioId) {
    const envio = await this.#repositorio.consultas.reservar(envioId, escolaId, RESERVA_SEGUNDOS);
    if (!envio) return null;
    if (envio.estado === 'por_entregar') {
      // Nunca saiu daqui e a escola trocou de chave: escusa de ir com a assinatura antiga
      if (envio.entregas === 1 && !(await this.#aindaVale(envio, escolaId))) return this.#registar.executar(escolaId, envio, { tipo: 'chave_trocada' });
      await this.#pausar();
      return this.#registar.executar(escolaId, envio, await this.#ligacoes.get(envio.ambiente).entregar(envio.corpo));
    }
    return this.#registar.executar(escolaId, envio, await this.#perguntar(escolaId, envio));
  }

  async #aindaVale(envio, escolaId) {
    return (await this.#repositorio.chaves.emVigor(escolaId, envio))?.id === envio.chave_id;
  }

  async #perguntar(escolaId, envio) {
    const { chaves } = this.#repositorio;
    // A pergunta assina-se com a chave de agora, mesmo que os documentos tenham ido com a anterior
    const emVigor = await chaves.emVigor(escolaId, envio);
    const chave = abrirChave(this.#cofre, await chaves.chave(emVigor?.id ?? envio.chave_id, escolaId), escolaId);
    await this.#pausar();
    const ligacao = this.#ligacoes.get(envio.ambiente);
    const resposta = await ligacao.consultar({ nif: envio.nif, referencia: envio.referencia, chave });
    if (resposta.tipo !== 'resultado' || !resposta.documentos.some((d) => d.resultado === 'repetido')) return resposta;

    // «Já registado»: o que vale é o que a AGT decidiu no pedido em que o documento entrou
    const original = resposta.referenciaOriginal && resposta.referenciaOriginal !== envio.referencia
      ? await ligacao.consultar({ nif: envio.nif, referencia: resposta.referenciaOriginal, chave }) : null;
    const decididos = new Map(original?.tipo === 'resultado' ? original.documentos.map((d) => [d.numero, d]) : []);
    return { ...resposta, documentos: resposta.documentos.map((d) => (d.resultado === 'repetido' ? decididos.get(d.numero) ?? d : d)) };
  }
}
