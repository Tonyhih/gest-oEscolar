const MOSTRADOS = 20;

/**
 * O resultado da verificação diária em linhas para os registos. Só levam o código da escola e os números das facturas: nem
 * nomes, nem NIF, nem valores.
 * @param {{ codigo: string, erro?: Error, integra?: boolean, documentos?: number, problemas?: any[] }[]} resultados de VerificarTodasAsEscolas
 * @returns {{ problema: boolean, texto: string }[]}
 */
export function relatarVerificacao(resultados) {
  return resultados.flatMap(({ codigo, erro, integra, documentos, problemas }) => {
    if (erro) return [{ problema: true, texto: `${codigo}: não foi possível verificar (${erro.message}).` }];
    if (integra) return [{ problema: false, texto: `${codigo}: ${documentos} documento(s) conferido(s), sem alterações.` }];
    return [
      { problema: true, texto: `${codigo}: ${problemas.length} problema(s) em ${documentos} documento(s). A emissão desta escola fica parada.` },
      ...problemas.slice(0, MOSTRADOS).map((p) => ({ problema: true, texto: `  ${p.tipo}: ${p.serie}/${p.de}${p.ate === p.de ? '' : ` a ${p.ate}`}` })),
    ];
  });
}
