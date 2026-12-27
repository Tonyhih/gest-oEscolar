/**
 * Os códigos de erro da AGT que não são culpa da factura e param os envios (documentação da versão 2, lida a 27 dez 2026).
 * Os outros são do conteúdo do documento.
 *
 * O E06 («data do pedido fora do período permitido») não pára nada: faz-se outro pedido, com a hora certa.
 */
const MOTIVOS = new Map([
  ['E40', 'chave'],                                          // a assinatura não é da chave que a AGT tem da escola
  ['E05', 'adesao'], ['E28', 'adesao'],                      // o NIF não tem actividade ou não aderiu à facturação electrónica
  ['E07', 'programa'], ['E08', 'programa'], ['E39', 'programa'], // o programa não está certificado, ou a assinatura dele não serve
  ...['E33', 'E34', 'E35', 'E36', 'E37', 'E38'].map((c) => /** @type {[string, string]} */ ([c, 'serie'])),
  ['E06', 'prazo'],
]);

/** O motivo com que um código pára os envios, ou null se for do conteúdo do documento. @param {string} codigo */
export const motivoDoCodigo = (codigo) => MOTIVOS.get(codigo.toUpperCase()) ?? null;
