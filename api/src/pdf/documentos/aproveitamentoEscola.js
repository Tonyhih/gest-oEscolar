import { assinaturas, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, nota } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

export function aproveitamentoEscola(d) {
  const doc = novoDocumento({ titulo: `Aproveitamento ${d.trimestre}.º trimestre` });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  const p = (v) => (v === null || v === undefined ? '—' : `${v} %`);
  const fraca = (v) => v !== null && v !== undefined && v < 50;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('RELATÓRIO DE APROVEITAMENTO', { align: 'center' });
  doc.font('Times-Roman').fontSize(10).text(`${d.trimestre}.º trimestre`, { align: 'center' });
  doc.moveDown(0.4);
  linhaInfo(doc, [['Ano lectivo', d.anoLectivo], ['Trimestre', `${d.trimestre}.º`], ['Data', dataCurta(d.hoje)]], doc.y);
  const e = d.aproveitamento.escola;
  const l = d.lancamento;
  doc.font('Times-Roman').fontSize(10).text(
    `Positivas na escola: ${e.positivas} de ${e.avaliados} médias trimestrais (${p(e.percentagem)}). `
    + `Notas lançadas: ${p(l?.percentagem)}; ${l?.turmasPublicadas ?? 0} de ${l?.turmas ?? 0} turmas publicaram o trimestre. `
    + `Alunos em risco: ${d.emRisco}.`, esq, doc.y, { width: util });
  doc.moveDown(0.6);

  doc.font('Times-Bold').fontSize(11).text('Resumo por classe', esq);
  doc.moveDown(0.2);
  const classes = d.aproveitamento.classes;
  tabela(doc, {
    x: esq, y: doc.y, tamanho: 9,
    colunas: [
      { titulo: 'Classe', largura: util - 5 * 70, alinhar: 'left' }, { titulo: 'Turmas', largura: 70 }, { titulo: 'Notas', largura: 70 },
      { titulo: 'Positivas', largura: 70 }, { titulo: '% positivas', largura: 70 }, { titulo: 'Média', largura: 70 },
    ],
    linhas: classes.map((k) => [k.designacao, k.turmas, k.avaliados, k.positivas, p(k.percentagem), nota(k.media)]),
    destacar: (li, ci) => ci === 4 && fraca(classes[li].percentagem),
  });

  for (const k of classes) {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 120) doc.addPage();
    doc.font('Times-Bold').fontSize(11).text(k.designacao, esq);
    doc.moveDown(0.2);
    if (!k.disciplinas.length) {
      doc.font('Times-Italic').fontSize(9).text('Ainda sem médias trimestrais lançadas.', esq);
      doc.moveDown(0.5);
      continue;
    }
    tabela(doc, {
      x: esq, y: doc.y, tamanho: 9,
      colunas: [
        { titulo: 'Disciplina', largura: util - 4 * 70, alinhar: 'left' }, { titulo: 'Notas', largura: 70 },
        { titulo: 'Positivas', largura: 70 }, { titulo: '% positivas', largura: 70 }, { titulo: 'Média', largura: 70 },
      ],
      linhas: k.disciplinas.map((x) => [`${x.nome} (${x.sigla})`, x.avaliados, x.positivas, p(x.percentagem), nota(x.media)]),
      destacar: (li, ci) => ci === 3 && fraca(k.disciplinas[li].percentagem),
    });
  }

  if (d.aproveitamento.maisFracas.length) {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 120) doc.addPage();
    doc.font('Times-Bold').fontSize(11).text('Disciplinas com menos positivas', esq);
    doc.font('Times-Roman').fontSize(10);
    for (const x of d.aproveitamento.maisFracas) {
      doc.text(`• ${x.classe} – ${x.nome}: ${x.positivas} de ${x.avaliados} positivas (${p(x.percentagem)}), média ${nota(x.media)}.`, esq + 8, doc.y, { width: util - 8 });
    }
  }
  doc.font('Times-Roman').fontSize(8).text('Médias trimestrais (MT) dos alunos com a matrícula activa. A negrito, as percentagens de positivas abaixo de 50 %.', esq, doc.y + 6, { width: util });
  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  assinaturas(doc, [{ titulo: 'O(A) Subdirector(a) Pedagógico(a)' }, { titulo: 'O(A) Director(a)', nome: d.escola.director }]);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}

// ======================================================================
// Finanças: lista de devedores e relatório do mês
// ======================================================================
