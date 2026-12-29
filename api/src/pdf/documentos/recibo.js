import { assinaturas, marcaDagua, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, kwanzas, kwanzasPorExtenso, partesData } from '../../util/extenso.js';
import { cabecalhoEscola } from './comum.js';

// ======================================================================
// Recibo de pagamento
// ======================================================================
const METODOS = { numerario: 'Numerário', transferencia: 'Transferência bancária', multicaixa: 'Multicaixa Express', deposito: 'Depósito bancário', outro: 'Outro' };

export function recibo(d) {
  const doc = novoDocumento({ titulo: `Recibo ${d.numeroTexto}`, margem: 50 });
  if (d.anulado) marcaDagua(doc, 'ANULADO');
  cabecalhoEscola(doc, d.escola);
  doc.moveDown(0.4);
  doc.font('Times-Bold').fontSize(16).text(`RECIBO N.º ${d.numeroTexto}`, { align: 'center' });
  doc.moveDown(0.8);
  const larg = doc.page.width - 100;
  // Na quantia os espaços não quebram, para o número não ficar dividido entre duas linhas
  doc.font('Times-Roman').fontSize(11.5).text(
    `Recebemos de ${d.pagador}, referente ao(à) aluno(a) ${d.aluno.nome} (processo n.º ${d.aluno.numeroProcesso}`
    + `${d.aluno.turma ? `, ${d.aluno.turma}` : ''}), a quantia de `, 50, doc.y, { width: larg, align: 'justify', continued: true, lineGap: 3 })
    .font('Times-Bold').text(`${kwanzas(d.valorTotal).replaceAll(' ', '\u00a0')} (${kwanzasPorExtenso(d.valorTotal)})`, { continued: true })
    .font('Times-Roman').text(', pelo pagamento de:');
  doc.moveDown(0.6);
  const comMulta = d.itens.some((i) => i.multa > 0);
  // Um valor nunca sai cortado: as colunas dos valores alargam com o mais comprido (medido a negrito, como o TOTAL)
  // e a descrição fica com o resto da linha, passando para a linha de baixo se não couber.
  const tamanho = 10.5;
  doc.font('Times-Bold').fontSize(tamanho);
  const valores = [d.valorTotal, ...d.itens.flatMap((i) => [i.valor, i.multa, i.valor + i.multa])];
  const largValor = Math.max(75, ...valores.map((v) => Math.ceil(doc.widthOfString(kwanzas(v))) + 8));
  const colunasValor = ['Valor', ...(comMulta ? ['Multa'] : []), 'Subtotal'];
  const r = tabela(doc, {
    x: 50, y: doc.y, tamanho, alturaLinha: 17, textoInteiro: true,
    colunas: [
      { titulo: 'Descrição', largura: larg - largValor * colunasValor.length, alinhar: 'left' },
      ...colunasValor.map((titulo) => ({ titulo, largura: largValor, alinhar: 'right' })),
    ],
    linhas: [
      ...d.itens.map((i) => [i.descricao, kwanzas(i.valor), ...(comMulta ? [i.multa ? kwanzas(i.multa) : '—'] : []), kwanzas(i.valor + i.multa)]),
      ['TOTAL', '', ...(comMulta ? [''] : []), kwanzas(d.valorTotal)],
    ],
    destacar: (li) => li === d.itens.length,
  });
  doc.y = r.fim + 12;
  doc.font('Times-Roman').fontSize(11)
    .text(`Forma de pagamento: ${METODOS[d.metodo] ?? d.metodo}${d.referencia ? ` · Referência: ${d.referencia}` : ''}`, 50, doc.y, { width: larg })
    .text(`Data do pagamento: ${dataCurta(d.data)}`, { width: larg });
  if (d.anulado) doc.moveDown(0.5).font('Times-Bold').fillColor('#b00').text(`RECIBO ANULADO: ${d.anuladoMotivo}`, { width: larg }).fillColor('#000');
  const p = partesData(d.data);
  doc.moveDown(1).font('Times-Roman').text(`${d.escola.municipio ?? '__________'}, aos ${p.dia} de ${p.mes} de ${p.ano}.`, { width: larg });
  assinaturas(doc, [{ titulo: 'Pela Secretaria', nome: d.registadoPor }], { y: doc.y + 24, larguraLinha: 200 });
  rodape(doc, `Recibo n.º ${d.numeroTexto} emitido pelo sistema PJschool. Conserve este recibo.`);
  return paraBuffer(doc);
}
