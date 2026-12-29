import { hojeEmAngola } from '../../../util/relogio.js';
import { LigacaoAgt } from './LigacaoAgt.js';
import { ArquivoAgt } from './simulador/ArquivoAgt.js';
import { ConferenciaAgt } from './simulador/ConferenciaAgt.js';
import { OrdensDeEnsaio } from './simulador/OrdensDeEnsaio.js';

const GUARDADOS = 5000; // pedidos de que se lembra
const DESCRICAO_MAXIMA = 100; // errorDescription, ao perguntar o resultado

/**
 * Uma AGT de brincar, dentro do próprio processo: nada sai para a internet, e o que ela aceita não tem valor fiscal. Recebe e
 * responde em JSON, como a verdadeira, e serve as escolas em ensaio e os testes.
 *
 * Confere cada pedido (ConferenciaAgt) e faz o que se lhe mandar (ordens): rejeitar, demorar, cair. A forma do pedido vê-se
 * na hora; as assinaturas e as contas, ao decidir cada factura, e só se sabem ao perguntar. Uma factura decidida não se
 * decide outra vez: se foi aceite, já lá está (E09); se foi rejeitada, o número está gasto (E46). Uma nota de crédito tem de
 * indicar uma factura que ela aceitou (E14) e não pode devolver mais do que falta (E42); uma correcção, um número que ela rejeitou.
 *
 * Esquece tudo quando o processo reinicia. Aos pedidos de que não se lembra responde que foram cancelados, e o enviador
 * volta a enviar esses documentos. Pela mesma razão, aceita as referências a documentos de que não se lembra, a não ser que se
 * lhe diga que se lembra de tudo (lembraTudo).
 *
 * Também dá séries e listas (ArquivoAgt). As do ano seguinte, só depois de 15 de Dezembro (E33).
 */
export class LigacaoAgtSimulada extends LigacaoAgt {
  #conferencia;
  #chavesDoNif;
  #agora;
  #lembraTudo;
  #arquivo;
  #ordens = new OrdensDeEnsaio();
  #pedidos = new Map();     // referência → { nif, submissao, documentos, erros, cancelado, faltam, como }
  #submissoes = new Map();  // NIF e submissionUUID → referência
  #registados = new Map();  // NIF e número do documento → { referencia, valido, liquido, devolvido }, em cêntimos
  #conta = 0;
  #inicio = Date.now().toString(36).toUpperCase();

  /**
   * @param {{ programa: Record<string, any>, assinador: import('../Assinador.js').Assinador, tempoMaximo?: number, chaveDoPrograma: string,
   *   chavesDoNif: (nif: string) => Promise<import('./simulador/ConferenciaAgt.js').ChaveDoNif[]>,
   *   regras?: Partial<typeof import('./simulador/regrasDaAgt.js').REGRAS>, agora?: () => number, lembraTudo?: boolean,
   *   memoria?: any }} dependencias
   *   chaveDoPrograma e chavesDoNif: as chaves públicas que a AGT verdadeira já teria, do produtor e de cada contribuinte; memoria: onde
   *   vai buscar o que já esqueceu (ArquivoAgt)
   */
  constructor({ chaveDoPrograma, chavesDoNif, regras, agora = Date.now, lembraTudo = false, memoria = null, ...ligacao }) {
    super(ligacao);
    this.#conferencia = new ConferenciaAgt({ chaveDoPrograma, regras });
    this.#chavesDoNif = chavesDoNif;
    this.#agora = agora;
    this.#lembraTudo = lembraTudo;
    this.#arquivo = new ArquivoAgt(lembraTudo ? null : memoria);
  }

