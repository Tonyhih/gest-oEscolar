/**
 * O que a documentação da AGT deixa em aberto (versão 2.0, lida a 27 dez 2026). O simulador não dá nada disto por certo: cada
 * ponto é uma regra que se muda ao criá-lo, com o valor que nos parece mais provável. Quando a AGT responder, ou nos testes
 * com ela, acerta-se aqui e vêem-se logo os testes que deixam de passar.
 */
export const REGRAS = Object.freeze({
  /** O typ do cabeçalho das assinaturas: o texto dela diz JWT e os exemplos trazem JOSE. */
  tiposDoCabecalho: Object.freeze(['JWT', 'JOSE']),
  /** Uma tabela limita jwsDocumentSignature a 256 caracteres; o texto ao lado diz que o tamanho varia com a chave. null: sem limite. */
  limiteDaAssinatura: null,
  /** signatureVersion é obrigatório numa tabela e não vem em nenhum exemplo. */
  exigeVersaoDaAssinatura: false,
  /** O texto manda assinar também os totais; a assinatura do exemplo dela não os tem. */
  totaisNaAssinatura: true,
  /** O E40 só está descrito para a assinatura do pedido: não se diz que código dá a de uma factura. */
  codigoDaAssinatura: 'E40',
  /** Uma chave trocada no portal deixa de valer. Não se diz o que acontece ao que se assinou antes e só chega depois. */
  aceitaChaveAnterior: false,
  /** A regra de cálculo da linha usa unitPrice (com o desconto); o texto do erro E21 fala em unitPriceBase (sem ele). */
  precoDaLinha: 'unitPrice',
  /** O débito de uma linha: a tabela dos campos manda arredondá-lo para cima ao cêntimo, e a regra de cálculo cortá-lo como o crédito. */
  debitoPorExcesso: false,
  /** Diz que confere se o número corrigido (rejectedDocumentNo) foi mesmo rejeitado, mas não com que código o recusa. */
  codigoDoCorrigido: 'E99',
  /** Não há código para um imposto de linha mal calculado: vai o de «outro erro não detalhado». */
  codigoDoImposto: 'E99',
  /** Os erros do pedido inteiro (programa, contribuinte, data) tanto podem vir na hora como só ao perguntar o resultado. */
  recusaNaHora: true,
  /** O «período permitido» da data do pedido (E06), em horas. Não se diz qual é. null: não se confere. */
  prazoDoPedidoHoras: null,
  /** O indicador de contingência entra na assinatura do pedido de uma série: o exemplo tem-no, a tabela não. */
  indicadorNaAssinatura: true,
});

/** @param {Partial<typeof REGRAS>} mudadas */
export function regrasCom(mudadas = {}) {
  const desconhecidas = Object.keys(mudadas).filter((r) => !Object.hasOwn(REGRAS, r));
  if (desconhecidas.length) throw new TypeError(`Regras do simulador desconhecidas: ${desconhecidas.join(', ')}`);
  return Object.freeze({ ...REGRAS, ...mudadas });
}
