import { assinaturas, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { kwanzas } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola } from './comum.js';

const METODOS_CURTOS = { numerario: 'Numerário', transferencia: 'Transferência', multicaixa: 'Multicaixa Express', deposito: 'Depósito', outro: 'Outro' };

export function relatorioFinanceiro(d) {
  const doc = novoDocumento({ titulo: `Relatório financeiro ${d.mes}` });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('RELATÓRIO FINANCEIRO MENSAL', { align: 'center' });
  doc.font('Times-Roman').fontSize(10).text(d.nomeMes, { align: 'center' });
  doc.moveDown(0.5);
  const variacao = d.variacao === null ? 'sem recebimentos no mês anterior' : `${d.variacao > 0 ? '+' : ''}${d.variacao} % face a ${d.nomeMesAnterior}`;
  tabela(doc, {
    x: esq, y: doc.y, tamanho: 9.5, alturaLinha: 17,
    colunas: [{ titulo: 'Resumo', largura: util - 200, alinhar: 'left' }, { titulo: 'Valor', largura: 200, alinhar: 'right' }],
    linhas: [
      ['Total recebido no mês', kwanzas(d.totalRecebido)],
      ...(d.devolvido ? [['Devolvido com notas de crédito, já descontado', `${kwanzas(d.devolvido.total)} (${d.devolvido.notas})`]] : []),
      ['Recibos emitidos', String(d.pagamentos)],
      [`Recebido em ${d.nomeMesAnterior}`, `${kwanzas(d.anterior.totalRecebido)} (${variacao})`],
      ['Multas por atraso cobradas', kwanzas(d.multas)],
      ['Recibos anulados no mês', `${d.anulados.recibos} (${kwanzas(d.anulados.total)})`],
      ['Em atraso hoje', `${kwanzas(d.emAtraso)} · ${d.alunosEmDivida} aluno${d.alunosEmDivida === 1 ? '' : 's'}`],
      ['Por cobrar (vencido e por vencer)', kwanzas(d.pendente)],
    ],
  });
  const secao = (titulo, linhas, rotulo) => {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 120) doc.addPage();
    doc.font('Times-Bold').fontSize(11).text(titulo, esq);
    doc.moveDown(0.2);
    if (!linhas.length) { doc.font('Times-Italic').fontSize(9).text('Sem recebimentos neste mês.', esq); doc.moveDown(0.6); return; }
    const total = linhas.reduce((s, l) => s + Math.round(l.total * 100), 0) / 100;
    tabela(doc, {
      x: esq, y: doc.y, tamanho: 9.5, alturaLinha: 16,
      colunas: [{ titulo: rotulo, largura: util - 280, alinhar: 'left' }, { titulo: '% do total', largura: 80 }, { titulo: 'Valor', largura: 200, alinhar: 'right' }],
      linhas: [...linhas.map((l) => [l.nome, total ? `${Math.round((100 * l.total) / total)} %` : '—', kwanzas(l.total)]), ['Total', '100 %', kwanzas(total)]],
      destacar: (li) => li === linhas.length,
    });
  };
  secao('Por método de pagamento', d.porMetodo.map((x) => ({ nome: `${METODOS_CURTOS[x.metodo] ?? x.metodo} (${x.pagamentos})`, total: x.total })), 'Método (recibos)');
  secao('Por classe', d.porClasse, 'Classe');
  secao('Por rubrica', d.porRubrica, 'Rubrica');
  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  assinaturas(doc, [{ titulo: 'O(A) Subdirector(a) Administrativo(a)' }, { titulo: 'O(A) Director(a)', nome: d.escola.director }]);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}

// ======================================================================
// Boletim do trimestre (portal do aluno e do encarregado)
// ======================================================================
