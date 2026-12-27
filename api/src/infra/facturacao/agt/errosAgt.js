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

/** O documento já lá está: a resposta traz a referência do pedido em que entrou. */
export const JA_REGISTADO = 'E09';
/** Pedidos a mais: espera-se. */
export const PEDIDOS_A_MAIS = 'E98';
/** Ao perguntar o resultado, com HTTP 422: ainda a tratar, ou cedo de mais. Com HTTP 400, o E96 é um pedido mal feito. */
export const AINDA_NAO = new Set(['E96', 'E97']);

const DESCRICAO_MAXIMA = 500;

/**
 * Um erro da AGT, seja qual for a lista de onde vem (os nomes dos campos mudam de serviço para serviço).
 * @returns {{ codigo: string, descricao: string, motivo: string|null, numero: string|null }} numero: o do documento, se o disser
 */
export function erroAgt(e) {
  const codigo = String(e?.idError ?? e?.errorCode ?? '?').trim().slice(0, 20) || '?';
  return {
    codigo,
    descricao: String(e?.descriptionError ?? e?.errorDescription ?? '').trim().slice(0, DESCRICAO_MAXIMA) || 'A AGT não disse porquê.',
    motivo: MOTIVOS.get(codigo.toUpperCase()) ?? null,
    numero: e?.documentNo ? String(e.documentNo) : null,
  };
}
