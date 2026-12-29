import { isDeepStrictEqual } from 'node:util';
import { lerJws } from '../../jws.js';
import { errosDoPedido, errosDoRegisto, perguntaBemFeita } from './formatoAgt.js';
import { centimos, impostoDaLinha, montanteDaLinha, montantePorExcesso } from './contasAgt.js';
import { regrasCom } from './regrasDaAgt.js';

const HORA = 60 * 60 * 1000;
const CONSUMIDOR_FINAL = '999999999';
const NIF_DE_ANGOLA = /^(\d{10}|\d{9}[A-Z]{2}\d{3})$/;
const SEM_LINHAS = ['AR', 'RC', 'RG'];
// Taxas do IVA por região; OUT leva a que for
const TAXAS_DO_IVA = { AO: { NOR: 14, INT: 7, RED: 5 }, 'AO-CAB': { NOR: 2, RED: 1 } };

/** @typedef {{ codigo: string, descricao: string, numero?: string|null }} Erro */
/** @typedef {{ publica: string, vale: boolean }} ChaveDoNif uma chave pública da escola (SPKI em base64) e se é a de agora */

/**
 * O que a AGT confere num pedido, escrito a partir da documentação dela (versão 2.0, lida a 27 dez 2026) e não do nosso
 * código: assinaturas, contas, linhas, impostos e contribuinte. O que ela deixa em aberto está em regrasDaAgt.js. Não guarda
 * nada nem sabe que documentos já chegaram (LigacaoAgtSimulada).
 *
 * Não confere o que só a AGT sabe: se o programa está certificado, se um NIF existe, se a série foi pedida, quando a escola
 * aderiu. Para esses casos há as ordens (OrdensDeEnsaio).
 */
export class ConferenciaAgt {
  #regras;
  #chaveDoPrograma;

  /** @param {{ chaveDoPrograma: string, regras?: Partial<typeof import('./regrasDaAgt.js').REGRAS> }} dados chaveDoPrograma: a pública do produtor */
  constructor({ chaveDoPrograma, regras = {} }) {
    if (!chaveDoPrograma) throw new TypeError('A conferência precisa da chave pública do programa.');
    this.#chaveDoPrograma = chaveDoPrograma;
    this.#regras = regrasCom(regras);
  }

