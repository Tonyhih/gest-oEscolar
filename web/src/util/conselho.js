// Conselho de notas no ecrã: os nomes dos estados e o que o voto mostra. As contas do voto são da API.

export const ESTADOS_CONSELHO = Object.freeze({
  por_abrir: { texto: 'Por realizar', classe: 'text-bg-secondary' },
  aberto: { texto: 'Acta aberta', classe: 'text-bg-warning' },
  fechado: { texto: 'Acta fechada', classe: 'text-bg-success' },
});

/** O voto é o que falta à média final para a nota mínima; uma nota positiva, ou sem média final, não se vota. */
export const votoNecessario = (calculada, minima) => (calculada === null || calculada === undefined || calculada >= minima ? 0 : minima - calculada);

/** No 3.º trimestre das classes de exame do ensino geral só há MAC (não há provas do trimestre). */
const soMac = (pauta, k) => k === 2 && pauta.classeDeExame && !pauta.tecnico;

/** As colunas de um trimestre na mini-pauta do conselho (k: 0 a 2). */
export function colunasDoTrimestre(pauta, k) {
  return [
    ...[0, 1, 2, 3, 4].map((i) => ({ chave: `av${i + 1}`, nome: `AV${i + 1}`, titulo: `Avaliação contínua ${i + 1}`, tipo: 'av' })),
    { chave: 'mac', nome: 'MAC', titulo: 'Média das avaliações contínuas', tipo: 'media' },
    ...(soMac(pauta, k) ? [] : [
      { chave: 'cpp', nome: pauta.tecnico ? 'CP1' : 'NPP', titulo: pauta.tecnico ? 'Classificação da 1.ª prova' : 'Nota da prova do professor', tipo: 'prova' },
      { chave: 'cp2', nome: pauta.tecnico ? 'CP2' : 'NPT', titulo: pauta.tecnico ? 'Classificação da 2.ª prova' : 'Nota da prova trimestral', tipo: 'prova' },
    ]),
    { chave: 'mt', nome: 'MT', titulo: 'Média trimestral', tipo: 'media' },
  ];
}

const valor = (trimestre, ac, chave) => (chave.startsWith('av') ? ac?.[Number(chave.slice(2)) - 1] : trimestre?.[chave]) ?? null;

/**
 * A nota de uma célula: a do professor e, só quando o voto a mudou, a que ficou com o voto.
 * @returns {{ nota: number|null, comVoto: number|null }}
 */
export function celulaDoTrimestre(linha, k, chave) {
  const nota = valor(linha.trimestres?.[k], linha.avaliacoes?.[k], chave);
  const ajustado = linha.ajuste?.trimestres?.[k];
  const comVoto = ajustado ? valor(ajustado, ajustado.ac, chave) : null;
  return { nota, comVoto: comVoto === nota ? null : comVoto };
}
