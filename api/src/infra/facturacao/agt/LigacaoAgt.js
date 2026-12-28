import { randomUUID } from 'node:crypto';
import { MAXIMO_POR_ENVIO, camposDaConsulta, camposDaListaDeFacturas, camposDaListaDeSeries, camposDaSerie, pedidoDeEstado, pedidoDeListaDeFacturas, pedidoDeListaDeSeries,
  pedidoDeRegisto, pedidoDeSerie } from './mensagensAgt.js';
import { AINDA_NAO, JA_REGISTADO, PEDIDOS_A_MAIS, erroAgt } from './errosAgt.js';

/** Menos do que dura a reserva de um envio (TratarEnvio): quem desistiu de esperar ainda o tem reservado. */
const TEMPO_MAXIMO_MS = 30_000;
/** O maior número que se guarda. A AGT dá séries até 999999999999, muito mais do que uma escola gasta. */
const ULTIMO_MAXIMO = 2_147_483_647;
/** Páginas de uma lista: dá para dez mil facturas num pedido. Mais do que isso é a AGT a repetir a mesma. */
const PAGINAS_MAXIMO = 1000;
const COMPRADOR = { V: 'aceitou', R: 'recusou', N: 'nada' };
const RESULTADOS = { V: 'valido', P: 'valido_com_aviso', I: 'rejeitado' };

/**
 * @typedef {{ codigo: string, descricao: string, motivo: string|null, numero: string|null }} ErroAgt
 * @typedef {{ tipo: 'aceite', referencia: string } | { tipo: 'recusado', erros: ErroAgt[] } | { tipo: 'sem_resposta', falha: string }} RespostaDaEntrega
 * @typedef {{ numero: string, resultado: 'valido'|'valido_com_aviso'|'rejeitado'|'repetido', erros: ErroAgt[] }} DocumentoDecidido
 * @typedef {{ tipo: 'resultado', documentos: DocumentoDecidido[], referenciaOriginal: string|null } | { tipo: 'recusado', erros: ErroAgt[] }
 *   | { tipo: 'cancelado' } | { tipo: 'espera' } | { tipo: 'consulta_recusada', erros: ErroAgt[] } | { tipo: 'sem_resposta', falha: string }} RespostaDaConsulta
 * @typedef {{ codigo: string, tipo: string, ano: number, fechada: boolean, contingencia: boolean, ultimo: number|null }} SerieDaAgt ultimo: o último número que ela conhece
 * @typedef {{ tipo: 'recusado', erros: ErroAgt[] } | { tipo: 'sem_resposta', falha: string }} SemLista
 */

/**
 * A ligação à AGT (padrão Adapter): escreve os pedidos como ela os quer e diz o que ela respondeu em palavras nossas. O resto
 * do módulo não conhece os códigos nem os campos dela.
 *
 * Quem a herda só diz como se leva um pedido e se traz a resposta (pedir). Hoje só existe a simulada: a que fala com a AGT
 * por HTTP precisa de uma ordem do responsável e da conta de parceiro.
 *
 * Na dúvida não se adivinha: uma resposta que não se percebe é «sem resposta», e repete-se o mesmo pedido.
 */
export class LigacaoAgt {
  #programa;
  #assinador;
  #tempoMaximo;

  /**
   * @param {{ programa: Record<string, any>, assinador: import('../Assinador.js').Assinador, tempoMaximo?: number }} dependencias
   *   programa: o objecto softwareInfo, já assinado; tempoMaximo: em milissegundos
   */
  constructor({ programa, assinador, tempoMaximo = TEMPO_MAXIMO_MS }) {
    if (new.target === LigacaoAgt) throw new TypeError('LigacaoAgt é abstracta.');
    this.#programa = programa;
    this.#assinador = assinador;
    this.#tempoMaximo = tempoMaximo;
  }

  static get MAXIMO_POR_ENVIO() { return MAXIMO_POR_ENVIO; }

