import { assinaturas, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { nota } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

export function boletim(d) {
  const doc = novoDocumento({ titulo: `Boletim ${d.trimestre}.º trimestre ${d.aluno.nome}` });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  const hoje = d.hoje ?? new Date().toISOString().slice(0, 10);
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('BOLETIM DE NOTAS', { align: 'center' });
  doc.font('Times-Roman').fontSize(10).text(`${d.trimestre}.º trimestre · ano lectivo ${d.matricula.anoLectivo}`, { align: 'center' });
  doc.moveDown(0.5);
  linhaInfo(doc, [['Aluno(a)', d.aluno.nome], ['N.º de processo', d.aluno.numeroProcesso]], doc.y);
  linhaInfo(doc, [['Turma', d.matricula.turma], ['Director(a) de turma', d.matricula.directorTurma]], doc.y);
  doc.moveDown(0.4);

  const negativa = (v) => v !== null && v !== undefined && Number(v) < d.notaMinima;
  const colunasMt = d.trimestres.map((t) => ({ titulo: `${t}.º T`, largura: 52 }));
  const comFinal = !!d.finais;
  const larguraFixa = colunasMt.length * 52 + (comFinal ? 52 : 0) + 2 * 62;
  const medias = d.trimestres.map((_, i) => {
    const v = d.disciplinas.map((x) => x.mts[i]).filter((x) => x !== null && x !== undefined).map(Number);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  });
  tabela(doc, {
    x: esq, y: doc.y, tamanho: 10,
    colunas: [
      { titulo: 'Disciplina', largura: util - larguraFixa, alinhar: 'left' }, ...colunasMt,
      ...(comFinal ? [{ titulo: 'Final', largura: 52 }] : []),
      { titulo: 'F. just.', largura: 62 }, { titulo: 'F. injust.', largura: 62 },
    ],
    linhas: [
      ...d.disciplinas.map((x, i) => [`${x.nome} (${x.sigla})`, ...x.mts.map((v) => nota(v) || '—'),
        ...(comFinal ? [d.finais[i] ?? '—'] : []), x.justificadas, x.injustificadas]),
      ['Média', ...medias.map((v) => nota(v) || '—'), ...(comFinal ? [''] : []), '', ''],
    ],
    destacar: (li, ci) => {
      const x = d.disciplinas[li];
      if (!x) return true; // linha da média
      if (ci >= 1 && ci <= d.trimestres.length) return negativa(x.mts[ci - 1]);
      return comFinal && ci === d.trimestres.length + 1 && negativa(d.finais[li]);
    },
  });
  doc.moveDown(0.4);
  if (d.situacao) {
    const s = { transita: 'Transita', nao_transita: 'Não transita', pendente: 'Pendente' }[d.situacao.situacao] ?? '';
    doc.font('Times-Bold').fontSize(11).text(`Situação no fim do ano: ${s}`, esq);
    if (d.situacao.motivos?.length && d.situacao.situacao !== 'transita') {
      doc.font('Times-Roman').fontSize(10).text(d.situacao.motivos.join(' '), esq, doc.y, { width: util });
    }
    doc.moveDown(0.3);
  }
  doc.font('Times-Roman').fontSize(8).text(
    `Médias trimestrais (MT) publicadas pela escola. A negrito, as notas abaixo de ${d.notaMinima} valores e a média de cada trimestre.`,
    esq, doc.y + 4, { width: util });
  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  assinaturas(doc, [{ titulo: 'O(A) Director(a) de Turma', nome: d.matricula.directorTurma }, { titulo: 'O(A) Encarregado(a) de Educação' }]);
  rodape(doc, emitidoEm({ hoje }));
  return paraBuffer(doc);
}
