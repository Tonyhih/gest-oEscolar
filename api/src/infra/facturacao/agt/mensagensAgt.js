import { motivoComNatureza } from '../../../dominio/facturacao/index.js';
import { camposDoDocumento } from '../camposAgt.js';

/**
 * Os pedidos à AGT, com os nomes da documentação dela (versão 2.0, «Solicitar Registo de Documento» e «Obter Estado», lida a
 * 27 dez 2026; «Solicitar Série», «Listar Séries» e «Listar Facturas», a 28). Só aqui e em camposAgt.js é que esses nomes aparecem.
 */
const ESQUEMA = '2.0';
/** Quantos documentos a AGT aceita num pedido. */
export const MAXIMO_POR_ENVIO = 30;

/** O código e a região de cada taxa do IVA: a AGT põe à parte as de Cabinda («Registar Factura», tabela de impostos, lida a 28 dez 2026). */
const TAXAS = new Map([[14, ['NOR', 'AO']], [7, ['INT', 'AO']], [5, ['RED', 'AO']], [2, ['NOR', 'AO-CAB']], [1, ['RED', 'AO-CAB']], [0, ['ISE', 'AO']]]);
/** Os motivos que põem a operação fora do IVA, e não só isenta dele: aí o tipo de imposto é outro. */
const NAO_SUJEITAS = ['M02'];
// O que o PJschool já emite. Facturas creditam; a nota de crédito debita
const CREDITAM = ['FR', 'FT', 'FA'];
const DEBITAM = ['NC'];

/** @param {any} l @param {boolean} credita @param {{ reference: string, reason: string }|null} origem numa nota de crédito, a factura e o motivo */
function linha(l, credita, origem) {
  return {
    lineNumber: Number(l.ordem),
    operationType: l.tipo_operacao,
    ...(l.data_servico ? { operationDate: l.data_servico } : {}),
    productCode: l.codigo,
    productDescription: l.descricao,
    quantity: Number(l.quantidade),
    unitOfMeasure: l.unidade,
    unitPriceBase: Number(l.preco_base),
    unitPrice: Number(l.preco_unitario),
    ...(origem ? { referenceInfo: origem } : {}),
    [credita ? 'creditAmount' : 'debitAmount']: Number(l.liquido),
    taxes: [imposto(l)],
    settlementAmount: desconto(l),
  };
}

function imposto(l) {
  const taxa = Number(l.taxa);
  const [codigo, regiao] = TAXAS.get(taxa) ?? ['OUT', 'AO'];
  const [taxType, taxCode] = NAO_SUJEITAS.includes(l.codigo_isencao) ? ['NS', 'NS'] : ['IVA', codigo];
  return { taxType, taxCountryRegion: regiao, taxCode, taxPercentage: taxa, taxContribution: Number(l.imposto), ...(l.codigo_isencao ? { taxExemptionCode: l.codigo_isencao } : {}) };
}

/** O valor do desconto da linha: o que custava sem ele menos o que ficou, ao cêntimo. */
function desconto(l) {
  if (Number(l.desconto) === 0) return 0;
  return Math.round(Number(l.quantidade) * (Number(l.preco_base) - Number(l.preco_unitario)) * 100) / 100;
}

/** @param {Record<string, any> & { linhas: any[], assinado_em: string }} d como sai de ConsultasIntegridadeFiscal, com a hora da assinatura */
function documento(d) {
  if (![...CREDITAM, ...DEBITAM].includes(d.tipo)) throw new TypeError(`Ainda não se envia um documento do tipo ${d.tipo}.`);
  // Os campos assinados saem do mesmo sítio que a assinatura: o que segue é o que se assinou
  const { taxRegistrationNumber, documentNo, ...assinados } = camposDoDocumento(d);
  return { documentNo, ...situacao(d), jwsDocumentSignature: d.assinatura, ...assinados, systemEntryDate: d.assinado_em,
    lines: d.linhas.map((l) => linha(l, CREDITAM.includes(d.tipo), d.tipo === 'NC' ? { reference: d.referencia_numero, reason: motivoComNatureza(d) } : null)) };
}

/** Um documento normal, ou a correcção de um que ela rejeitou, com o número dele. */
const situacao = (d) => (d.corrige_numero ? { documentStatus: 'C', rejectedDocumentNo: d.corrige_numero } : { documentStatus: 'N' });

const cabecalho = (programa, { submissao, nif, instante }) =>
  ({ schemaVersion: ESQUEMA, submissionUUID: submissao, taxRegistrationNumber: nif, submissionTimeStamp: instante, softwareInfo: programa });

/** O pedido de registo, já em texto: é assim que se guarda e é assim que se repete. */
export function pedidoDeRegisto(programa, { submissao, nif, instante, documentos }) {
  return JSON.stringify({ ...cabecalho(programa, { submissao, nif, instante }), numberOfEntries: documentos.length, documents: documentos.map(documento) });
}

/** O que a escola assina ao perguntar por um pedido. */
export const camposDaConsulta = ({ nif, referencia }) => ({ taxRegistrationNumber: nif, requestID: referencia });

export function pedidoDeEstado(programa, { submissao, nif, instante, referencia, assinatura }) {
  return JSON.stringify({ ...cabecalho(programa, { submissao, nif, instante }), jwsSignature: assinatura, requestID: referencia });
}


// ------------------------------------------------------------------ Séries e listas

/**
 * O que a escola assina ao pedir uma série. A tabela da AGT não tem o indicador de contingência, mas a assinatura do exemplo
 * dela tem-no; na dúvida vai, porque sem ele alguém podia trocar uma série normal por uma de contingência.
 */
export const camposDaSerie = ({ nif, ano, tipo, estabelecimento, contingencia }) =>
  ({ taxRegistrationNumber: nif, seriesYear: String(ano), documentType: tipo, establishmentNumber: estabelecimento, seriesContingencyIndicator: contingencia ? 'C' : 'N' });

export function pedidoDeSerie(programa, { submissao, instante, assinatura, ...serie }) {
  return JSON.stringify({ ...cabecalho(programa, { submissao, nif: serie.nif, instante }), ...camposDaSerie(serie), jwsSignature: assinatura });
}

/** O que a escola assina ao pedir a lista das séries. */
export const camposDaListaDeSeries = ({ nif }) => ({ taxRegistrationNumber: nif });

export function pedidoDeListaDeSeries(programa, { submissao, nif, instante, assinatura, estabelecimento, ano }) {
  return JSON.stringify({ ...cabecalho(programa, { submissao, nif, instante }), jwsSignature: assinatura, establishmentNumber: estabelecimento, ...(ano ? { seriesYear: String(ano) } : {}) });
}

/** O que a escola assina ao pedir uma página da lista das facturas. */
export const camposDaListaDeFacturas = ({ nif, de, ate, pagina }) => ({ taxRegistrationNumber: nif, queryStartDate: de, queryEndDate: ate, requestedPage: pagina });

export function pedidoDeListaDeFacturas(programa, { submissao, nif, instante, assinatura, de, ate, pagina }) {
  return JSON.stringify({ ...cabecalho(programa, { submissao, nif, instante }), jwsSignature: assinatura, queryStartDate: de, queryEndDate: ate, tipoListagem: 'EMITIDAS', page: pagina });
}
