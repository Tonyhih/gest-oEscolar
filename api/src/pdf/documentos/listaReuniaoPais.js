import { assinaturas, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { nota } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

export function listaReuniaoPais(d) {
  const doc = novoDocumento({ titulo: `Reunião de encarregados ${d.turma}` });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('REUNIÃO DE ENCARREGADOS DE EDUCAÇÃO', { align: 'center' });
  doc.font('Times-Roman').fontSize(10).text('Lista de presenças', { align: 'center' });
  doc.moveDown(0.4);
  linhaInfo(doc, [['Ano lectivo', d.anoLectivo], ['Turma', d.turma], ['Turno', d.turno]], doc.y);
  linhaInfo(doc, [['Director(a) de turma', d.directorTurma], ['Data', '____ / ____ / ________']], doc.y);
  doc.moveDown(0.3);
  const larguras = [24, 150, 140, 82];
  tabela(doc, {
    x: esq, y: doc.y, alturaLinha: 24, tamanho: 9,
    colunas: [
      { titulo: 'N.º', largura: larguras[0] }, { titulo: 'Nome do aluno', largura: larguras[1], alinhar: 'left' },
      { titulo: 'Encarregado(a) de educação', largura: larguras[2], alinhar: 'left' }, { titulo: 'Telefone', largura: larguras[3] },
      { titulo: 'Assinatura', largura: util - larguras.reduce((s, v) => s + v, 0) },
    ],
    linhas: d.linhas.map((l, i) => [i + 1, l.aluno, l.encarregado || '—', l.telefone || '—', '']),
  });
  doc.font('Times-Roman').fontSize(9).text(`Alunos: ${d.linhas.length}. Assuntos tratados e observações no verso.`, esq);
  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  assinaturas(doc, [{ titulo: 'O(A) Director(a) de Turma', nome: d.directorTurma }]);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}

// ======================================================================
// Mapa geral, visão única: todas as disciplinas, MT dos 3 trimestres e nota final
// ======================================================================
