/**
 * As contas da AGT («Regra de cálculo com arredondamentos», versão 2.0), feitas outra vez a partir do que chega no pedido e
 * sem usar nada do domínio: se as duas contas derem diferente, uma está errada. Fazem-se em inteiros.
 */
const CASAS = 10; // «truncado à 10ª casa decimal»
const UM = 10n ** BigInt(CASAS);
const POR_CENTIMO = UM / 100n;

/** Um número do pedido em unidades da 10.ª casa. @param {number} n */
function decimal(n) {
  const texto = /e/i.test(String(n)) ? n.toFixed(20) : String(n);
  const [inteiros, casas = ''] = texto.split('.');
  return BigInt(inteiros + casas.slice(0, CASAS).padEnd(CASAS, '0'));
}

/** Um valor em cêntimos, ou null se tiver mais de duas casas. @param {number} n @returns {bigint|null} */
export function centimos(n) {
  const d = decimal(n);
  return d % POR_CENTIMO === 0n && Math.abs(n) < 1e15 ? d / POR_CENTIMO : null;
}

const produto = (a, b) => (decimal(a) * decimal(b)) / UM;

/** quantity × preço, cortado ao cêntimo. @returns {bigint} */
export const montanteDaLinha = (quantidade, preco) => produto(quantidade, preco) / POR_CENTIMO;

/** O mesmo, arredondado para cima ao cêntimo. @returns {bigint} */
export const montantePorExcesso = (quantidade, preco) => (produto(quantidade, preco) + POR_CENTIMO - 1n) / POR_CENTIMO;

/** taxPercentage × (quantity × unitPrice), arredondado para cima ao cêntimo. @returns {bigint} */
export function impostoDaLinha(quantidade, preco, taxa) {
  const divisor = POR_CENTIMO * UM * 100n;
  return (produto(quantidade, preco) * decimal(taxa) + divisor - 1n) / divisor;
}
