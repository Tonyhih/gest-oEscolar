// Os textos da facturação (RF122): em que ponto está a factura de um pagamento e o que é cada documento.

/** Em que ponto está a factura de um pagamento (dominio/facturacao/SituacaoDaFactura.js, na API). */
export const ESTADOS_PAGAMENTO = {
  a_espera: { texto: 'factura a caminho', classe: 'text-bg-light border' },
  facturado: { texto: 'facturado', classe: 'text-bg-success' },
  recusado: { texto: 'factura recusada pela AGT', classe: 'text-bg-danger' },
  por_anular: { texto: 'nota de crédito a caminho', classe: 'text-bg-warning' },
  anulado: { texto: 'factura anulada', classe: 'text-bg-secondary' },
};

export const TIPOS_DOCUMENTO = { FR: 'Factura-recibo', FA: 'Factura de adiantamento', NC: 'Nota de crédito' };

/** O que se diz ao lado de um documento; vazio quando está tudo bem. */
export const ESTADOS_DOCUMENTO = {
  por_enviar: 'por enviar à AGT', enviado: 'à espera da AGT', parado: 'parada na PJ Facturação', aceite: '', recusado: 'recusada pela AGT', anulado: 'anulada',
};

/** 'FR ENSAIO27/126' → 'FR-ENSAIO27-126.pdf' */
export const nomeFicheiro = (numero) => `${numero.replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`;

/** O estado da ligação, para o director. */
export const ESTADOS_LIGACAO = {
  por_ligar: { texto: 'Por ligar', classe: 'text-bg-secondary' },
  ligada: { texto: 'Ligada', classe: 'text-bg-success' },
  cortada: { texto: 'Desligada na PJ Facturação', classe: 'text-bg-danger' },
  desligada: { texto: 'Desligada', classe: 'text-bg-secondary' },
};

/** O aviso a quem trata dos pagamentos; null se não há nada a dizer. @param {{ estado: string, porEnviar: number, atrasados: number }} a */
export function textoDoAviso(a) {
  if (a.estado === 'cortada') return 'A escola foi desligada na PJ Facturação. Os pagamentos guardam-se, mas não saem facturas até o director a voltar a ligar.';
  if (!a.atrasados) return null;
  return a.atrasados === 1 ? 'Há 1 pagamento sem factura há mais de 3 dias. A lei dá até ao 5.º dia útil.'
    : `Há ${a.atrasados} pagamentos sem factura há mais de 3 dias. A lei dá até ao 5.º dia útil.`;
}
