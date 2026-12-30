import { assinaturas, cabecalho, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { nota } from '../../util/extenso.js';
import { emitidoEm, VERMELHO } from './comum.js';

// ======================================================================
// Mini-pauta (modelo da escola): uma disciplina, uma turma, os três trimestres e o Perfil de Aproveitamento.
// A do trimestre vem preenchida até esse trimestre; a do 3.º e a final trazem também a classificação final
// (CF; MF no técnico; CAP, PF e CF nas classes de exame).
// ======================================================================
const TITULOS_MINI_PAUTA = {
  primario: 'MINI-PAUTA PARA O ENSINO PRIMÁRIO',
  tecnico: 'MINI-PAUTA PARA O ENSINO SECUNDÁRIO TÉCNICO-PROFISSIONAL',
  geral: 'MINI-PAUTA PARA O ENSINO SECUNDÁRIO GERAL',
};

const ROMANOS = ['I', 'II', 'III'];

/** Rótulo e valor sublinhado, como nos campos a preencher do modelo: «DISCIPLINA: ____» */
function campo(doc, rotulo, valor, x, y, largura) {
  doc.font('Helvetica').fontSize(9.5).text(`${rotulo} `, x, y, { lineBreak: false });
  const xv = x + doc.widthOfString(`${rotulo} `);
  doc.font('Helvetica-Bold').text(valor ?? '', xv + 2, y, { width: largura - (xv - x) - 2, lineBreak: false, ellipsis: true });
  doc.moveTo(xv, y + 11).lineTo(x + largura, y + 11).lineWidth(0.5).stroke();
}

/** Perfil de Aproveitamento de cada trimestre, com as assinaturas do professor e do director de turma. */
function perfilAproveitamento(doc, d, margem, larg) {
  doc.addPage();
  let y = margem;
  doc.font('Helvetica-Bold').fontSize(12).text('Perfil de Aproveitamento', margem, y, { width: larg, align: 'center' });
  doc.font('Helvetica').fontSize(9).text(`${d.disciplina.nome} · ${d.classe}.ª classe · Turma ${d.turmaNome} · Ano lectivo ${d.anoLectivo}`,
    margem, y + 15, { width: larg, align: 'center' });
  y += 34;
  const grupos = [
    ['Alunos matriculados', 'matriculados'], ['Alunos sem avaliação', 'semAvaliacao'], ['Reprovados por faltas', null],
    ['Anulações de matrícula', 'anulados'], ['Alunos transferidos', 'transferidos'], ['Alunos avaliados', 'avaliados'],
    ['N.º de positivas', 'positivas'], ['N.º de negativas', 'negativas'], ['% +', 'percPositivas'], ['% -', 'percNegativas'],
  ];
  const lr = 50;
  const lp = (larg - lr) / (grupos.length * 2);
  const hG = 20;
  const hS = 11;
  const hL = 12;
  const caixa = (texto, x, yy, w, h, { negrito = false, tamanho = 7, alinhar = 'center', corTexto = '#000' } = {}) => {
    doc.rect(x, yy, w, h).lineWidth(0.5).stroke('#000');
    doc.font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(tamanho).fillColor(corTexto);
    const ht = doc.heightOfString(texto, { width: w - 4, align: alinhar });
    doc.text(texto, x + 2, yy + Math.max(1, (h - ht) / 2), { width: w - 4, align: alinhar, height: h });
    doc.fillColor('#000');
  };
  for (const bloco of d.perfil) {
    const altura = 14 + hG + hS + bloco.linhas.length * hL + 48;
    if (y + altura > doc.page.height - margem - 10) { doc.addPage(); y = margem; }
    doc.font('Helvetica-Bold').fontSize(9.5).text(`${ROMANOS[bloco.trimestre - 1]} Trimestre`, margem, y);
    y += 14;
    // Cabeçalho: grupos e MF / F
    caixa('', margem, y, lr, hG + hS);
    grupos.forEach(([titulo], i) => {
      const x = margem + lr + i * 2 * lp;
      caixa(titulo, x, y, 2 * lp, hG, { tamanho: 6.5 });
      caixa('MF', x, y + hG, lp, hS, { tamanho: 6.5 });
      caixa('F', x + lp, y + hG, lp, hS, { tamanho: 6.5 });
    });
    y += hG + hS;
    for (const l of bloco.linhas) {
      caixa(l.rotulo, margem, y, lr, hL, { tamanho: 7.5, alinhar: 'left', negrito: true });
      grupos.forEach(([, chave], i) => {
        const par = chave ? l[chave] : [null, null];
        const pct = chave?.startsWith('perc');
        par.forEach((v, j) => caixa(v === null || v === undefined ? '' : `${v}${pct ? '%' : ''}`,
          margem + lr + (2 * i + j) * lp, y, lp, hL, { tamanho: 7.5, corTexto: chave === 'negativas' || chave === 'percNegativas' ? VERMELHO : '#000' }));
      });
      y += hL;
    }
    // Assinaturas: O(a) Professor(a) e O(a) Director(a) de Turma
    const ys = y + 8;
    [['O(a) Professor(a)', d.professor, margem + 60], ['O(a) Director(a) de Turma', d.directorTurma, margem + larg - 300]].forEach(([t, nome, x]) => {
      doc.font('Helvetica').fontSize(8.5).text(t, x, ys, { width: 240, align: 'center' });
      doc.moveTo(x + 10, ys + 26).lineTo(x + 230, ys + 26).lineWidth(0.5).stroke();
      if (nome) doc.fontSize(7.5).text(nome, x, ys + 28, { width: 240, align: 'center' });
    });
    y = ys + 44;
  }
}

export function miniPautaModelo(d) {
  const margem = 28;
  const doc = novoDocumento({ titulo: `Mini-pauta ${d.final ? 'final' : `${d.ate}.º trimestre`} ${d.disciplina.sigla} ${d.turma}`,
    paisagem: true, margem });
  const larg = doc.page.width - 2 * margem;
  cabecalho(doc, [
    { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 9 },
    { texto: 'MINISTÉRIO DA EDUCAÇÃO', negrito: true, tamanho: 9 },
    { texto: d.escola.nome.toUpperCase(), negrito: true, tamanho: 9, espaco: 3 },
    { texto: TITULOS_MINI_PAUTA[d.ciclo === 'primario' ? 'primario' : d.tecnico ? 'tecnico' : 'geral'], negrito: true, tamanho: 12 },
  ], { tamanhoInsignia: 30 });

  // DISCIPLINA · Classe · Turma · Ano lectivo
  const yInfo = doc.y;
  campo(doc, 'DISCIPLINA:', d.disciplina.nome, margem, yInfo, 300);
  campo(doc, 'Classe', `${d.classe}.ª`, margem + 330, yInfo, 90);
  campo(doc, 'Turma', d.turmaNome, margem + 440, yInfo, 130);
  campo(doc, 'Ano lectivo', d.anoLectivo, margem + 600, yInfo, larg - 600);
  doc.y = yInfo + 20;

  // Tabela dos alunos: N.º | Nome do Aluno | Sexo | I, II e III Trimestre (MAC, provas, MT) | MFD [PF, CF]
  const lc = 30;
  const fim = [{ campo: 'media', titulo: d.nomeMedia, largura: 34 },
    ...(d.exame ? [{ campo: 'pf', titulo: 'PF', largura: 30 }, { campo: 'cf', titulo: 'CF', largura: 32 }] : [])];
  const nTrim = d.colunasTrimestre.reduce((s, g) => s + g.length, 0);
  const larguraNome = larg - 22 - 26 - nTrim * lc - fim.reduce((s, c) => s + c.largura, 0);
  const colunas = [
    { titulo: 'N.º', largura: 22 }, { titulo: 'Nome do Aluno', largura: larguraNome, alinhar: 'left' }, { titulo: 'Sexo', largura: 26 },
    ...d.colunasTrimestre.flatMap((g) => g.map((c) => ({ titulo: c.titulo, largura: lc }))),
    ...fim.map((c) => ({ titulo: c.titulo, largura: c.largura })),
  ];
  const valores = (l) => [
    ...d.colunasTrimestre.flatMap((g, k) => g.map((c) => l.trimestres[k]?.[c.campo] ?? null)),
    ...fim.map((c) => l[c.campo]),
  ];
  // A última coluna (MFD nas classes normais, CF nas de exame) é a nota final: arredondada, com os votos do conselho
  const texto = (l) => valores(l).map((v, i, todos) => {
    if (v === null || v === undefined) return '';
    return i === todos.length - 1 ? `${nota(v, 0)}${l.votos ? ' (v)' : ''}` : nota(v);
  });
  const yTabela = doc.y;
  const r = tabela(doc, {
    x: margem, y: yTabela, tamanho: 8, alturaLinha: 13, fonte: 'Helvetica',
    cabecalhoExtra: [[{ texto: '', colunas: 3 },
      ...d.colunasTrimestre.map((g, k) => ({ texto: `${ROMANOS[k]} Trimestre`, colunas: g.length })),
      // Com uma só coluna, «Classificação» não cabe
      { texto: !d.comClassificacao ? '' : fim.length > 1 ? 'Classificação' : 'Final', colunas: fim.length }]],
    colunas,
    linhas: d.linhas.map((l, i) => [i + 1, l.nome, l.sexo ?? '', ...texto(l)]),
    cor: (li, ci) => {
      if (ci < 3) return undefined;
      const v = valores(d.linhas[li])[ci - 3];
      return v !== null && v !== undefined && Number(v) < d.notaMinima ? VERMELHO : undefined;
    },
  });

  // «Ass.»: uma linha de assinatura por baixo de cada trimestre (como no modelo)
  let yAss = r.fim + 16;
  if (yAss > doc.page.height - margem - 40) { doc.addPage(); yAss = margem + 10; }
  doc.font('Helvetica').fontSize(8.5).text('Ass.', margem, yAss - 9);
  let xg = margem + 22 + larguraNome + 26;
  d.colunasTrimestre.forEach((g) => {
    const w = g.length * lc;
    doc.moveTo(xg + 4, yAss).lineTo(xg + w - 4, yAss).lineWidth(0.5).stroke();
    xg += w;
  });
  const [p1, p2] = d.provas;
  const media = d.nomeMedia;
  const cpp = d.final && !d.tecnico; // a final do ensino geral mostra só a prova do professor (CPP)
  const regras = [
    cpp ? 'MT = média do trimestre' : `MT = (MAC + ${p1} + ${p2}) / 3`,
    d.exame && !d.tecnico ? 'no III Trimestre MT = MAC' : '',
    `${media} = (MT do I + MT do II + MT do III Trimestre) / 3`,
    d.exame ? `CF = 0,4 × ${media} + 0,6 × PF` : '',
  ].filter(Boolean);
  doc.font('Helvetica-Bold').fontSize(8).text(regras.join('      '), margem, yAss + 8, { width: larg });
  doc.font('Helvetica').fontSize(7).text(
    `MAC – média das avaliações contínuas · ${d.tecnico ? `${p1} e ${p2} – provas do professor`
      : cpp ? 'CPP – classificação da prova do professor' : `${p1} – prova do professor · ${p2} – prova trimestral`}${d.exame ? ' · PF – prova final (exame)' : ''} · `
    + `escala 0–${d.escala} · as negativas estão a vermelho${d.linhas.some((l) => l.votos) ? ' · (v) nota com valores votados no conselho de notas' : ''}${
      d.comClassificacao ? '' : ` · ${d.exame ? 'CF' : media}: calcula-se no fim do III Trimestre`}.`,
    margem, doc.y + 2, { width: larg });

  perfilAproveitamento(doc, d, margem, larg);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
