/**
 * Abre a chave privada de uma escola, tal como está guardada em fiscal_chaves.
 * @param {import('../../../infra/facturacao/CofreAberto.js').CofreAberto} cofre
 * @param {Record<string, any>} guardada
 * @param {string} escolaId
 */
export const abrirChave = (cofre, guardada, escolaId) =>
  cofre.abrir(/** @type {any} */ (guardada), { escolaId, nif: guardada.nif, ambiente: guardada.ambiente, impressaoDigital: guardada.impressao_digital });

/** Em ensaio (simulado) a chave não vem da AGT: cria-se uma só para isso, se entretanto ninguém criou outra. */
export async function criarChaveDeEnsaio(chaves, { cofre, gerarChave }, escolaId, nif) {
  const chave = await gerarChave();
  await chaves.guardarDeEnsaio(escolaId, { nif, publica: chave.publica, impressao_digital: chave.impressaoDigital, ...cofre.fechar(chave, { escolaId, nif, ambiente: 'simulado' }) });
}

/**
 * A chave com que a escola assina hoje os pedidos à AGT, já aberta. null se ela ainda não a guardou.
 * @param {import('../../../repositorios/RepositorioChavesFiscais.js').ConsultasChavesFiscais} chaves
 * @param {{ cofre: any, gerarChave: () => Promise<any> }} meios
 */
export async function chaveDeHoje(chaves, { cofre, gerarChave }, escolaId, { nif, ambiente }) {
  let actual = await chaves.emVigor(escolaId, { nif, ambiente });
  if (!actual && ambiente === 'simulado') {
    await criarChaveDeEnsaio(chaves, { cofre, gerarChave }, escolaId, nif);
    actual = await chaves.emVigor(escolaId, { nif, ambiente });
  }
  return actual ? abrirChave(cofre, await chaves.chave(actual.id, escolaId), escolaId) : null;
}

/** Se a escola trocou de chave depois de se ter assinado um pedido com esta: a AGT recusa-o por isso, e com a nova já o aceita. */
export async function chaveTrocada(chaves, chave, escolaId, { nif, ambiente }) {
  return (await chaves.emVigor(escolaId, { nif, ambiente }))?.impressao_digital !== chave.impressaoDigital;
}
