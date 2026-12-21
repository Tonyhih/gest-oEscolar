import { assinaturas, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { nota } from '../../util/extenso.js';
import { SITUACOES, emitidoEm, cabecalhoEscola, linhaInfo, ou } from './comum.js';

// ======================================================================
// Pauta trimestral ou final da turma
// ======================================================================
export function pauta(d) {
  const doc = novoDocumento({ titulo: `Pauta ${d.final ? 'final' : `${d.trimestre}.º trimestre`} ${d.turma}`, paisagem: true, margem: 30 });
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text(d.final ? 'PAUTA FINAL' : `PAUTA DO ${d.trimestre}.º TRIMESTRE`, { align: 'center' });
  doc.moveDown(0.3);
  linhaInfo(doc, [['Ano lectivo', d.anoLectivo], ['Turma', d.turma], ['Turno', d.turno], ['Alunos', String(d.linhas.length)]], doc.y);

  const util = doc.page.width - 60;
  const fixas = 24 + 180 + 34 + (d.final ? 72 : 0);
  const larguraDisc = Math.max(30, Math.min(52, (util - fixas) / Math.max(d.disciplinas.length, 1)));
  tabela(doc, {
    x: 30, y: doc.y + 2, tamanho: 8.5,
    colunas: [
      { titulo: 'N.º', largura: 24 }, { titulo: 'Nome do aluno', largura: 180, alinhar: 'left' },
      ...d.disciplinas.map((s) => ({ titulo: s.chave ? `${s.sigla}*` : s.sigla, largura: larguraDisc })),
      { titulo: 'Neg.', largura: 34 }, ...(d.final ? [{ titulo: 'Situação', largura: 72 }] : []),
    ],
    linhas: d.linhas.map((l, i) => [i + 1, l.nome, ...d.disciplinas.map((s) => (d.final
      ? `${nota(l.notas[s.sigla], 0)}${l.votos?.[s.sigla] ? ' (v)' : ''}` : nota(l.notas[s.sigla]))),
      l.negativas, ...(d.final ? [SITUACOES[l.situacao] ?? ''] : [])]),
    destacar: (li, ci) => {
      const s = d.disciplinas[ci - 2];
      const v = s && d.linhas[li].notas[s.sigla];
      return v !== null && v !== undefined && v < d.notaMinima;
    },
  });
  const nota1 = d.disciplinas.some((s) => s.chave) ? '* Disciplina-chave. ' : '';
  const regra = d.final
    ? (d.classeDeExame ? 'Classe de exame: CF = MFD × 40% + exame × 60%; transita só com todas as disciplinas positivas.'
      : 'Nota final = média das três MT, arredondada à unidade.')
    : 'MT = (MAC + NPP + NPT) / 3.';
  const votada = d.final && d.linhas.some((l) => Object.keys(l.votos ?? {}).length) ? ' (v) Nota com valores votados no conselho de notas.' : '';
  doc.font('Times-Roman').fontSize(8).text(`${nota1}${regra} As negativas estão a negrito.${votada}`, 30);
  if (d.final) {
    const c = d.linhas.reduce((a, l) => ({ ...a, [l.situacao]: (a[l.situacao] ?? 0) + 1 }), {});
    doc.text(`Transitam: ${(c.transita ?? 0) + (c.concluido ?? 0)} · Não transitam: ${c.nao_transita ?? 0} · Pendentes: ${c.pendente ?? 0}`, 30);
  }
  assinaturas(doc, [{ titulo: 'O(A) Director(a) de Turma', nome: d.directorTurma }, { titulo: 'O(A) Director(a) da Escola', nome: d.escola.director }]);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