  get regras() { return this.#regras; }

  /** Os erros de forma, que a AGT diz na hora. @returns {Erro[]} */
  forma(pedido) { return errosDoRegisto(pedido, this.#regras); }

  /** Os erros que são do pedido inteiro. @param {any} pedido @param {ChaveDoNif[]} chaves @param {number} agora @returns {Erro[]} */
  pedido(pedido, chaves, agora) {
    const erros = [];
    if (!this.#assinado(pedido.softwareInfo.jwsSoftwareSignature, this.#chaveDoPrograma, pedido.softwareInfo.softwareInfoDetail)) {
      erros.push(erro('E08', 'A assinatura do Produtor de Software “jwsSoftwareSignature” não está de acordo com a informação transmitida.'));
    }
    if (!chaves.length) erros.push(erro('E28', 'Número fiscal do emissor não aderiu à facturação electrónica no sistema da AGT.'));
    const prazo = this.#regras.prazoDoPedidoHoras;
    if (prazo !== null && Math.abs(agora - Date.parse(pedido.submissionTimeStamp)) > prazo * HORA) {
      erros.push(erro('E06', `A data de criação do pedido (${pedido.submissionTimeStamp}) não está dentro do período permitido.`));
    }
    return erros;
  }

  /** Os erros de um documento. @param {string} nif @param {any} d @param {ChaveDoNif[]} chaves @returns {Erro[]} */
  documento(nif, d, chaves) {
    return [...this.#assinatura(nif, d, chaves), ...cliente(d), ...conteudo(d), ...this.#linhas(d), ...totais(d)];
  }

  /**
   * Porque é que a pergunta por um resultado não se aceita, ou null.
   * @param {any} p @param {ChaveDoNif[]} chaves
   * @returns {Erro|null}
   */
  pergunta(p, chaves) {
    if (!perguntaBemFeita(p, this.#regras)) return erro('E96', 'Solicitação mal efectuada: erro de estrutura.');
    if (!this.#assinado(p.softwareInfo.jwsSoftwareSignature, this.#chaveDoPrograma, p.softwareInfo.softwareInfoDetail)) return erro('E08', 'Assinatura do Produtor de Software.');
    const assinados = { taxRegistrationNumber: p.taxRegistrationNumber, requestID: p.requestID };
    if (!chaves.some((c) => c.vale && this.#assinado(p.jwsSignature, c.publica, assinados))) {
      return erro('E40', 'A assinatura “jwsSignature” não está de acordo com a chamada do serviço.');
    }
    return null;
  }

  /**
   * Porque é que um pedido de série ou de uma lista não se aceita.
   * @param {'solicitarSerie'|'listarSeries'|'listarFacturas'} servico @param {any} p @param {ChaveDoNif[]} chaves
   * @returns {Erro[]}
   */
  pedidoDeLista(servico, p, chaves) {
    const forma = errosDoPedido(servico, p, this.#regras);
    if (forma.length) return forma;
    if (!this.#assinado(p.softwareInfo.jwsSoftwareSignature, this.#chaveDoPrograma, p.softwareInfo.softwareInfoDetail)) return [erro('E08', 'Assinatura do Produtor de Software.')];
    // Nestes serviços o E06 não é o prazo do pedido, como nas facturas
    if (!chaves.length) return [erro('E06', 'Contribuinte não aderiu à facturação electrónica.')];
    const nif = { taxRegistrationNumber: p.taxRegistrationNumber };
    const assinados = {
      solicitarSerie: { ...nif, seriesYear: p.seriesYear, documentType: p.documentType, establishmentNumber: p.establishmentNumber,
        ...(this.#regras.indicadorNaAssinatura ? { seriesContingencyIndicator: p.seriesContingencyIndicator } : {}) },
      listarSeries: nif,
      listarFacturas: { ...nif, queryStartDate: p.queryStartDate, queryEndDate: p.queryEndDate, requestedPage: p.page },
    }[servico];
    if (!chaves.some((c) => c.vale && this.#assinado(p.jwsSignature, c.publica, assinados))) {
      return [erro('E40', 'A assinatura “jwsSignature” não está de acordo com a chamada do serviço.')];
    }
    return [];
  }

  // ------------------------------------------------------------------ Assinaturas

  #assinado(jws, publica, campos) {
    const lido = lerJws(jws, publica);
    if (!lido || !isDeepStrictEqual(lido, campos)) return false;
    return this.#regras.tiposDoCabecalho.includes(JSON.parse(Buffer.from(jws.split('.')[0], 'base64url').toString('utf8')).typ);
  }

  #assinatura(nif, d, chaves) {
    const { documentNo, documentType, documentDate, customerTaxID, customerCountry, companyName, documentTotals } = d;
    const campos = { documentNo, taxRegistrationNumber: nif, documentType, documentDate, customerTaxID, customerCountry, companyName,
      ...(this.#regras.totaisNaAssinatura ? { documentTotals } : {}) };
    const servem = chaves.filter((c) => c.vale || this.#regras.aceitaChaveAnterior);
    return servem.some((c) => this.#assinado(d.jwsDocumentSignature, c.publica, campos)) ? []
      : [erro(this.#regras.codigoDaAssinatura, 'A assinatura “jwsDocumentSignature” não está de acordo com a factura ou com a chave do emissor.')];
  }

  // ------------------------------------------------------------------ Linhas

  #linhas(d) {
    return linhasDe(d).flatMap((l) => {
      const erros = [];
      const preco = l[this.#regras.precoDaLinha];
      const campo = montante(l);
      const valor = l[campo] ?? 0;
      const conta = campo === 'debitAmount' && this.#regras.debitoPorExcesso ? montantePorExcesso : montanteDaLinha;
      if (centimos(valor) !== conta(l.quantity, preco)) {
        erros.push(erro('E21', `Valor do campo ${campo} (${valor}) não coincide com a aplicação da fórmula: quantity * ${this.#regras.precoDaLinha}`));
      }
      for (const t of impostosDe(l)) {
        const mal = combinacao(t);
        if (mal) erros.push(mal);
        else if (centimos(t.taxContribution ?? 0) !== impostoDaLinha(l.quantity, l.unitPrice, t.taxPercentage ?? 0)) {
          erros.push(erro(this.#regras.codigoDoImposto, `Outro erro não detalhado taxContribution (${t.taxContribution})`));
        }
      }
      return erros;
    });
  }
}

const erro = (codigo, descricao) => ({ codigo, descricao });
const linhasDe = (d) => d.lines ?? [];
const impostosDe = (l) => l.taxes ?? [];
/** O campo do montante da linha: o que não vier, ou vier a zero, não conta. */
const montante = (l) => (l.debitAmount ? 'debitAmount' : 'creditAmount');
const somar = (valores) => valores.reduce((s, v) => (s === null || v === null ? null : s + v), 0n);

function cliente(d) {
  if (d.customerCountry !== 'AO' || d.customerTaxID === CONSUMIDOR_FINAL || NIF_DE_ANGOLA.test(d.customerTaxID)) return [];
  return [erro('E10', `Incorrecta especificação do contribuinte no preenchimento do parâmetro “customerTaxID” (${d.customerTaxID})`)];
}

/** Os campos que o tipo de documento leva, a numeração das linhas e o lado em que se escreve o montante. */
function conteudo(d) {
  const erros = [];
  const recibo = SEM_LINHAS.includes(d.documentType);
  if (Boolean(d.lines) === recibo) erros.push(erro('E26', `Utilização incorrecta do campo “lines” para o tipo de factura (${d.documentType})`));
  if (Boolean(d.paymentReceipt) !== recibo) erros.push(erro('E27', `Utilização incorrecta do campo “paymentReceipt” para o tipo de factura (${d.documentType})`));
  const linhas = linhasDe(d);
  const fora = linhas.find((l, i) => l.lineNumber !== i + 1);
  if (fora) erros.push(erro('E12', `Incorrecto número de linha de artigo na factura preenchido no parâmetro “lineNo” (${fora.lineNumber})`));
  if (linhas.some((l) => l.debitAmount && l.creditAmount)) erros.push(erro('E15', 'Não podem ser especificados em simultâneo os parâmetros debitAmount e creditAmount.'));
  if (d.documentType === 'NC' && linhas.some((l) => !l.referenceInfo?.reference)) erros.push(erro('E13', 'É esperado documento de facturação de referência no parâmetro “referenceInfo”'));
  if (linhas.length) {
    const credito = linhas.reduce((s, l) => s + (l.creditAmount ?? 0) - (l.debitAmount ?? 0), 0);
    if (d.documentType === 'NC' ? credito >= 0 : credito <= 0) {
      erros.push(d.documentType === 'NC' ? erro('E16', 'A soma dos valores a crédito deve ser inferior à soma dos valores a débito.')
        : erro('E17', 'A soma dos valores a crédito deve ser superior à soma dos valores a débito.'));
    }
  }
  return erros;
}

/** O tipo, a região, o código, a taxa e a isenção de um imposto têm de combinar. */
function combinacao(t) {
  const taxa = t.taxPercentage ?? 0;
  const mal = (...campos) => erro(campos.length > 2 ? 'E18' : 'E20', `Combinação não permitida dos campos ${campos.map((c) => `${c} (${t[c]})`).join(', ')}`);
  const isento = t.taxCode === 'ISE' || t.taxType === 'NS';
  if (isento !== Boolean(t.taxExemptionCode)) return mal('taxCode', 'taxExemptionCode');
  if (isento) return taxa ? mal('taxCode', 'taxPercentage') : null;
  if (t.taxType !== 'IVA') return null;
  if (!TAXAS_DO_IVA[t.taxCountryRegion]) return mal('taxType', 'taxCountryRegion');
  if (t.taxCode === 'OUT') return null;
  return TAXAS_DO_IVA[t.taxCountryRegion][t.taxCode] === taxa ? null : mal('taxType', 'taxCountryRegion', 'taxCode', 'taxPercentage');
}

function totais(d) {
  if (!d.lines) return []; // um recibo soma documentos que só a AGT tem
  const { taxPayable, netTotal, grossTotal } = d.documentTotals;
  const imposto = somar(d.lines.flatMap((l) => impostosDe(l).map((t) => centimos(t.taxContribution ?? 0))));
  const liquido = somar(d.lines.map((l) => centimos(l[montante(l)] ?? 0)));
  const erros = [];
  const conferir = (codigo, campo, valor, calculado) => {
    if (calculado === null || centimos(valor) !== calculado) erros.push(erro(codigo, `Valor total “${campo}” (${valor}) não corresponde à soma das linhas (${calculado === null ? '?' : Number(calculado) / 100})`));
  };
  conferir('E22', 'taxPayable', taxPayable, imposto);
  conferir('E23', 'netTotal', netTotal, liquido);
  conferir('E24', 'grossTotal', grossTotal, somar([imposto, liquido]));
  return erros;
}
