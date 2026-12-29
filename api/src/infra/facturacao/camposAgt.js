/**
 * Os objectos que se assinam, com os nomes e a ordem da documentação da AGT (versão 2.0, «Estrutura das Assinaturas
 * Digitais», lida a 27 dez 2026). O que segue no envio tem de ser igual ao que se assinou: as mensagens (agt/mensagensAgt.js) tiram-no também daqui.
 */

/** O NIF que a AGT manda pôr quando quem compra não se identifica. */
export const NIF_CONSUMIDOR_FINAL = '999999999';

/**
 * Os oito campos de jwsDocumentSignature.
 * @param {Record<string, any>} d o documento em texto, como sai de ConsultasIntegridadeFiscal
 */
export function camposDoDocumento(d) {
  return {
    documentNo: d.numero,
    taxRegistrationNumber: d.emissor_nif,
    documentType: d.tipo,
    documentDate: d.data,
    customerTaxID: d.cliente_nif ?? NIF_CONSUMIDOR_FINAL,
    customerCountry: 'AO',
    companyName: d.cliente_nome,
    documentTotals: { taxPayable: Number(d.imposto), netTotal: Number(d.liquido), grossTotal: Number(d.total) },
  };
}

/**
 * O objecto softwareInfoDetail, que jwsSoftwareSignature assina inteiro.
 * @param {import('../../dominio/facturacao/index.js').ProgramaFiscal} programa
 */
export function camposDoPrograma(programa) {
  return {
    productId: programa.nome,
    productVersion: programa.versao,
    softwareValidationNumber: programa.validacao,
    // A tabela da AGT dá-o por obrigatório, e os exemplos dela não o trazem: só vai se for configurado
    ...(programa.versaoAssinatura === null ? {} : { signatureVersion: programa.versaoAssinatura }),
  };
}
