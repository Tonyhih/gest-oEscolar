import { assinaturas, marcaDagua, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, dataHoraAngola, nota } from '../../util/extenso.js';
import { emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

// ======================================================================
// Relatório do conselho de notas (fim do ano, uma turma)
// ======================================================================
/** Quem pode autorizar o conselho (a direcção pedagógica). */
const CARGOS = { director: 'director(a) da escola', subdirector_pedagogico: 'subdirector(a) pedagógico(a)' };

export function relatorioConselho(d) {
  const doc = novoDocumento({ titulo: `Relatório do conselho de notas ${d.turma}` });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('RELATÓRIO DO CONSELHO DE NOTAS', { align: 'center' });
  doc.moveDown(0.4);
  linhaInfo(doc, [['Ano lectivo', d.anoLectivo], ['Turma', d.turma], ['Turno', d.turno]], doc.y);
  linhaInfo(doc, [['Director(a) de turma', d.directorTurma], ['Data do conselho', dataCurta(d.conselho?.data)]], doc.y);
  const estados = { por_abrir: 'Por realizar', aberto: 'Acta aberta (provisório)', fechado: 'Acta fechada' };
  linhaInfo(doc, [['Estado', estados[d.estado]]], doc.y);
  // O relatório é autorizado com a acta fechada: diz quem libertou o conselho, para que dia, e quem fechou a acta
  const linhaLonga = (rotulo, valor) => {
    doc.font('Times-Bold').fontSize(10).text(`${rotulo}: `, esq, doc.y, { continued: true, width: util });
    doc.font('Times-Roman').text(valor);
    doc.y += 4;
  };
  const aut = d.autorizacao;
  if (aut) {
    const cargo = CARGOS[aut.perfil] ? `, ${CARGOS[aut.perfil]}` : '';
    linhaLonga('Conselho autorizado por', `${aut.por}${cargo}, em ${dataHoraAngola(aut.em)}, para o dia ${dataCurta(aut.dia)}`);
  }
  if (d.estado === 'fechado') {
    linhaLonga('Acta fechada por', `${d.conselho?.fechadoPor ?? '—'}, em ${dataHoraAngola(d.conselho?.fechadoEm)}`);
  }

  const secao = (titulo) => {
    // Espaço para o título, o cabeçalho e a primeira linha de uma tabela: nunca ficam sozinhos no fim da página
    if (doc.y > doc.page.height - doc.page.margins.bottom - 130) doc.addPage();
    doc.moveDown(0.5);
    doc.font('Times-Bold').fontSize(11).text(titulo, esq, doc.y);
    doc.y += 2;
  };
  const sexo = (c) => [c.total, c.M, c.F];
  const pct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
  const m = d.movimento;
  const a = d.aproveitamento;

  secao('1. Movimento de alunos e aproveitamento');
  tabela(doc, {
    x: esq, y: doc.y,
    colunas: [{ titulo: '', largura: 215, alinhar: 'left' }, { titulo: 'MF', largura: 60 }, { titulo: 'M', largura: 60 }, { titulo: 'F', largura: 60 }],
    linhas: [
      ['Matriculados', ...sexo(m.matriculados)],
      ['Desistentes', ...sexo(m.desistentes)],
      ['Transferidos', ...sexo(m.transferidos)],
      ['Avaliados', ...sexo(m.avaliados)],
      ['Aprovados (transitam)', ...sexo(a.aprovados)],
      ['Reprovados (não transitam)', ...sexo(a.reprovados)],
      ['Sem nota final (pendentes)', ...sexo(a.pendentes)],
    ],
  });
  doc.font('Times-Roman').fontSize(9)
    .text(`Percentagem de aprovados (sobre os avaliados): ${pct(a.percentagemAprovados)}.`
      + (m.anuladas ? ` Matrículas anuladas por erro, não contadas: ${m.anuladas}.` : ''), esq);

  secao('2. Votos do conselho de notas');
  const v = d.votos;
  tabela(doc, {
    x: esq, y: doc.y,
    colunas: [{ titulo: '', largura: 335, alinhar: 'left' }, { titulo: 'Total', largura: 60 }],
    linhas: [
      ['Alunos votados', v.alunosVotados],
      ['Notas votadas (aluno e disciplina)', v.disciplinasVotadas],
      ['Valores votados', v.valoresVotados],
      ['Alunos que transitam graças aos votos', v.aprovadosPorVoto.length],
    ],
  });
  if (v.lista.length) {
    tabela(doc, {
      x: esq, y: doc.y, tamanho: 8.5, textoInteiro: true,
      colunas: [
        { titulo: 'Aluno', largura: 150, alinhar: 'left' }, { titulo: 'Disciplina', largura: 52 },
        { titulo: 'Média', largura: 34 }, { titulo: 'Voto', largura: 34 }, { titulo: 'Em cada AV', largura: 56 }, { titulo: 'Final', largura: 36 },
        { titulo: 'Justificação', largura: util - 362, alinhar: 'left' },
      ],
      linhas: v.lista.map((x) => [x.aluno, x.sigla, x.notaCalculada, `+${x.valores}`, x.acrescimo ? `+${nota(x.acrescimo)}` : '—', x.notaFinal,
        x.justificacao ?? '']),
    });
    doc.font('Times-Roman').fontSize(8).text('Média: a que resulta das notas do professor. Final: a que fica com o voto. O voto entra nas avaliações contínuas (AV) dos três trimestres, '
      + 'até ao máximo da escala; as provas e as notas lançadas pelo professor não mudam e ficam guardadas.', esq, doc.y, { width: util });
  }
  if (d.notasAlteradas?.length) {
    secao('Notas alteradas pelo director de turma no conselho');
    tabela(doc, {
      x: esq, y: doc.y, tamanho: 8.5, textoInteiro: true,
      colunas: [
        { titulo: 'Aluno', largura: 150, alinhar: 'left' }, { titulo: 'Disciplina', largura: 52 }, { titulo: 'Trimestre', largura: 48 },
        { titulo: 'Nota', largura: 36 }, { titulo: 'Era', largura: 36 }, { titulo: 'Ficou', largura: 36 },
        { titulo: 'Justificação', largura: util - 358, alinhar: 'left' },
      ],
      linhas: d.notasAlteradas.map((x) => [x.aluno, x.sigla, x.trimestre ? `${x.trimestre}.º` : '—', x.campo,
        x.de === null ? '—' : nota(x.de), x.para === null ? '—' : nota(x.para), x.justificacao ?? '']),
    });
  }

  secao('3. Resultados por disciplina');
  tabela(doc, {
    x: esq, y: doc.y, tamanho: 8.5, textoInteiro: true,
    colunas: [
      { titulo: 'Disciplina', largura: 165, alinhar: 'left' }, { titulo: 'Avaliados', largura: 55 },
      { titulo: 'Positivas', largura: 55 }, { titulo: 'Negativas', largura: 55 }, { titulo: '% positivas', largura: 60 },
      { titulo: 'Votos', largura: 45 }, { titulo: 'Valores', largura: 45 },
    ],
    linhas: d.porDisciplina.map((x) => [`${x.nome}${x.chave ? ' *' : ''}`, x.avaliados, x.positivas, x.negativas,
      pct(x.percentagemPositivas), x.alunosVotados, x.valoresVotados]),
  });
  doc.font('Times-Roman').fontSize(8).text('* Disciplina-chave.', esq);

  secao('4. Alunos');
  const lista = (titulo, itens) => {
    doc.font('Times-Bold').fontSize(9.5).text(`${titulo}: `, esq, doc.y, { continued: true, width: util });
    doc.font('Times-Roman').text(itens.length ? itens.join('; ') : 'nenhum.');
    doc.moveDown(0.2);
  };
  lista('Não transitam', d.reprovados.map((r) => `${r.aluno} (${r.motivos.join(' ')})`));
  lista('Transitam graças aos votos', v.aprovadosPorVoto);
  lista('Desistentes', d.desistentes.map((x) => (x.motivo ? `${x.aluno} (${x.motivo})` : x.aluno)));
  lista('Transferidos', d.transferidos);
  if (d.pendentes.length) lista('Sem nota final', d.pendentes);

  secao('5. Presenças e observações');
  lista('Professores presentes', d.presentes);
  doc.font('Times-Bold').fontSize(9.5).text('Observações: ', esq, doc.y, { continued: true, width: util });
  doc.font('Times-Roman').text(d.conselho?.observacoes || '—');

  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  assinaturas(doc, [{ titulo: 'O(A) Director(a) de Turma', nome: d.directorTurma }, { titulo: 'O(A) Director(a) da Escola', nome: d.escola.director }]);
  if (d.estado !== 'fechado') {
    // Marca de água em todas as páginas enquanto a acta não estiver fechada
    const paginas = doc.bufferedPageRange();
    for (let i = paginas.start; i < paginas.start + paginas.count; i += 1) {
      doc.switchToPage(i);
      marcaDagua(doc, 'PROVISÓRIO');
    }
  }
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}

// ======================================================================
// Lista da turma para a reunião de pais (director de turma)
// ======================================================================
