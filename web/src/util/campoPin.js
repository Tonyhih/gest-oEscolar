// O campo do PIN mostra um «•» por algarismo e nunca tem os algarismos (components/CampoPin.vue).
export const PONTO = '•';

/**
 * O que se escreveu no campo passa a PIN: os pontos que ficaram são os algarismos que já lá estavam (do início,
 * porque se escreve e apaga no fim), e os algarismos novos juntam-se a seguir. O resto (letras, espaços) não conta.
 */
export function pinEscrito(anterior, escrito, tamanho) {
  const mantidos = Math.min(escrito.split(PONTO).length - 1, anterior.length);
  return (anterior.slice(0, mantidos) + escrito.replace(/\D/g, '')).slice(0, tamanho);
}
