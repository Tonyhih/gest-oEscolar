import { novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, kwanzas } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

export function listaDevedores(d) {
  const doc = novoDocumento({ titulo: 'Propinas em atraso', paisagem: true, margem: 30 });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('PROPINAS E PAGAMENTOS EM ATRASO', { align: 'center' });
  doc.font('Times-Roman').fontSize(10).text(d.turma ? `Turma ${d.turma}` : 'Toda a escola', { align: 'center' });
  doc.moveDown(0.4);
  const total = d.linhas.reduce((s, l) => s + Math.round(l.total * 100), 0) / 100;
  linhaInfo(doc, [['Data', dataCurta(d.hoje)], ['Alunos em dívida', String(d.linhas.length)], ['Total em atraso', kwanzas(total)]], doc.y);
  const larguras = [24, 150, 45, 140, 85, 220, 30];
  tabela(doc, {
    x: esq, y: doc.y + 2, tamanho: 8.5, alturaLinha: 16,
    colunas: [
      { titulo: 'N.º', largura: larguras[0] }, { titulo: 'Aluno', largura: larguras[1], alinhar: 'left' },
      { titulo: 'Turma', largura: larguras[2] }, { titulo: 'Encarregado(a)', largura: larguras[3], alinhar: 'left' },
      { titulo: 'Telefone', largura: larguras[4] }, { titulo: 'Em atraso', largura: larguras[5], alinhar: 'left' },
      { titulo: 'N.º', largura: larguras[6] },
      { titulo: 'Valor', largura: util - larguras.reduce((s, v) => s + v, 0), alinhar: 'right' },
    ],
    linhas: [
      ...d.linhas.map((l, i) => [i + 1, l.nome, l.turma ?? '—', l.encarregado?.nome ?? '—', l.encarregado?.telefone ?? '—',
        l.descricoes, l.cobrancas, kwanzas(l.total)]),
      ['', 'Total', '', '', '', '', d.linhas.reduce((s, l) => s + l.cobrancas, 0), kwanzas(total)],
    ],
    destacar: (li) => li === d.linhas.length,
  });
  doc.font('Times-Roman').fontSize(8).text('Cobranças vencidas e por pagar à data de emissão. N.º = número de cobranças em atraso.', esq);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
