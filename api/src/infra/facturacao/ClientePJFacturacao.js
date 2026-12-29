import { FalhaDaFacturacao } from './FalhaDaFacturacao.js';
import { assinar, confere, lerPrivada, lerPublica } from './assinatura.js';

const TEMPO_MS = 15_000;
const SEM_RESPOSTA = 'A PJ Facturação não está a responder. O PJschool volta a tentar sozinho.';

/**
 * Fala com a PJ Facturação em nome das escolas (API.md dela, secção 10). O programa tem uma só chave para todas; a
 * ligação diz de que escola é cada pedido. Uma recusa ou uma falta de resposta é sempre uma FalhaDaFacturacao.
 */
export class ClientePJFacturacao {
  #endereco;
  #programa;
  #privada;
  #avisos;
  #fetch;
  #agora;

  /**
   * @param {{ endereco: string, programa: string, privada: string, avisosPublica: string }} config
   * @param {{ fetch?: typeof fetch, agora?: () => Date }} [dependencias]
   */
  constructor({ endereco, programa, privada, avisosPublica }, { fetch: pedir = (...a) => fetch(...a), agora = () => new Date() } = {}) {
    this.#endereco = endereco.replace(/\/+$/, '');
    this.#programa = programa;
    this.#privada = lerPrivada(privada);
    this.#avisos = lerPublica(avisosPublica);
    this.#fetch = pedir;
    this.#agora = agora;
  }

  /** Troca o código do director por uma ligação. @returns {Promise<string>} o id dela */
  async associar({ codigo, referencia, nome }) {
    const r = await this.#pedir('POST', '/associacoes', { corpo: { codigo, referencia, nome } });
    return (await this.#json(r)).ligacao;
  }

  estado = async (ligacao) => this.#json(await this.#pedir('GET', '/estado', { ligacao }));
  mandarRubricas = async (ligacao, rubricas) => (await this.#json(await this.#pedir('PUT', '/rubricas', { ligacao, corpo: { rubricas } }))).rubricas;
  facturar = async (ligacao, pedido) => (await this.#json(await this.#pedir('POST', '/documentos', { ligacao, corpo: pedido }))).documentos;

  /** O que resultou de um código. @returns {Promise<any[] | null>} null se ele nunca lá chegou */
  async pedido(ligacao, codigo) {
    try {
      return (await this.#json(await this.#pedir('GET', `/pedidos/${encodeURIComponent(codigo)}`, { ligacao }))).documentos;
    } catch (erro) {
      if (erro instanceof FalhaDaFacturacao && erro.estado === 404) return null;
      throw erro;
    }
  }

  creditar = async (ligacao, documentoId, pedido) => (await this.#json(await this.#pedir('POST', `/documentos/${documentoId}/notas-credito`, { ligacao, corpo: pedido }))).documento;

  /** @returns {Promise<Buffer>} o PDF: o original da primeira vez, segunda via depois */
  async papel(ligacao, documentoId, codigo) {
    return Buffer.from(await (await this.#pedir('POST', `/documentos/${documentoId}/impressoes`, { ligacao, corpo: { codigo } })).arrayBuffer());
  }

  novidades = async (ligacao, depois) => this.#json(await this.#pedir('GET', `/novidades?depois=${depois}&limite=500`, { ligacao }));
  conferencia = async (ligacao, dia, depois) => this.#json(await this.#pedir('GET', `/conferencia?dia=${dia}&limite=500${depois ? `&depois=${depois}` : ''}`, { ligacao }));

  /** Se um aviso é mesmo da PJ Facturação. @param {{ metodo: string, caminho: string, quem: string, instante: string, assinatura: string, corpo: Buffer }} aviso */
  avisoConfere({ assinatura, ...pedido }) { return confere(this.#avisos, assinatura, pedido, this.#agora().getTime()); }

  async #json(resposta) {
    try { return await resposta.json(); } catch { throw new FalhaDaFacturacao(SEM_RESPOSTA); }
  }

  async #pedir(metodo, caminho, { ligacao, corpo } = {}) {
    const url = new URL(`${this.#endereco}/ligacao/v1${caminho}`);
    const texto = corpo === undefined ? '' : JSON.stringify(corpo);
    const quem = ligacao ?? this.#programa;
    const instante = this.#agora().toISOString();
    let resposta;
    try {
      resposta = await this.#fetch(url, {
        method: metodo, redirect: 'error', signal: AbortSignal.timeout(TEMPO_MS),
        headers: { [ligacao ? 'PJF-Ligacao' : 'PJF-Programa']: quem, 'PJF-Instante': instante,
          'PJF-Assinatura': assinar(this.#privada, { metodo, caminho: url.pathname + url.search, quem, instante, corpo: texto }),
          ...(texto ? { 'Content-Type': 'application/json' } : {}) },
        ...(texto ? { body: texto } : {}),
      });
    } catch { throw new FalhaDaFacturacao(SEM_RESPOSTA); }
    if (resposta.ok) return resposta;
    const { mensagem, codigo } = await resposta.json().catch(() => ({}));
    if (!mensagem) throw new FalhaDaFacturacao(SEM_RESPOSTA, { estado: resposta.status, codigo: codigo ?? 'SEM_RESPOSTA' });
    throw new FalhaDaFacturacao(String(mensagem).slice(0, 500), { estado: resposta.status, codigo });
  }
}
