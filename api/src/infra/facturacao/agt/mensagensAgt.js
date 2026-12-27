import { camposDoDocumento } from '../camposAgt.js';

/**
 * Os pedidos à AGT, com os nomes da documentação dela (versão 2.0, «Solicitar Registo de Documento» e «Obter Estado», lida a
 * 27 dez 2026). Só aqui e em camposAgt.js é que esses nomes aparecem.
 */
const ESQUEMA = '2.0';
/** Quantos documentos a AGT aceita num pedido. */
export const MAXIMO_POR_ENVIO = 30;

const TAXAS = new Map([[14, 'NOR'], [7, 'INT'], [5, 'RED'], [0, 'ISE']]);
// Facturas e recibos creditam; a nota de crédito debita
const CREDITAM = ['FR', 'FT', 'RG'];

function linha(l, credita) {
  const taxa = Number(l.taxa);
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
    [credita ? 'creditAmount' : 'debitAmount']: Number(l.liquido),
    taxes: [{ taxType: 'IVA', taxCountryRegion: 'AO', taxCode: TAXAS.get(taxa) ?? 'OUT', taxPercentage: taxa, taxContribution: Number(l.imposto),
      ...(l.codigo_isencao ? { taxExemptionCode: l.codigo_isencao } : {}) }],
    settlementAmount: desconto(l),
  };
}

/** O valor do desconto da linha: o que custava sem ele menos o que ficou, ao cêntimo. */
function desconto(l) {
  if (Number(l.desconto) === 0) return 0;
  return Math.round(Number(l.quantidade) * (Number(l.preco_base) - Number(l.preco_unitario)) * 100) / 100;
}

/** @param {Record<string, any> & { linhas: any[], assinado_em: string }} d como sai de ConsultasIntegridadeFiscal, com a hora da assinatura */
function documento(d) {
  if (!CREDITAM.includes(d.tipo)) throw new TypeError(`Ainda não se envia um documento do tipo ${d.tipo}: a nota de crédito entra com as correcções (entrega 11).`);
  // Os campos assinados saem do mesmo sítio que a assinatura: o que segue é o que se assinou
  const { taxRegistrationNumber, documentNo, ...assinados } = camposDoDocumento(d);
  return { documentNo, documentStatus: 'N', jwsDocumentSignature: d.assinatura, ...assinados, systemEntryDate: d.assinado_em,
    lines: d.linhas.map((l) => linha(l, true)) };
}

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