  /**
   * Leva um pedido e traz a resposta. Falha (rejeita) se não houver resposta.
   * @param {'registarFactura'|'obterEstado'|'solicitarSerie'|'listarSeries'|'listarFacturas'} _servico
   * @param {string} _corpo
   * @param {{ sinal: AbortSignal }} _opcoes
   * @returns {Promise<{ estado: number, corpo: string }>} o estado HTTP e o texto
   */
  async pedir(_servico, _corpo, _opcoes) { throw new TypeError(`${this.constructor.name} não diz como se faz um pedido.`); }

  /** O texto de um envio, para guardar antes de o entregar. */
  escrever({ submissao, nif, documentos, agora = new Date() }) {
    return pedidoDeRegisto(this.#programa, { submissao, nif, documentos, instante: agora.toISOString() });
  }

  /** @param {string} corpo o que escrever deu @returns {Promise<RespostaDaEntrega>} */
  async entregar(corpo) {
    const r = await this.#pedir('registarFactura', corpo);
    if (r.falha) return { tipo: 'sem_resposta', falha: r.falha };
    // Vem sempre que o pedido lá está, também quando se queixa de que é repetido
    const referencia = String(r.dados.requestID ?? '').trim();
    if (referencia) return { tipo: 'aceite', referencia };
    const erros = lista(r.dados.errorList).map(erroAgt);
    if (erros.some((e) => e.codigo === PEDIDOS_A_MAIS)) return { tipo: 'sem_resposta', falha: 'A AGT pediu para esperar (pedidos a mais).' };
    if (erros.length || r.estado === 400) return { tipo: 'recusado', erros: erros.length ? erros : [erroAgt({ idError: `HTTP ${r.estado}` })] };
    return { tipo: 'sem_resposta', falha: 'A AGT respondeu sem dizer se recebeu.' };
  }

  /**
   * Pergunta pelo resultado de um envio.
   * @param {{ nif: string, referencia: string, chave: import('../ChavePrivada.js').ChavePrivada }} dados chave: a da escola, que assina a pergunta
   * @returns {Promise<RespostaDaConsulta>}
   */
  async consultar({ nif, referencia, chave }) {
    const r = await this.#pedir('obterEstado', pedidoDeEstado(this.#programa, { submissao: randomUUID(), nif, referencia, instante: new Date().toISOString(),
      assinatura: this.#assinador.pedido(camposDaConsulta({ nif, referencia }), chave) }));
    if (r.falha) return { tipo: 'sem_resposta', falha: r.falha };
    if (r.estado !== 200) {
      const erros = [r.dados.errorEntry ?? [], r.dados.errorList ?? [], r.dados.requestErrorList ?? []].flat().map(erroAgt);
      if (erros.some((e) => e.codigo === PEDIDOS_A_MAIS || (r.estado === 422 && AINDA_NAO.has(e.codigo)))) return { tipo: 'espera' };
      return { tipo: 'consulta_recusada', erros: erros.length ? erros : [erroAgt({ errorCode: `HTTP ${r.estado}` })] };
    }
    const s = r.dados.statusResult ?? r.dados;
    const documentos = lista(s.documentStatusList).map(decidido);
    const erros = lista(s.requestErrorList).map(erroAgt);
    if (s.requestID !== undefined && String(s.requestID) !== referencia) return { tipo: 'sem_resposta', falha: 'A AGT respondeu sobre outro pedido.' };
    if (documentos.includes(null)) return { tipo: 'sem_resposta', falha: 'A AGT respondeu com um estado que não se conhece.' };
    switch (String(s.resultCode)) {
      case '7': case '8': return { tipo: 'espera' };
      case '9': return { tipo: 'cancelado' };
      case '0': case '1': case '2':
        // Recusou o pedido e nem chegou aos documentos
        if (!documentos.length && erros.length) return { tipo: 'recusado', erros };
        return { tipo: 'resultado', documentos, referenciaOriginal: s.successRequestID ? String(s.successRequestID) : null };
      default: return { tipo: 'sem_resposta', falha: 'A AGT respondeu com um resultado que não se conhece.' };
    }
  }

  // ------------------------------------------------------------------ Séries

  /**
   * Pede uma série. Repetir com a mesma submissão enquanto não houver resposta.
   * @param {{ submissao: string, nif: string, ano: number, tipo: string, estabelecimento: string, contingencia: boolean, chave: import('../ChavePrivada.js').ChavePrivada }} dados
   * @returns {Promise<{ tipo: 'concedida', codigo: string, primeiro: number, ultimo: number, resposta: any } | SemLista>} resposta: tal como veio
   */
  async pedirSerie({ submissao, chave, ...serie }) {
    const r = await this.#pedir('solicitarSerie', pedidoDeSerie(this.#programa, { submissao, ...serie, instante: new Date().toISOString(),
      assinatura: this.#assinador.pedido(camposDaSerie(serie), chave) }));
    const recusa = recusaDaLista(r);
    if (recusa) return recusa;
    const s = r.dados.seriesFEResult ?? {};
    const codigo = String(s.seriesCode ?? '').trim();
    const primeiro = Number(s.firstDocumentNo ?? 1);
    const ultimo = Math.min(Number(s.lastDocumentNo ?? s.authorizedQuantity), ULTIMO_MAXIMO);
    if (!/^[A-Za-z0-9]{3,60}$/.test(codigo) || !Number.isInteger(primeiro) || primeiro < 1 || !Number.isInteger(ultimo) || ultimo < primeiro) {
      return { tipo: 'sem_resposta', falha: 'A AGT respondeu ao pedido da série com dados que não se percebem.' };
    }
    return { tipo: 'concedida', codigo, primeiro, ultimo, resposta: r.dados };
  }

  /**
   * As séries que a AGT tem de um estabelecimento, com o último número que conhece de cada uma.
   * @param {{ nif: string, estabelecimento: string, chave: import('../ChavePrivada.js').ChavePrivada }} dados
   * @returns {Promise<{ tipo: 'series', series: SerieDaAgt[] } | SemLista>}
   */
  async listarSeries({ nif, estabelecimento, chave }) {
    const r = await this.#pedir('listarSeries', pedidoDeListaDeSeries(this.#programa, { submissao: randomUUID(), nif, estabelecimento, ano: null,
      instante: new Date().toISOString(), assinatura: this.#assinador.pedido(camposDaListaDeSeries({ nif }), chave) }));
    const recusa = recusaDaLista(r);
    if (recusa) return recusa;
    const lista = r.dados.seriesInfo ?? r.dados.seriresInfo ?? r.dados.seriesResult?.seriesInfo; // o exemplo dela tem uma gralha no nome
    if (!Array.isArray(lista)) return { tipo: 'sem_resposta', falha: 'A AGT respondeu sem a lista das séries.' };
    return { tipo: 'series', series: lista.map((s) => ({ codigo: String(s.seriesCode), tipo: String(s.documentType), ano: Number(s.seriesYear), fechada: s.seriesStatus === 'F',
      contingencia: s.seriesContingencyIndicator === 'C', ultimo: ultimoNumero(s.lastDocumentCreated) })) };
  }

  // ------------------------------------------------------------------ Facturas

  /**
   * As facturas e notas de crédito que a AGT tem de um período, pedidas página a página.
   * @param {{ nif: string, de: string, ate: string, chave: import('../ChavePrivada.js').ChavePrivada }} dados datas em aaaa-mm-dd
   * @returns {Promise<{ tipo: 'facturas', facturas: import('../../../dominio/facturacao/Conferencia.js').FacturaDaAgt[] } | SemLista>}
   */
  async facturasEntre({ nif, de, ate, chave }) {
    const facturas = new Map();
    for (let pagina = 0; pagina < PAGINAS_MAXIMO; pagina++) {
      const r = await this.#pedir('listarFacturas', pedidoDeListaDeFacturas(this.#programa, { submissao: randomUUID(), nif, de, ate, pagina,
        instante: new Date().toISOString(), assinatura: this.#assinador.pedido(camposDaListaDeFacturas({ nif, de, ate, pagina }), chave) }));
      const recusa = recusaDaLista(r);
      if (recusa) return recusa;
      const s = r.dados.documentListResult ?? r.dados;
      const total = Number(s.documentResultCount);
      const lida = lista(s.documentResultList).map(facturaDaLista);
      if (!Number.isInteger(total) || total < 0 || lida.includes(null)) return { tipo: 'sem_resposta', falha: 'A AGT respondeu com uma lista que não se percebe.' };
      const antes = facturas.size;
      for (const f of lida) facturas.set(f.numero, f);
      if (facturas.size >= total) return { tipo: 'facturas', facturas: [...facturas.values()] };
      if (facturas.size === antes) break; // disse que havia mais e não as deu
    }
    // Uma lista a meio faria julgar que faltam facturas na AGT
    return { tipo: 'sem_resposta', falha: 'A AGT não deu a lista das facturas até ao fim.' };
  }

  async #pedir(servico, corpo) {
    const sinal = AbortSignal.timeout(this.#tempoMaximo);
    let r;
    try {
      r = await Promise.race([this.pedir(servico, corpo, { sinal }), new Promise((_, falhar) => {
        sinal.addEventListener('abort', () => falhar(new Error('A AGT não respondeu a tempo.')), { once: true });
      })]);
    } catch (erro) {
      return { falha: String(erro?.message ?? erro).slice(0, 200) };
    }
    // 200, 400 e 422 são respostas da AGT ao pedido; o resto (429, 5xx, um proxy pelo caminho) é como não ter respondido
    if (![200, 400, 422].includes(r.estado)) return { falha: `A AGT respondeu com HTTP ${r.estado}.` };
    try {
      const dados = JSON.parse(r.corpo);
      if (dados && typeof dados === 'object') return { estado: r.estado, dados };
    } catch { /* não é JSON */ }
    return { falha: 'A AGT respondeu com um texto que não se percebe.' };
  }
}

const lista = (valor) => (Array.isArray(valor) ? valor : []);

/** @returns {DocumentoDecidido|null} null se o estado não for dos conhecidos */
function decidido(d) {
  const erros = lista(d.errorList).map(erroAgt);
  const numero = String(d.documentNo);
  const resultado = RESULTADOS[d.documentStatus];
  if (!resultado) return null;
  if (resultado === 'rejeitado' && erros.some((e) => e.codigo === JA_REGISTADO)) return { numero, resultado: 'repetido', erros };
  return { numero, resultado, erros: resultado === 'rejeitado' && !erros.length ? [erroAgt({})] : erros };
}

/** O que há em comum nas respostas às séries e às listas: null se for mesmo uma resposta, para quem pediu a ler. @returns {any} */
function recusaDaLista(r) {
  if (r.falha) return { tipo: 'sem_resposta', falha: r.falha };
  // O exemplo dela de um pedido aceite traz uma lista de erros com um texto vazio
  const erros = [r.dados.errorEntry ?? [], r.dados.errorList ?? []].flat().filter((e) => e && typeof e === 'object').map(erroAgt);
  if (erros.some((e) => e.codigo === PEDIDOS_A_MAIS)) return { tipo: 'sem_resposta', falha: 'A AGT pediu para esperar (pedidos a mais).' };
  if (r.estado !== 200 || erros.length) return { tipo: 'recusado', erros: erros.length ? erros : [erroAgt({ idError: `HTTP ${r.estado}` })] };
  return null;
}

/** O número de sequência, venha sozinho ou no número completo do documento; null se a série ainda não tem nenhum. */
function ultimoNumero(valor) {
  const n = Number(String(valor ?? '').split('/').at(-1));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** @returns {import('../../../dominio/facturacao/Conferencia.js').FacturaDaAgt|null} null se faltar o essencial */
function facturaDaLista(item) {
  const d = item?.documentInfo ?? item;
  const total = Number(d?.documentTotals?.grossTotal);
  if (!d?.documentNo || !d.documentDate || !Number.isFinite(total)) return null;
  return { numero: String(d.documentNo), tipo: String(d.documentType), data: String(d.documentDate).slice(0, 10), total: total.toFixed(2),
    comprador: COMPRADOR[item.customerAcceptance ?? d.customerAcceptance] ?? 'nada' };
}
