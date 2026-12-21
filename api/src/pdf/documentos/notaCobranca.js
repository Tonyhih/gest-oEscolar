import { assinaturas, cabecalho, marcaDagua, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, kwanzas, kwanzasPorExtenso, nota } from '../../util/extenso.js';

// ======================================================================
// Nota de cobrança da plataforma PJschool à escola (alunos matriculados × preço por aluno)
// ======================================================================
export function notaCobranca(d) {
  const doc = novoDocumento({ titulo: `Nota de cobrança ${d.numeroTexto} ${d.escola.nome}`, margem: 50 });
  if (d.estado === 'paga') marcaDagua(doc, 'PAGA');
  const x = 50;
  const larg = doc.page.width - 100;
  cabecalho(doc, [
    { texto: 'PJSCHOOL', negrito: true, tamanho: 16 },
    { texto: 'Sistema de Gestão Escolar · Administração da Plataforma', tamanho: 10 },
  ], { insignia: false });
  doc.moveDown(0.6);
  doc.font('Times-Bold').fontSize(15).text(`NOTA DE COBRANÇA N.º ${d.numeroTexto}`, x, doc.y, { width: larg, align: 'center' });
  doc.moveDown(1);

  doc.font('Times-Bold').fontSize(11).text('Para: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.escola.nome);
  const local = [d.escola.municipio, d.escola.provincia].filter(Boolean).join(', ');
  if (d.escola.codigo || local) doc.text([d.escola.codigo && `Código ${d.escola.codigo}`, local].filter(Boolean).join(' · '), x, doc.y, { width: larg });
  doc.moveDown(0.4);
  doc.font('Times-Bold').text('Data de emissão: ', x, doc.y, { continued: true }).font('Times-Roman').text(dataCurta(new Date(d.emitidaEm).toISOString()));
  doc.font('Times-Bold').text('Referência: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.referencia);
  if (d.anoLectivo) doc.font('Times-Bold').text('Ano lectivo: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.anoLectivo);
  doc.moveDown(0.8);

  const r = tabela(doc, {
    x, y: doc.y, tamanho: 10.5, alturaLinha: 18,
    colunas: [
      { titulo: 'Descrição', largura: larg - 290, alinhar: 'left' },
      { titulo: 'Alunos', largura: 70, alinhar: 'right' },
      { titulo: 'Preço por aluno', largura: 105, alinhar: 'right' },
      { titulo: 'Total', largura: 115, alinhar: 'right' },
    ],
    linhas: [
      ['Utilização do PJschool: alunos matriculados', String(d.alunos), kwanzas(d.precoAluno), kwanzas(d.total)],
      ['TOTAL A PAGAR', '', '', kwanzas(d.total)],
    ],
    destacar: (li) => li === 1,
  });
  doc.y = r.fim + 12;
  doc.font('Times-Roman').fontSize(11).text(`Valor por extenso: ${kwanzasPorExtenso(d.total)}.`, x, doc.y, { width: larg, align: 'justify' });
  doc.moveDown(0.5);
  doc.fontSize(10).fillColor('#333').text(
    `Os alunos contados são os que tinham matrícula activa no ano lectivo activo da escola no dia em que esta nota foi gerada.`,
    x, doc.y, { width: larg, align: 'justify' }).fillColor('#000');
  if (d.observacao) {
    doc.moveDown(0.5);
    doc.font('Times-Bold').fontSize(11).text('Observação: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.observacao, { width: larg });
  }
  doc.moveDown(0.8);
  if (d.estado === 'paga') {
    doc.font('Times-Bold').fontSize(12).fillColor('#0a6b2d').text(`PAGA em ${dataCurta(d.pagoEm)}.`, x, doc.y, { width: larg }).fillColor('#000');
  } else {
    doc.font('Times-Bold').fontSize(12).text('Estado: por pagar.', x, doc.y, { width: larg });
  }
  assinaturas(doc, [{ titulo: 'Pela Administração da Plataforma PJschool', nome: d.emitidaPor }], { y: doc.y + 30, larguraLinha: 220 });
  rodape(doc, `Nota de cobrança ${d.numeroTexto} gerada pelo sistema PJschool em ${dataCurta(d.hoje)}.`);
  return paraBuffer(doc);
}
