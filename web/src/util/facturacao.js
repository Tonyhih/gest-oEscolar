// Textos da facturação electrónica: os códigos vêm da API (dominio/facturacao/DadosFiscais.js).

export const REGIMES_IVA = { geral: 'Regime Geral', simplificado: 'Regime Simplificado', exclusao: 'Regime de Exclusão' };

export const MODOS = {
  factura_recibo: 'Factura-recibo quando se paga',
  factura_e_recibo: 'Factura todos os meses e recibo quando se paga',
};

/** O que falta para a escola poder facturar. */
export const EM_FALTA = {
  dados_fiscais: 'Gravar os dados fiscais da escola.',
  codigo_actividade: 'Indicar o código de actividade.',
  adesao_agt: 'Aderir à facturação electrónica na AGT e indicar aqui a data.',
  estabelecimento: 'Registar pelo menos um estabelecimento activo.',
  codigo_estabelecimento: 'Indicar o código que a AGT deu ao estabelecimento.',
};
