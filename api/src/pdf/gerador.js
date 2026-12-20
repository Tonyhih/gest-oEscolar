// Os documentos em PDF, gerados fora da thread principal (PoolPdf). Tem as mesmas funções de
// pdf/documentos.js, todas assíncronas: os serviços importam daqui e não de documentos.js.
import { poolPdf } from './PoolPdf.js';
import { ligacaoDoPedido } from '../infra/pedido-actual.js';

// Os dados já foram lidos: o pedido devolve a ligação à base de dados antes de esperar pelo trabalhador
const documento = (nome) => async (dados) => {
  await ligacaoDoPedido()?.pausar();
  return poolPdf().gerar(nome, dados);
};

export const miniPautaModelo = documento('miniPautaModelo');
export const pauta = documento('pauta');
export const termo = documento('termo');
export const certificado = documento('certificado');
export const declaracao = documento('declaracao');
export const recibo = documento('recibo');
export const relatorioConselho = documento('relatorioConselho');
export const listaReuniaoPais = documento('listaReuniaoPais');
export const mapaGeralUnico = documento('mapaGeralUnico');
export const aproveitamentoEscola = documento('aproveitamentoEscola');
export const listaDevedores = documento('listaDevedores');
export const listaCredenciais = documento('listaCredenciais');
export const pedidoPalavraPasseDirector = documento('pedidoPalavraPasseDirector');
export const notaCobranca = documento('notaCobranca');
export const relatorioFinanceiro = documento('relatorioFinanceiro');
export const boletim = documento('boletim');
