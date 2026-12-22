// Catálogo dos documentos em PDF (Fase 3, F3.1): o nome com que o PoolPdf pede cada documento e a função que o
// desenha. Cada documento está no seu ficheiro desta pasta; um documento novo entra aqui (aberto a extensão: o
// trabalhador e o gerador não mudam).
import { miniPautaModelo } from './miniPautaModelo.js';
import { pauta } from './pauta.js';
import { termo } from './termo.js';
import { certificado } from './certificado.js';
import { declaracao } from './declaracao.js';
import { pedidoPalavraPasseDirector } from './pedidoPalavraPasseDirector.js';
import { notaCobranca } from './notaCobranca.js';
import { recibo } from './recibo.js';
import { relatorioConselho } from './relatorioConselho.js';
import { listaReuniaoPais } from './listaReuniaoPais.js';
import { mapaGeralUnico } from './mapaGeralUnico.js';
import { aproveitamentoEscola } from './aproveitamentoEscola.js';
import { listaDevedores } from './listaDevedores.js';
import { listaCredenciais } from './listaCredenciais.js';
import { relatorioFinanceiro } from './relatorioFinanceiro.js';
import { boletim } from './boletim.js';
import { termoExame } from './termoExame.js';
import { finalistasDiploma } from './finalistasDiploma.js';

export const CATALOGO = Object.freeze({
  miniPautaModelo,
  pauta,
  termo,
  certificado,
  declaracao,
  pedidoPalavraPasseDirector,
  notaCobranca,
  recibo,
  relatorioConselho,
  listaReuniaoPais,
  mapaGeralUnico,
  aproveitamentoEscola,
  listaDevedores,
  listaCredenciais,
  relatorioFinanceiro,
  boletim,
  termoExame,
  finalistasDiploma,
});

export { miniPautaModelo, pauta, termo, certificado, declaracao, pedidoPalavraPasseDirector, notaCobranca, recibo, relatorioConselho, listaReuniaoPais, mapaGeralUnico, aproveitamentoEscola, listaDevedores, listaCredenciais, relatorioFinanceiro, boletim, termoExame, finalistasDiploma };
