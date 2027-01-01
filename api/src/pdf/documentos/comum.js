// Partes comuns aos documentos em PDF (Fase 3, F3.1): o que mais de um documento usa. Cada documento está no seu
// ficheiro desta pasta e o catálogo (catalogo.js) junta-os para o trabalhador do PoolPdf.
import { cabecalho } from '../base.js';
import { dataCurta } from '../../util/extenso.js';

export const SITUACOES = { transita: 'Transita', nao_transita: 'Não transita', pendente: 'Pendente', concluido: 'Concluído' };

export const emitidoEm = (d) => `Emitido pelo sistema PJschool em ${dataCurta(d.hoje)}.`;

/** Cabeçalho das escolas: República, Governo da Província e nome da escola (como no termo). */
export const cabecalhoEscola = (doc, escola, { cinzenta = false } = {}) => cabecalho(doc, [
  { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 10 },
  { texto: `GOVERNO DA PROVÍNCIA ${escola.provincia ? `DE ${escola.provincia.toUpperCase()}` : ''}`.trim(), negrito: true, tamanho: 10 },
  { texto: escola.nome.toUpperCase(), negrito: true, tamanho: 10 },
], { tamanhoInsignia: 34, cinzenta });

export function linhaInfo(doc, pares, y) {
  const util = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const passo = util / pares.length;
  pares.forEach(([rotulo, valor], i) => {
    doc.font('Times-Bold').fontSize(10).text(`${rotulo}: `, doc.page.margins.left + passo * i, y, { continued: true });
    doc.font('Times-Roman').text(valor || '—');
  });
  doc.y = y + 16;
}

/** O vermelho das negativas (mini-pauta, pautas e mapas). */
export const VERMELHO = '#c00000';

/** O espaço a preencher à mão quando falta um dado (certificados e declarações). */
export const LACUNA = '____________________';

export const ou = (v, lacuna = LACUNA) => (v === null || v === undefined || v === '' ? lacuna : v);
