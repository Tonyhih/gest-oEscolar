/**
 * Abre a chave privada de uma escola, tal como está guardada em fiscal_chaves.
 * @param {import('../../../infra/facturacao/CofreAberto.js').CofreAberto} cofre
 * @param {Record<string, any>} guardada
 * @param {string} escolaId
 */
export const abrirChave = (cofre, guardada, escolaId) =>
  cofre.abrir(/** @type {any} */ (guardada), { escolaId, nif: guardada.nif, ambiente: guardada.ambiente, impressaoDigital: guardada.impressao_digital });