  /** O que se manda fazer nos próximos pedidos. */
  get ordens() { return this.#ordens; }

  /** O que ela guarda de cada contribuinte. */
  get arquivo() { return this.#arquivo; }

  /** O mesmo que ordens.seguinte, mas devolve a ligação. */
  naSeguinte(servico, fn) {
    this.#ordens.seguinte(servico, fn);
    return this;
  }

  async pedir(servico, corpo) {
    const pedido = JSON.parse(corpo);
    const fn = this.#ordens.proximo(servico);
    // Antes de tudo o resto: daqui para baixo não se espera por nada, e dois pedidos nunca se misturam
    const chaves = await this.#chavesDoNif(String(pedido.taxRegistrationNumber));
    const tratar = () => {
      if (servico === 'registarFactura') return this.#registar(pedido, chaves);
      return servico === 'obterEstado' ? this.#estado(pedido, chaves) : this.#lista(servico, pedido, chaves);
    };
    return fn ? fn(tratar, pedido) : tratar();
  }

  // ------------------------------------------------------------------ Registar

  #registar(p, chaves) {
    const submissao = `${p.taxRegistrationNumber} ${p.submissionUUID}`;
    const conhecida = this.#submissoes.get(submissao);
    if (conhecida) return resposta(400, { requestID: conhecida, errorList: [{ idError: 'REPETIDO', descriptionError: 'Pedido repetido.' }] });
    const forma = this.#conferencia.forma(p);
    if (forma.length) return recusado(forma);
    const erros = this.#conferencia.pedido(p, chaves, this.#agora());
    if (erros.length && this.#conferencia.regras.recusaNaHora) return recusado(erros);

    const referencia = `S${this.#inicio}${(this.#conta += 1).toString().padStart(5, '0')}`;
    const { consultas, como } = this.#ordens.demora();
    const cancelado = this.#ordens.cancela();
    this.#submissoes.set(submissao, referencia);
    this.#pedidos.set(referencia, { nif: p.taxRegistrationNumber, submissao, erros, cancelado, faltam: consultas, como,
      documentos: erros.length || cancelado ? [] : p.documents.map((d) => this.#julgar(p.taxRegistrationNumber, d, referencia, chaves)) });
    this.#esquecer();
    return resposta(200, { requestID: referencia, errorList: [] });
  }

  #julgar(nif, d, referencia, chaves) {
    const { documentNo } = d;
    const antes = this.#registados.get(`${nif} ${documentNo}`);
    if (antes) {
      return antes.valido ? { original: antes.referencia, documentNo, documentStatus: 'I', errorList: [erroDoResultado({ codigo: 'E09', descricao: `Factura (${documentNo}) já consta no repositório do sistema` })] }
        : { documentNo, documentStatus: 'I', errorList: [erroDoResultado({ codigo: 'E46', descricao: `O número (${documentNo}) é de um documento rejeitado: a correcção leva um número novo` })] };
    }
    const ordem = this.#ordens.decisao(documentNo);
    const erros = ordem ? [ordem.erro] : [...this.#conferencia.documento(nif, d, chaves), ...this.#ligacoes(nif, d)];
    const documentStatus = ordem?.estado ?? (erros.length ? 'I' : 'V');
    const valido = documentStatus !== 'I';
    this.#registados.set(`${nif} ${documentNo}`, { referencia, valido, liquido: emCentimos(d.documentTotals.netTotal), devolvido: 0 });
    this.#arquivo.receber(nif, d, valido);
    if (valido) for (const [numero, valor] of devolucoes(d)) { const f = this.#registados.get(`${nif} ${numero}`); if (f) f.devolvido += valor; }
    return { documentNo, documentStatus, errorList: erros.map(erroDoResultado) };
  }

  /** O que um documento diz de outros: a factura que uma nota de crédito devolve e o rejeitado que uma correcção substitui. */
  #ligacoes(nif, d) {
    const erros = [];
    for (const [numero, valor] of devolucoes(d)) {
      const f = this.#registados.get(`${nif} ${numero}`);
      if (f ? !f.valido : this.#lembraTudo) erros.push({ codigo: 'E14', descricao: `Documento de facturação de referência desconhecido do sistema (${numero})` });
      else if (f && f.devolvido + valor > f.liquido) erros.push({ codigo: 'E42', descricao: `O valor a anular ou devolver excede o que falta da factura (${numero})` });
    }
    if (d.documentStatus === 'C') {
      const rejeitado = this.#registados.get(`${nif} ${d.rejectedDocumentNo}`);
      if (rejeitado ? rejeitado.valido : this.#lembraTudo) {
        erros.push({ codigo: this.#conferencia.regras.codigoDoCorrigido, descricao: `Outro erro não detalhado rejectedDocumentNo (${d.rejectedDocumentNo})` });
      }
    }
    return erros;
  }

  // ------------------------------------------------------------------ Séries e listas

  #lista(servico, p, chaves) {
    const erros = this.#conferencia.pedidoDeLista(servico, p, chaves);
    if (erros.length) {
      return servico === 'solicitarSerie' ? resposta(400, { errorList: erros.map((e) => ({ idError: e.codigo, descriptionError: e.descricao })) }) : resposta(400, { errorEntry: erroDoResultado(erros[0]) });
    }
    const nif = p.taxRegistrationNumber;
    if (servico === 'solicitarSerie') return this.#darSerie(nif, p);
    if (servico === 'listarSeries') {
      return this.#arquivo.series(nif, { estabelecimento: p.establishmentNumber, ano: p.seriesYear ? Number(p.seriesYear) : null })
        .then((series) => resposta(200, { resultCode: '1', seriesResultCount: series.length, seriesInfo: series }));
    }
    return this.#arquivo.pagina(nif, { de: p.queryStartDate, ate: p.queryEndDate, pagina: p.page ?? 0 }).then((documentListResult) => resposta(200, { documentListResult }));
  }

  #darSerie(nif, p) {
    const hoje = hojeEmAngola(this.#agora());
    const [ano, pedido] = [Number(hoje.slice(0, 4)), Number(p.seriesYear)];
    if (pedido !== ano && !(pedido === ano + 1 && hoje > `${ano}-12-15`)) {
      return resposta(400, { errorList: [{ idError: 'E33', descriptionError: `Ano da série (${p.seriesYear}) fora do período em que se pode pedir.` }] });
    }
    const seriesCode = this.#arquivo.darSerie(nif, { tipo: p.documentType, ano: pedido, contingencia: p.seriesContingencyIndicator === 'C', estabelecimento: p.establishmentNumber });
    return resposta(200, { resultCode: 1, errorList: [''], seriesFEResult: { seriesCode, authorizedQuantity: '999999999999', firstDocumentNo: '1', lastDocumentNo: '999999999999' } });
  }

  // ------------------------------------------------------------------ Perguntar o resultado

  #estado(p, chaves) {
    const mal = this.#conferencia.pergunta(p, chaves);
    if (mal) return resposta(400, { errorEntry: erroDoResultado(mal) });
    const pedido = this.#pedidos.get(p.requestID);
    if (!pedido || pedido.cancelado) return this.#resultado(p, 9);
    if (pedido.nif !== p.taxRegistrationNumber) return resposta(422, { errorEntry: { errorCode: 'E95', errorDescription: 'Erro na chamada, NIF emissor diferente' } });
    if (pedido.faltam > 0) {
      pedido.faltam -= 1;
      return OrdensDeEnsaio.aindaNao(pedido.como, p);
    }
    const validos = pedido.documentos.filter((d) => d.documentStatus !== 'I').length;
    return this.#resultado(p, !validos ? 2 : validos === pedido.documentos.length ? 0 : 1, { documentStatusList: pedido.documentos.map(({ original, ...d }) => d),
      requestErrorList: pedido.erros.map(erroDoResultado), successRequestID: pedido.documentos.find((d) => d.original)?.original });
  }

  /** Um campo a undefined não segue no JSON. */
  #resultado(p, resultCode, { documentStatusList = [], requestErrorList = [], successRequestID = undefined } = {}) {
    return resposta(200, { statusResult: { requestID: p.requestID, resultCode, taxRegistrationNumber: p.taxRegistrationNumber, documentStatusList, requestErrorList, successRequestID } });
  }

  #esquecer() {
    if (this.#pedidos.size <= GUARDADOS) return;
    const [referencia, { nif, submissao, documentos }] = this.#pedidos.entries().next().value;
    this.#pedidos.delete(referencia);
    this.#submissoes.delete(submissao);
    for (const { documentNo } of documentos) {
      if (this.#registados.get(`${nif} ${documentNo}`)?.referencia !== referencia) continue;
      this.#registados.delete(`${nif} ${documentNo}`);
      this.#arquivo.esquecer(nif, documentNo);
    }
  }
}

const emCentimos = (valor) => Math.round(valor * 100);
/** Quanto um documento devolve de cada factura que refere. @returns {Map<string, number>} */
function devolucoes(d) {
  const porFactura = new Map();
  for (const { referenceInfo: r, debitAmount } of d.documentType === 'NC' ? d.lines ?? [] : []) {
    if (r?.reference) porFactura.set(r.reference, (porFactura.get(r.reference) ?? 0) + emCentimos(debitAmount ?? 0));
  }
  return porFactura;
}
const resposta = (estado, dados) => ({ estado, corpo: JSON.stringify(dados) });
// Os nomes dos campos do erro mudam de serviço para serviço
const recusado = (erros) => resposta(400, { requestID: '', errorList: erros.map((e) => ({ idError: e.codigo, descriptionError: e.descricao, ...(e.numero ? { documentNo: e.numero } : {}) })) });
const erroDoResultado = (e) => ({ errorCode: e.codigo, errorDescription: e.descricao.slice(0, DESCRICAO_MAXIMA) });
