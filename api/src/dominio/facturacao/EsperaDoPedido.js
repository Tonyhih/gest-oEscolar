const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const DIA = 24 * 60 * MINUTO;

/** Quanto se espera depois de cada tentativa falhada, até meia hora. */
const ESPERAS = [5 * SEGUNDO, 15 * SEGUNDO, MINUTO, 5 * MINUTO, 15 * MINUTO, 30 * MINUTO];
/** O que só uma pessoa resolve não se resolve em segundos. */
const ESPERA_POR_ALGUEM = 10 * MINUTO;

/** Quando se repete um pedido à PJ Facturação e quando se avisa a escola. */
export const EsperaDoPedido = {
  /** Enquanto um pedido está a ser feito, mais ninguém lhe pega. Se o servidor cair a meio, volta a tentar-se depois disto. */
  RESERVA_MS: 2 * MINUTO,

  /**
   * A assinatura de um pedido vale 5 minutos. Um que ficou sem resposta ainda pode chegar dentro desse tempo, e só depois
   * se sabe se deu ou não uma factura.
   */
  ATE_CADUCAR_MS: 5.5 * MINUTO,

  /** @param {number} tentativas as já feitas @param {{ porAlguem?: boolean }} [opcoes] porAlguem: falta uma pessoa fazer alguma coisa */
  depoisDe(tentativas, { porAlguem = false } = {}) {
    const espera = ESPERAS[Math.min(Math.max(tentativas, 1), ESPERAS.length) - 1];
    return porAlguem ? Math.max(espera, ESPERA_POR_ALGUEM) : espera;
  },

  /** A factura é devida até ao 5.º dia útil: ao fim de 3 dias ainda há tempo de resolver. */
  atrasado: (criadoEm, agora) => agora.getTime() - new Date(criadoEm).getTime() >= 3 * DIA,
};
