import { novoDocumento, paraBuffer, rodape } from '../base.js';
import { SITUACOES, emitidoEm, cabecalhoEscola, linhaInfo } from './comum.js';

const TAMANHO = 8.5;
const TRIMESTRES = [1, 2, 3];

/** Assinatura numa só linha: o cargo, a linha para assinar e, se houver, o nome. */
function assinatura(doc, { cargo, nome }, x, y, largura = 190) {
  doc.font('Times-Roman').fontSize(10).text(cargo, x, y, { width: largura, align: 'center' });
  doc.moveTo(x, y + 34).lineTo(x + largura, y + 34).lineWidth(0.6).stroke();
  if (nome) doc.fontSize(9).text(nome, x, y + 38, { width: largura, align: 'center' });
}

// ======================================================================
// Pauta final da Iniciação (RN21): a avaliação em texto dos três trimestres e a situação. Os textos podem ser
// longos (até 2000 caracteres), por isso cada linha cresce com o texto, que nunca é cortado.
// ======================================================================
export function pautaDescritiva(d) {
  const doc = novoDocumento({ titulo: `Pauta final ${d.turma}`, paisagem: true, margem: 30 });
  const margem = doc.page.margins.left;
  const fundo = doc.page.height - doc.page.margins.bottom;
  const fimDoCabecalho = cabecalhoEscola(doc, d.escola);
  assinatura(doc, { cargo: 'Visto: O(A) Director(a) da Escola', nome: d.escola.director }, margem, doc.page.margins.top);
  doc.y = fimDoCabecalho;
  doc.font('Times-Bold').fontSize(13).text('PAUTA FINAL', margem, doc.y, { align: 'center' });
  doc.moveDown(0.3);
  linhaInfo(doc, [['Ano lectivo', d.anoLectivo], ['Turma', d.turma], ['Turno', d.turno], ['Alunos', String(d.linhas.length)]], doc.y);

  const util = doc.page.width - margem * 2;
  const texto = (util - 24 - 180 - 72) / 3;
  const colunas = [
    { titulo: 'N.º', largura: 24 }, { titulo: 'Nome do aluno', largura: 180, alinhar: 'left' },
    ...TRIMESTRES.map((t) => ({ titulo: `${t}.º trimestre`, largura: texto, alinhar: 'left' })), { titulo: 'Situação', largura: 72 },
  ];
  const topo = doc.page.margins.top;
  const alturaDe = (celulas) => Math.max(15, ...celulas.map((c, i) => doc.heightOfString(c, { width: colunas[i].largura - 6 }) + 5));
  const escrever = (celulas, y, { cabecalho = false } = {}) => {
    let tamanho = TAMANHO;
    doc.font(cabecalho ? 'Times-Bold' : 'Times-Roman').fontSize(tamanho);
    let altura = alturaDe(celulas);
    // Uma linha que nem numa folha inteira cabe (textos perto do limite) sai com letra mais pequena, sem cortes
    while (altura > fundo - topo - 15 && tamanho > 4) {
      tamanho -= 0.5;
      doc.fontSize(tamanho);
      altura = alturaDe(celulas);
    }
    // A linha que não cabe no resto da folha passa para a seguinte, com o cabeçalho da tabela repetido
    if (!cabecalho && y + altura > fundo) {
      doc.addPage();
      y = titulos(topo);
      doc.font('Times-Roman').fontSize(tamanho);
    }
    let x = margem;
    celulas.forEach((c, i) => {
      const { largura, alinhar = 'center' } = colunas[i];
      if (cabecalho) doc.save().rect(x, y, largura, altura).fill('#f0f0f0').restore();
      doc.rect(x, y, largura, altura).lineWidth(0.6).stroke('#000');
      doc.fillColor('#000').text(c, x + 3, y + 3, { width: largura - 6, align: cabecalho ? 'center' : alinhar });
      x += largura;
    });
    return y + altura;
  };
  const titulos = (y) => escrever(colunas.map((c) => c.titulo), y, { cabecalho: true });

  let y = titulos(doc.y + 2);
  d.linhas.forEach((l, i) => {
    y = escrever([String(i + 1), l.nome, ...TRIMESTRES.map((t) => l.avaliacoes[t]?.replace(/\s+/g, ' ').trim() || '—'), SITUACOES[l.situacao] ?? ''], y);
  });

  const transitam = d.linhas.filter((l) => l.situacao === 'transita').length;
  if (y + 100 > fundo) { doc.addPage(); y = doc.page.margins.top; }
  doc.font('Times-Roman').fontSize(8).text(`Transitam: ${transitam} · Pendentes: ${d.linhas.length - transitam}`, margem, y + 8);
  assinatura(doc, { cargo: 'O(A) Professor(a)' }, (doc.page.width - 190) / 2, y + 34);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
