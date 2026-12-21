import { assinaturas, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { nota } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

export function mapaGeralUnico(d) {
  const doc = novoDocumento({ titulo: `Mapa geral ${d.turma}`, paisagem: true, margem: 30 });
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('MAPA GERAL DE AVALIAÇÃO', { align: 'center' });
  doc.moveDown(0.4);
  linhaInfo(doc, [['Ano lectivo', d.anoLectivo], ['Turma', d.turma], ['Turno', d.turno]], doc.y);
  if (d.professor) linhaInfo(doc, [['Professor(a)', d.professor], ['Director(a) de turma', d.directorTurma]], doc.y);
  const subcolunas = ['T1', 'T2', 'T3', d.nomeFinal];
  const n = d.disciplinas.length;
  // A largura de cada nota encolhe com o número de disciplinas, para caber numa página A4 deitada
  const largura = Math.max(20, Math.min(36, Math.floor((782 - 22 - 130) / (n * 4))));
  const nome = 782 - 22 - n * 4 * largura;
  const tamanho = largura < 26 ? 7 : 8.5;
  const valores = (l) => d.disciplinas.flatMap((x) => [...l.notas[x.id].mts, l.notas[x.id].final]);
  const fmt = (l) => d.disciplinas.flatMap((x) => {
    const c = l.notas[x.id];
    return [...c.mts.map((v) => nota(v)), c.final === null ? '' : `${c.final}${c.votos ? 'v' : ''}`];
  });
  const linhas = d.linhas.map((l, i) => [i + 1, l.aluno.nome, ...fmt(l)]);
  linhas.push(['', 'Média da turma', ...d.disciplinas.flatMap((x) => [...d.medias[x.id].mts, d.medias[x.id].final].map((v) => nota(v)))]);
  tabela(doc, {
    x: 30, y: doc.y + 4, tamanho,
    cabecalhoExtra: [[{ texto: '', colunas: 2 }, ...d.disciplinas.map((x) => ({ texto: x.sigla, colunas: 4 }))]],
    colunas: [
      { titulo: 'N.º', largura: 22 }, { titulo: 'Nome do aluno', largura: nome, alinhar: 'left' },
      ...d.disciplinas.flatMap(() => subcolunas.map((titulo) => ({ titulo, largura }))),
    ],
    linhas,
    destacar: (li, ci) => {
      if (li === d.linhas.length) return true; // a linha das médias
      const v = valores(d.linhas[li])[ci - 2];
      return v !== null && v !== undefined && Number(v) < d.notaMinimaAprovacao;
    },
  });
  const legenda = [
    'T1, T2, T3 = média de cada trimestre (MT)',
    d.classeDeExame ? 'CF = classificação final (CAP × 0,4 + PF × 0,6), arredondada' : `${d.nomeFinal} = (MT1 + MT2 + MT3) / 3, arredondada`,
    d.disciplinas.map((x) => `${x.sigla} = ${x.nome}`).join(', '),
  ].join(' · ');
  const votada = d.linhas.some((l) => Object.values(l.notas).some((c) => c.votos)) ? ' · v = com valores votados no conselho de notas' : '';
  doc.font('Times-Roman').fontSize(8).text(`${legenda} · escala 0–${d.escala} · as negativas estão a negrito${votada}.`, 30);
  assinaturas(doc, [
    ...(d.professor ? [{ titulo: 'O(A) Professor(a)', nome: d.professor }] : []),
    { titulo: 'O(A) Director(a) de Turma', nome: d.directorTurma },
  ]);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}

// ======================================================================
// Aproveitamento da escola num trimestre (reunião pedagógica)
// ======================================================================
