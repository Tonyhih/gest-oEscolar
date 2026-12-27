import { LigacaoAgt } from './LigacaoAgt.js';
import { MAXIMO_POR_ENVIO } from './mensagensAgt.js';
import { JA_REGISTADO } from './errosAgt.js';

const GUARDADOS = 5000; // pedidos de que se lembra
const OBRIGATORIOS = ['documentNo', 'documentStatus', 'jwsDocumentSignature', 'documentDate', 'documentType', 'systemEntryDate', 'customerCountry',
  'customerTaxID', 'companyName', 'lines', 'documentTotals'];

/**
 * Uma AGT de brincar, dentro do próprio processo: nada sai para a internet. Recebe e responde em JSON, como a verdadeira, e
 * serve as escolas em ensaio e os testes.
 *
 * Só faz o necessário para o enviador trabalhar: aceita, reconhece um pedido repetido e um documento que já tem, e dá tudo
 * por válido. Não confere assinaturas nem contas. As falhas a pedido fazem-se com `naSeguinte`. A entrega 9 completa-a.
 *
 * Esquece tudo quando o processo reinicia. Aos pedidos de que não se lembra responde que foram cancelados, e o enviador
 * volta a enviar esses documentos.
 */
export class LigacaoAgtSimulada extends LigacaoAgt {
  #pedidos = new Map();     // referência → { nif, documentos }
  #submissoes = new Map();  // submissionUUID → referência
  #registados = new Map();  // NIF e número do documento → referência
  #seguintes = { registarFactura: [], obterEstado: [] };
  #conta = 0;
  #inicio = Date.now().toString(36).toUpperCase();

  /**
   * O que acontece no próximo pedido a um serviço, em vez do normal.
   * @param {'registarFactura'|'obterEstado'} servico
   * @param {(tratar: () => { estado: number, corpo: string }, corpo: any) => any} fn tratar faz o normal; para a rede cair, falha antes ou depois de o chamar
   */
  naSeguinte(servico, fn) {
    this.#seguintes[servico].push(fn);
    return this;
  }

  async pedir(servico, corpo) {
    const pedido = JSON.parse(corpo);
    const tratar = () => (servico === 'registarFactura' ? this.#registar(pedido) : this.#estado(pedido));
    const fn = this.#seguintes[servico].shift();
    return fn ? fn(tratar, pedido) : tratar();
  }

  #registar(p) {
    const conhecida = this.#submissoes.get(p.submissionUUID);
    if (conhecida) return resposta(400, { requestID: conhecida, errorList: [{ idError: 'REPETIDO', descriptionError: 'Pedido repetido.' }] });
    const erros = this.#malFeito(p);
    if (erros.length) return resposta(400, { requestID: '', errorList: erros });
    const referencia = `S${this.#inicio}${(this.#conta += 1).toString().padStart(5, '0')}`;
    this.#submissoes.set(p.submissionUUID, referencia);
    this.#pedidos.set(referencia, { nif: p.taxRegistrationNumber, submissao: p.submissionUUID, documentos: p.documents.map((d) => this.#julgar(p.taxRegistrationNumber, d, referencia)) });
    this.#esquecer();
    return resposta(200, { requestID: referencia, errorList: [] });
  }

  #julgar(nif, { documentNo }, referencia) {
    const documento = `${nif} ${documentNo}`;
    const antes = this.#registados.get(documento);
    if (antes) return { original: antes, documentNo, documentStatus: 'I', errorList: [{ errorCode: JA_REGISTADO, errorDescription: 'Documento já registado.' }] };
    this.#registados.set(documento, referencia);
    return { documentNo, documentStatus: 'V', errorList: [] };
  }

  #malFeito(p) {
    const docs = Array.isArray(p.documents) ? p.documents : [];
    const erro = (descriptionError, documentNo) => ({ idError: 'E96', descriptionError, ...(documentNo ? { documentNo } : {}) });
    if (!p.submissionUUID || !p.taxRegistrationNumber || !p.softwareInfo?.jwsSoftwareSignature) return [erro('Faltam campos no pedido.')];
    if (!docs.length || docs.length > MAXIMO_POR_ENVIO || docs.length !== p.numberOfEntries) return [erro('O número de documentos não serve.')];
    return docs.flatMap((d) => OBRIGATORIOS.filter((c) => d[c] === undefined || d[c] === null).map((c) => erro(`Falta ${c}.`, d.documentNo)));
  }

  #estado(p) {
    const pedido = this.#pedidos.get(p.requestID);
    if (!pedido) return this.#statusResult(p, '9', []);
    if (pedido.nif !== p.taxRegistrationNumber) return resposta(422, { errorEntry: { errorCode: 'E95', errorDescription: 'O pedido é de outro contribuinte.' } });
    const validos = pedido.documentos.filter((d) => d.documentStatus !== 'I').length;
    const codigo = validos === pedido.documentos.length ? '0' : validos ? '1' : '2';
    return this.#statusResult(p, codigo, pedido.documentos.map(({ original, ...d }) => d), pedido.documentos.find((d) => d.original)?.original);
  }

  #statusResult(p, resultCode, documentStatusList, successRequestID) {
    return resposta(200, { statusResult: { requestID: p.requestID, resultCode, taxRegistrationNumber: p.taxRegistrationNumber, documentStatusList, requestErrorList: [],
      ...(successRequestID ? { successRequestID } : {}) } });
  }

  #esquecer() {
    if (this.#pedidos.size <= GUARDADOS) return;
    const [referencia, { nif, submissao, documentos }] = this.#pedidos.entries().next().value;
    this.#pedidos.delete(referencia);
    this.#submissoes.delete(submissao);
    for (const { documentNo } of documentos) if (this.#registados.get(`${nif} ${documentNo}`) === referencia) this.#registados.delete(`${nif} ${documentNo}`);
  }
}

const resposta = (estado, dados) => ({ estado, corpo: JSON.stringify(dados) });
