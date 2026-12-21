import { novoDocumento, paraBuffer, rodape } from '../base.js';
import { dataCurta } from '../../util/extenso.js';
import { cabecalhoEscola } from './comum.js';

// ======================================================================
// Nota de pedido de redefinição da palavra-passe do director: o director assina, carimba e entrega à
// administração da plataforma, que a anexa quando redefine a palavra-passe.
// ======================================================================
const MOTIVOS_PEDIDO = [
  'Esqueci a palavra-passe.',
  'A conta ficou bloqueada por tentativas falhadas.',
  'Suspeito que outra pessoa conhece a palavra-passe.',
  'Outro motivo: ______________________________________________',
];

export function pedidoPalavraPasseDirector(d) {
  const doc = novoDocumento({ titulo: `Pedido de redefinição de palavra-passe ${d.director.nome}`, margem: 55 });
  const x = 55;
  const larg = doc.page.width - 110;
  cabecalhoEscola(doc, d.escola);
  doc.moveDown(0.6);
  doc.font('Times-Bold').fontSize(15).text('PEDIDO DE REDEFINIÇÃO DE PALAVRA-PASSE', { align: 'center' });
  doc.font('Times-Roman').fontSize(11).text('Conta de Director(a) no sistema PJschool', { align: 'center' });
  doc.moveDown(1.2);
  doc.font('Times-Bold').fontSize(12).text('À Administração da Plataforma PJschool', x, doc.y, { width: larg });
  doc.moveDown(0.8);

  const daEscola = /^escola/i.test(d.escola.nome) ? 'da' : /^(col[eé]gio|complexo|instituto|liceu)/i.test(d.escola.nome) ? 'do' : 'da escola';
  const conta = [d.director.nomeUtilizador && `nome de utilizador ${d.director.nomeUtilizador}`, d.director.email && `email ${d.director.email}`]
    .filter(Boolean).join(' e ');
  doc.font('Times-Roman').fontSize(12).text(
    `Eu, ${d.director.nome}, Director(a) ${daEscola} ${d.escola.nome}${conta ? `, com a conta de ${conta}` : ''}, `
    + 'venho por este meio solicitar a redefinição da palavra-passe da minha conta de Director(a) no sistema PJschool.',
    x, doc.y, { width: larg, align: 'justify', lineGap: 4 });

  doc.moveDown(1);
  doc.font('Times-Bold').fontSize(12).text('Motivo (assinale com X):', x, doc.y, { width: larg });
  doc.moveDown(0.4);
  for (const motivo of MOTIVOS_PEDIDO) {
    const y = doc.y;
    doc.rect(x + 6, y + 1, 10, 10).lineWidth(0.7).stroke();
    doc.font('Times-Roman').fontSize(12).text(motivo, x + 24, y, { width: larg - 24 });
    doc.moveDown(0.35);
  }

  doc.moveDown(0.6);
  doc.font('Times-Roman').fontSize(12).text('Telefone para contacto: ______________________________', x, doc.y, { width: larg });
  doc.moveDown(1);
  doc.text(
    'Tomei conhecimento de que a palavra-passe actual deixa de servir, de que as sessões abertas da minha conta '
    + 'terminam e de que recebo uma palavra-passe provisória, que tenho de trocar no primeiro acesso.',
    x, doc.y, { width: larg, align: 'justify', lineGap: 4 });
  doc.moveDown(1);
  doc.text(`${d.escola.municipio ?? '__________'}, aos ____ de ____________________ de ________.`, x, doc.y, { width: larg });

  // Assinatura à esquerda, espaço para o carimbo à direita
  const y = doc.y + 30;
  const largAssinatura = 220;
  doc.font('Times-Roman').fontSize(10).text('O(A) Director(a)', x, y, { width: largAssinatura, align: 'center' });
  doc.moveTo(x, y + 44).lineTo(x + largAssinatura, y + 44).lineWidth(0.6).stroke();
  doc.fontSize(9).text(`${d.director.nome} (assinatura)`, x, y + 48, { width: largAssinatura, align: 'center' });
  const largCarimbo = 170;
  const xc = x + larg - largCarimbo;
  doc.save().dash(3, { space: 3 }).rect(xc, y - 4, largCarimbo, 90).lineWidth(0.6).stroke().restore();
  doc.fontSize(9).fillColor('#666').text('Carimbo da escola', xc, y + 36, { width: largCarimbo, align: 'center' });
  doc.fillColor('#000');

  rodape(doc, `Nota gerada pelo sistema PJschool em ${dataCurta(d.hoje)}. `
    + 'Válida só com a assinatura do(a) Director(a) e o carimbo da escola. A palavra-passe provisória é entregue só ao próprio Director(a).');
  return paraBuffer(doc);
}
