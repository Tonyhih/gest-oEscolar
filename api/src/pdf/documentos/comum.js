// Partes comuns aos documentos em PDF (Fase 3, F3.1): o que mais de um documento usa. Cada documento está no seu
// ficheiro desta pasta e o catálogo (catalogo.js) junta-os para o trabalhador do PoolPdf.
import { cabecalho } from '../base.js';
import { dataCurta } from '../../util/extenso.js';
import qrcode from 'qrcode-generator';

export const SITUACOES = { transita: 'Transita', nao_transita: 'Não transita', pendente: 'Pendente', concluido: 'Concluído' };

export const emitidoEm = (d) => `Emitido pelo sistema PJschool em ${dataCurta(d.hoje)}.`;

/** Cabeçalho das escolas: República, Governo da Província e nome da escola (como no termo). */
export const cabecalhoEscola = (doc, escola) => cabecalho(doc, [
  { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 10 },
  { texto: `GOVERNO DA PROVÍNCIA ${escola.provincia ? `DE ${escola.provincia.toUpperCase()}` : ''}`.trim(), negrito: true, tamanho: 10 },
  { texto: escola.nome.toUpperCase(), negrito: true, tamanho: 10 },
], { tamanhoInsignia: 34 });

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

/**
 * Código QR e código de verificação (decisão 7; DP 227/25, art. 8.º, n.º 3), no canto superior direito da primeira
 * página (o visto fica no esquerdo): o QR abre a página pública de verificação do PJschool. Os documentos sem código
 * (rascunhos e os emitidos antes) não levam nada.
 */
export function blocoVerificacao(doc, d, { lado = 54 } = {}) {
  if (!d.codigoVerificacao || !d.enderecoVerificacao) return;
  const qr = qrcode(0, 'M');
  qr.addData(d.enderecoVerificacao);
  qr.make();
  const n = qr.getModuleCount();
  const modulo = lado / n;
  const pagina = doc.bufferedPageRange().start;
  doc.switchToPage(pagina);
  const x = doc.page.width - doc.page.margins.right - lado;
  const y = Math.max(14, doc.page.margins.top - 22);
  doc.save().fillColor('#000');
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) doc.rect(x + c * modulo, y + r * modulo, modulo, modulo).fill();
  }
  doc.restore();
  let sitio = '';
  try { sitio = new URL(d.enderecoVerificacao).host; } catch { sitio = ''; }
  doc.font('Helvetica').fontSize(6).fillColor('#333')
    .text(d.codigoVerificacao, x - 20, y + lado + 2, { width: lado + 20, align: 'right', lineBreak: false })
    .text(`Verificar: ${sitio}`, x - 40, y + lado + 9, { width: lado + 40, align: 'right', lineBreak: false });
  doc.fillColor('#000');
}
