import { novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, nota } from '../../util/extenso.js';
import { SITUACOES, emitidoEm, cabecalhoEscola } from './comum.js';

// ======================================================================
// Termo de frequência e aproveitamento (modelo da escola, A4 paisagem, dois anos lado a lado)
// ======================================================================
export function termo(d) {
  const doc = novoDocumento({ titulo: `Termo de frequência e aproveitamento ${d.aluno.nome}`, paisagem: true, margem: 28 });
  cabecalhoEscola(doc, d.escola);
  const esq = 28;
  const larg = doc.page.width - 56;
  let y = doc.y;
  doc.font('Times-Roman').fontSize(10).text('DIRECTOR(A) DA ESCOLA', esq + 20, y);
  doc.text(`PROCESSO N.º ${d.aluno.numeroProcesso}`, esq, y, { width: larg - 20, align: 'right' });
  doc.text(d.escola.director ?? '', esq + 20, y + 16);

  // Caixa da fotografia
  const foto = { x: esq + larg - 80, y: y + 18, w: 72, h: 86 };
  doc.rect(foto.x, foto.y, foto.w, foto.h).lineWidth(0.6).stroke();
  doc.fontSize(7).fillColor('#777').text('Fotografia', foto.x, foto.y + foto.h / 2 - 4, { width: foto.w, align: 'center' }).fillColor('#000');

  y += 40;
  const a = d.aluno;
  const linhas = [
    ['Nome', a.nome],
    ['Filiação', [a.nomePai, a.nomeMae].filter(Boolean).join(' e de ') || ''],
    ['Nascido(a) aos', `${dataCurta(a.dataNascimento)}   Município: ${a.municipioNaturalidade ?? ''}   Província: ${a.provinciaNaturalidade ?? ''}`],
    ['Encarregado de Educação', `${d.encarregado?.nome ?? ''}   Morada: ${a.morada ?? ''}   Telefone: ${d.encarregado?.telefone ?? a.telefone ?? ''}`],
  ];
  for (const [r, v] of linhas) {
    doc.font('Times-Bold').fontSize(10).text(`${r}: `, esq, y, { continued: true, width: larg - 100 });
    doc.font('Times-Roman').text(v);
    y += 15;
  }
  y = Math.max(y, foto.y + foto.h) + 6;
  doc.font('Times-Bold').fontSize(13).text('TERMO DE FREQUÊNCIA E APROVEITAMENTO', esq, y, { width: larg, align: 'center' });
  y += 22;

  const metade = (larg - 20) / 2;
  d.anos.forEach((ano, i) => {
    const x = esq + i * (metade + 20);
    doc.font('Times-Roman').fontSize(9.5)
      .text(`ANO LECTIVO ${ano?.anoLectivo ?? '20____/____'}`, x, y)
      .text(`CLASSE ${ano?.classe ?? '____'}   TURMA ${ano?.turma ?? '____'}   N.º ${ano?.numero ?? '____'}`, x, y + 13);
    doc.font('Times-Bold').fontSize(10).text('CLASSIFICAÇÃO', x, y + 28, { width: metade, align: 'center' });
    const disciplinas = ano?.disciplinas ?? d.disciplinasVazias;
    const r = tabela(doc, {
      x, y: y + 42, tamanho: 7.5, alturaLinha: 13,
      colunas: [
        { titulo: 'Disciplinas', largura: 92, alinhar: 'left' },
        { titulo: 'Ct 1', largura: 24 }, { titulo: 'F', largura: 16 }, { titulo: 'Ct 2', largura: 24 }, { titulo: 'F', largura: 16 },
        { titulo: 'Ct 3', largura: 24 }, { titulo: 'F', largura: 16 }, { titulo: 'CAP', largura: 26 }, { titulo: 'CPE', largura: 26 },
        { titulo: 'CF', largura: 24 }, { titulo: 'OBS', largura: metade - 288 },
      ],
      linhas: disciplinas.map((s) => [s.nome, nota(s.ct[0]), s.f[0] || '', nota(s.ct[1]), s.f[1] || '', nota(s.ct[2]), s.f[2] || '',
        nota(s.cap), nota(s.cpe), nota(s.cf, 0), s.obs ?? '']),
    });
    if (ano?.situacao) doc.font('Times-Bold').fontSize(9).text(`Resultado: ${SITUACOES[ano.situacao]}`, x, r.fim + 4);
    doc.font('Times-Roman').fontSize(9.5).text('O DIRECTOR DE TURMA', x, r.fim + 20, { width: metade, align: 'center' });
    doc.moveTo(x + metade / 2 - 85, r.fim + 50).lineTo(x + metade / 2 + 85, r.fim + 50).lineWidth(0.6).stroke();
    if (ano?.directorTurma) doc.fontSize(8.5).text(ano.directorTurma, x, r.fim + 53, { width: metade, align: 'center' });
  });
  doc.font('Times-Roman').fontSize(7).text('Ct – classificação trimestral · F – faltas · CAP – classificação anual · CPE – classificação da prova de exame · CF – classificação final',
    esq, doc.page.height - 48, { width: larg, align: 'center' });
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
