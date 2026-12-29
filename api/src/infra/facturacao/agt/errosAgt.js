import { motivoDoCodigo } from '../codigosAgt.js';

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
    motivo: motivoDoCodigo(codigo),
    numero: e?.documentNo ? String(e.documentNo) : null,
  };
}
