/**
 * O que dizer ao director quando a AGT rejeita um documento, em vez do código e do texto dela, e o que ele pode fazer:
 *
 * - nif: confirmar o NIF do cliente e emitir outra com o certo, ou como consumidor final;
 * - paragem: resolver primeiro o que parou os envios (a chave, a adesão), e só depois emitir outra;
 * - equipa: o erro é do programa ou dos dados do preçário; sem o corrigir, a AGT volta a rejeitar.
 *
 * Pela documentação da versão 2 da AGT, lida a 27 dez 2026.
 */
const DO_CLIENTE = ['E10', 'E11'];
const DA_FACTURA_ORIGINAL = ['E13', 'E14', 'E41', 'E42'];
const DO_IMPOSTO = ['E18', 'E19', 'E20'];

const TEXTOS = {
  nif: 'A AGT não aceitou o NIF de quem compra. Confirme-o com o encarregado e emita outra factura com o NIF certo, ou sem NIF.',
  paragem: 'O problema não é deste documento, é da ligação da escola à AGT. Resolva primeiro o que parou os envios e depois emita outro.',
  original: 'A AGT não aceitou a ligação à factura original ou o valor devolvido. Avise a equipa do PJschool antes de emitir outra nota.',
  imposto: 'A AGT não aceitou o IVA ou o motivo de isenção de uma linha. Confirme as rubricas em Configuração › Dados fiscais antes de emitir outra.',
  equipa: 'A AGT encontrou um erro no conteúdo do documento. Avise a equipa do PJschool antes de emitir outro: sem corrigir a causa, volta a ser rejeitado.',
};

/**
 * @param {{ codigo: string }[]} erros os que a AGT deu
 * @param {(codigo: string) => string|null} motivoDaParagem o motivo com que o código pára os envios, ou null
 * @returns {{ explicacao: string, accao: 'nif'|'paragem'|'equipa'|'imposto' }}
 */
export function explicarRejeicao(erros, motivoDaParagem) {
  const codigos = erros.map((e) => String(e.codigo).toUpperCase());
  const algum = (lista) => codigos.some((c) => lista.includes(c));
  if (codigos.some((c) => ![null, 'prazo'].includes(motivoDaParagem(c)))) return { explicacao: TEXTOS.paragem, accao: 'paragem' };
  // Só se o NIF for o único problema: com outro, emitir outra vez não chegava
  if (codigos.length && codigos.every((c) => DO_CLIENTE.includes(c))) return { explicacao: TEXTOS.nif, accao: 'nif' };
  if (algum(DA_FACTURA_ORIGINAL)) return { explicacao: TEXTOS.original, accao: 'equipa' };
  if (algum(DO_IMPOSTO)) return { explicacao: TEXTOS.imposto, accao: 'imposto' };
  return { explicacao: TEXTOS.equipa, accao: 'equipa' };
}
