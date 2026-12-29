/**
 * O que uma nota de crédito faz à factura, com a palavra que a lei manda escrever nela: «anulação» ou «rectificação» (Decreto
 * Presidencial n.º 71/25, artigo 8.º, n.º 5). A que abate um adiantamento (n.º 10) também a leva: rectifica a factura de adiantamento.
 */
export const NATUREZAS = Object.freeze({ anulacao: 'Anulação', rectificacao: 'Rectificação' });

/** A AGT só tem um campo de texto para isto, com 60 caracteres: a palavra vai à frente do motivo. */
const MAXIMO_DA_AGT = 60;
const antes = (natureza) => `${NATUREZAS[natureza]}: `;

/** Quantos caracteres pode ter o motivo, para caber com qualquer das duas palavras. */
export const MOTIVO_MAXIMO = MAXIMO_DA_AGT - Math.max(...Object.keys(NATUREZAS).map((n) => antes(n).length));

/** O motivo como segue para a AGT. @param {{ natureza: string, motivo: string }} nota */
export function motivoComNatureza({ natureza, motivo }) {
  if (!Object.hasOwn(NATUREZAS, natureza)) throw new TypeError(`Natureza de nota de crédito desconhecida: ${natureza}`);
  return antes(natureza) + motivo;
}
