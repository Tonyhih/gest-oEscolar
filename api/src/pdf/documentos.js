// Desenho de cada documento. Recebem dados já preparados (os casos de uso em src/aplicacao) e devolvem um Buffer PDF.
import { assinaturas, cabecalho, marcaDagua, novoDocumento, paraBuffer, rodape, tabela } from './base.js';
import { dataCurta, kwanzas, kwanzasPorExtenso, nota, partesData, porExtenso } from '../util/extenso.js';

const SITUACOES = { transita: 'Transita', nao_transita: 'Não transita', pendente: 'Pendente', concluido: 'Concluído' };
const emitidoEm = (d) => `Emitido pelo sistema PJschool em ${dataCurta(d.hoje)}.`;

/** Cabeçalho das escolas: República, Governo da Província e nome da escola (como no termo). */
const cabecalhoEscola = (doc, escola) => cabecalho(doc, [
  { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 10 },
  { texto: `GOVERNO DA PROVÍNCIA ${escola.provincia ? `DE ${escola.provincia.toUpperCase()}` : ''}`.trim(), negrito: true, tamanho: 10 },
  { texto: escola.nome.toUpperCase(), negrito: true, tamanho: 10 },
], { tamanhoInsignia: 34 });

function linhaInfo(doc, pares, y) {
  const util = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const passo = util / pares.length;
  pares.forEach(([rotulo, valor], i) => {
    doc.font('Times-Bold').fontSize(10).text(`${rotulo}: `, doc.page.margins.left + passo * i, y, { continued: true });
    doc.font('Times-Roman').text(valor || '—');
  });
  doc.y = y + 16;
}

// ======================================================================
// Mini-pauta (modelo da escola): uma disciplina, uma turma, os três trimestres e o Perfil de Aproveitamento.
// A do trimestre vem preenchida até esse trimestre; a final traz também a MFD (CAP, PF e CF nas classes de exame).
// ======================================================================
const VERMELHO = '#c00000';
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
      { texto: d.final ? 'Classificação' : '', colunas: fim.length }]],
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
    + `escala 0–${d.escala} · as negativas estão a vermelho${d.linhas.some((l) => l.votos) ? ' · (v) nota com valores votados no conselho de notas' : ''}.`,
    margem, doc.y + 2, { width: larg });

  perfilAproveitamento(doc, d, margem, larg);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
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

// ======================================================================
// Certificados (modelos do MED): Ensino Primário, I Ciclo, II Ciclo geral e II Ciclo técnico-profissional
// ======================================================================
const LACUNA = '____________________';
const ou = (v, lacuna = LACUNA) => (v === null || v === undefined || v === '' ? lacuna : v);
const maiuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
/** '2003-02-21' → '21 de Fevereiro de 2003' */
const dataPorExtenso = (iso) => {
  if (!iso) return null;
  const p = partesData(iso);
  return `${p.dia.padStart(2, '0')} de ${p.mes} de ${p.ano}`;
};

/** O que muda de um modelo para o outro. */
const MODELOS = {
  primario: {
    titulo: ['ENSINO PRIMÁRIO'], nomeCiclo: 'ENSINO PRIMÁRIO', alinea: 'b)', datasPorExtenso: false,
    tipoEscola: 'da Escola Primária/Complexo Escolar', feminino: true, classificacoes: 'por ciclos de aprendizagem',
  },
  i_ciclo: {
    titulo: ['I CICLO DO ENSINO SECUNDÁRIO'], nomeCiclo: 'I CICLO DO ENSINO SECUNDÁRIO GERAL', alinea: 'c)', datasPorExtenso: true,
    nacionalidade: true, tipoEscola: 'do Colégio/Complexo Escolar', classificacoes: 'por ciclos de aprendizagem',
  },
  ii_ciclo_geral: {
    titulo: ['II CICLO DO ENSINO SECUNDÁRIO GERAL'], nomeCiclo: 'II CICLO DO ENSINO SECUNDÁRIO GERAL', alinea: 'e)', datasPorExtenso: false,
    area: 'na área de', tipoEscola: 'da Escola/Complexo Escolar', feminino: true, classificacoes: 'por ciclos de aprendizagem',
  },
  ii_ciclo_tecnico: {
    titulo: ['ENSINO SECUNDÁRIO TÉCNICO-PROFISSIONAL'], nomeEscolaNoTitulo: true, nomeCiclo: 'II CICLO DO ENSINO SECUNDÁRIO TÉCNICO',
    prefixoCiclo: 'Curso do ', alinea: 'f)', datasPorExtenso: true, area: 'na especialidade de', tipoEscola: 'do Instituto',
    classificacoes: 'por disciplinas', livro: 'livro de termos',
  },
};

/** Texto corrido com partes a negrito: [[texto, negrito?], …] */
function paragrafo(doc, partes, opcoes) {
  partes.forEach(([texto, negrito], i) => {
    doc.font(negrito ? 'Times-Bold' : 'Times-Roman');
    const ultimo = i === partes.length - 1;
    if (i === 0) doc.text(texto, opcoes.x, opcoes.y, { ...opcoes, continued: !ultimo });
    else doc.text(texto, { continued: !ultimo });
  });
}

export function certificado(d) {
  const m = MODELOS[d.ciclo] ?? MODELOS.i_ciclo;
  const margem = 48;
  const doc = novoDocumento({ titulo: `Certificado ${d.numeroTexto} ${d.aluno.nome}`, margem });
  if (d.rascunho) marcaDagua(doc, 'RASCUNHO');
  const a = d.aluno;
  const e = d.escola;
  const larg = doc.page.width - 2 * margem;

  cabecalho(doc, [
    { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 13 },
    { texto: 'MINISTÉRIO DA EDUCAÇÃO', negrito: true, tamanho: 13, espaco: 4 },
    ...(m.nomeEscolaNoTitulo ? [{ texto: e.nome.toUpperCase(), negrito: true, tamanho: 12, espaco: 3 }] : []),
    ...m.titulo.map((t) => ({ texto: t, negrito: true, tamanho: 12, espaco: 6 })),
    { texto: 'CERTIFICADO', negrito: true, tamanho: 20 },
  ], { tamanhoInsignia: 46 });

  // Caixa do número
  const caixa = { x: margem + larg - 160, y: doc.y - 4, w: 160, h: 19 };
  doc.rect(caixa.x, caixa.y, caixa.w, caixa.h).lineWidth(1.2).stroke();
  doc.font('Times-Bold').fontSize(11).text(`N.º ${d.numeroTexto}`, caixa.x + 6, caixa.y + 5, { width: caixa.w - 12 });
  doc.y = caixa.y + caixa.h + 8;

  // Se o nome já diz o tipo de escola ("Complexo Escolar…", "Escola…", "Instituto…"), não o repetimos
  const temTipo = /^(col[eé]gio|complexo|escola|instituto|liceu)/i.test(e.nome);
  const feminino = temTipo ? /^escola/i.test(e.nome) : Boolean(m.feminino);
  const tipoEscola = temTipo ? (feminino ? 'da' : 'do') : m.tipoEscola;
  const data = (iso, lacuna) => (iso ? (m.datasPorExtenso ? dataPorExtenso(iso) : dataCurta(iso)) : lacuna);
  const extensoMedia = porExtenso(d.mediaGeral);
  const partes = [
    [`${ou(e.director)}, Director(a) ${tipoEscola} ${e.nome}, ${feminino ? 'criada' : 'criado'} sob o Decreto Executivo n.º `
      + `${ou(e.decretoCriacao, '______/______')}, certifica que `],
    [a.nome, true],
    [`, filho(a) de ${ou(a.nomePai)} e de ${ou(a.nomeMae)}, nascido(a) aos ${data(a.dataNascimento, '____/____/______')}, `
      + `natural de ${ou(a.naturalidade)}, Município de ${ou(a.municipioNaturalidade)}, Província de ${ou(a.provinciaNaturalidade)}, `
      + `${m.nacionalidade ? `nacionalidade ${ou(a.nacionalidade, 'Angolana')}, ` : ''}`
      + `portador(a) do B.I./Passaporte n.º ${ou(a.documentoNumero)}, passado pelo Arquivo de Identificação de `
      + `${ou(a.documentoEmissaoLocal)} aos ${data(a.documentoEmissaoData, '____/____/______')}, `
      + `concluiu no ano lectivo ${ou(d.anoConclusao, '________')} o ${m.prefixoCiclo ?? ''}`],
    [m.nomeCiclo, true],
    ...(m.area ? [[`, ${m.area} `], [ou(d.curso?.nome), true]] : []),
    [`, conforme o disposto na alínea ${m.alinea} do artigo 109.º da LBSEE n.º 17/16, de 7 de Outubro, com a Média Final de `],
    [`${ou(d.mediaGeral, '___')} (${maiuscula(extensoMedia) || '__________'}) valores`, true],
    [`, obtida nas seguintes classificações ${m.classificacoes}:`],
  ];
  doc.fontSize(11);
  paragrafo(doc, partes, { x: margem, y: doc.y, width: larg, align: 'justify', lineGap: 2 });
  doc.moveDown(0.5);

  // Tabela: altura das linhas ajustada para caber numa página
  const tabelaCert = TABELAS[d.ciclo] ?? TABELAS.i_ciclo;
  const { colunas, linhas, cabecalhoExtra, destacar } = tabelaCert(d, larg);
  const nLinhas = linhas.length + 1 + (cabecalhoExtra?.length ?? 0);
  const disponivel = doc.page.height - margem - doc.y - 170;
  const alturaLinha = Math.max(12, Math.min(17, Math.floor(disponivel / nLinhas)));
  const r = tabela(doc, {
    x: margem, y: doc.y, tamanho: Math.min(10.5, alturaLinha - 3), alturaLinha, colunas, linhas, cabecalhoExtra, destacar,
  });

  doc.y = r.fim + 10;
  const folha = d.folhaRegisto ? `, folha ${d.folhaRegisto}` : '';
  doc.font('Times-Roman').fontSize(11).text(
    `Para efeitos legais lhe é passado o presente CERTIFICADO, conforme consta do processo individual n.º ${a.numeroProcesso} `
    + `e do ${m.livro ?? 'livro de registo'} n.º ${ou(d.livroRegisto, '__________')}${folha}, assinado por mim e autenticado com carimbo `
    + 'a óleo/selo branco em uso neste estabelecimento de ensino.', margem, doc.y, { align: 'justify', width: larg, lineGap: 2 });
  doc.moveDown(0.6);
  if (e.privada) doc.text(`${e.nome}`, { width: larg });
  const p = partesData(d.dataEmissao);
  doc.text(`${ou(e.municipio, '__________')}, aos ${p.dia} de ${p.mes} de ${p.ano}.`, margem, doc.y,
    { width: larg, align: d.ciclo === 'primario' ? 'left' : 'center' });
  assinaturas(doc, [{ titulo: 'Conferido por', nome: d.conferidoPor }, { titulo: 'O(A) Director(a)', nome: e.director }],
    { y: doc.y + 12, larguraLinha: 180 });
  rodape(doc, `${d.rascunho ? 'RASCUNHO sem valor legal. ' : ''}Documento n.º ${d.numeroTexto} emitido pelo sistema PJschool em ${dataCurta(d.dataEmissao)}. `
    + 'Válido só com a assinatura do(a) Director(a) e o carimbo a óleo/selo branco da escola.');
  return paraBuffer(doc);
}

const TRACO = '—';
const notaOuTraco = (s, i) => (s.existe?.[i] === false || s.naoFrequentada ? TRACO : nota(s.notas[i], 0));
const mediaOuTraco = (s, vazio) => (s.naoFrequentada ? TRACO : s.media === null ? vazio : s.media);

/** Linhas das disciplinas, com as linhas de grupo dos componentes de formação (II Ciclo). */
function linhasPorComponente(d, linha) {
  if (!d.componentes || !d.disciplinas.some((s) => s.componente)) return d.disciplinas.map(linha);
  const linhas = [];
  for (const c of [...d.componentes, { chave: null, nome: 'Outras disciplinas' }]) {
    const doGrupo = d.disciplinas.filter((s) => (s.componente ?? null) === c.chave);
    if (!doGrupo.length) continue;
    linhas.push({ grupo: c.nome }, ...doGrupo.map(linha));
  }
  return linhas;
}

const TABELAS = {
  // Disciplinas | I Ciclo 2.ª Classe | II Ciclo 4.ª Classe | III Ciclo 6.ª Classe | Média Final (Extenso) + MÉDIA GERAL
  primario(d, larg) {
    const cls = d.classes.map((c) => ({ titulo: `${c.codigo}.ª Classe`, largura: 62 }));
    const nome = 180;
    const extenso = (v) => (v === null ? '(                    )' : `${v} (${maiuscula(porExtenso(v))} valores)`);
    return {
      cabecalhoExtra: [[{ texto: '', colunas: 1 }, { texto: 'I Ciclo', colunas: 1 }, { texto: 'II Ciclo', colunas: 1 },
        { texto: 'III Ciclo', colunas: 1 }, { texto: '', colunas: 1 }]],
      colunas: [{ titulo: 'Disciplinas', largura: nome, alinhar: 'left' }, ...cls,
        { titulo: 'Média Final (Extenso)', largura: larg - nome - cls.reduce((s, c) => s + c.largura, 0), alinhar: 'left' }],
      linhas: [
        ...d.disciplinas.map((s) => [s.nome, ...s.notas.map((_, i) => notaOuTraco(s, i)), s.naoFrequentada ? TRACO : extenso(s.media)]),
        ['MÉDIA GERAL', ...d.classes.map(() => ''), extenso(d.mediaGeral)],
      ],
      destacar: (li) => li === d.disciplinas.length,
    };
  },
  // Disciplina | 7.ª | 8.ª | 9.ª | Média final | Média por extenso
  i_ciclo: (d, larg) => tabelaPorClasses(d, larg),
  // Disciplina | 10.ª | 11.ª | 12.ª | Média Final | Média por Extenso, agrupadas por Formação Geral / Específica / Opção
  ii_ciclo_geral: (d, larg) => tabelaPorClasses(d, larg),
  // Componentes de formação | Média final | Média por extenso, e no fim MA, PAP, NEC e a Classificação Final do Curso
  ii_ciclo_tecnico(d, larg) {
    const nome = Math.round(larg * 0.56);
    const mediaCol = 82;
    const extenso = (v) => (v === null || v === undefined ? '' : `(${maiuscula(porExtenso(v))}) valores`);
    const t = d.tecnico ?? {};
    const linhas = linhasPorComponente(d, (s) => [s.nome, mediaOuTraco(s, ''), s.naoFrequentada ? TRACO : extenso(s.media)]);
    const fimDisciplinas = linhas.length;
    linhas.push(
      ['Média Anual (MA)', ou(t.ma, ''), extenso(t.ma)],
      ['Prova de Aptidão Profissional (PAP)', ou(t.pap, ''), extenso(t.pap)],
      ['Nota do Estágio Curricular (NEC)', ou(t.nec, ''), extenso(t.nec)],
      ['Classificação Final do Curso = (4×MA + PAP + NEC) / 6', ou(t.cfc, ''), extenso(t.cfc)],
    );
    return {
      colunas: [{ titulo: 'COMPONENTES DE FORMAÇÃO', largura: nome, alinhar: 'left' }, { titulo: 'MÉDIA FINAL', largura: mediaCol },
        { titulo: 'MÉDIA POR EXTENSO', largura: larg - nome - mediaCol, alinhar: 'left' }],
      linhas,
      destacar: (li) => li === fimDisciplinas + 3,
    };
  },
};

function tabelaPorClasses(d, larg) {
  // «7.ª classe» cabe na coluna; no II Ciclo basta «10.ª» (como no modelo)
  const cls = d.classes.map((c) => (Number(c.codigo) >= 10 ? { titulo: `${c.codigo}.ª`, largura: 40 } : { titulo: `${c.codigo}.ª classe`, largura: 50 }));
  const mediaCol = 64;
  const nome = larg - mediaCol - 105 - cls.reduce((s, c) => s + c.largura, 0);
  const extenso = (v) => (v === null || v === undefined ? '' : `${maiuscula(porExtenso(v))} valores`);
  return {
    colunas: [{ titulo: 'Disciplina', largura: nome, alinhar: 'left' }, ...cls, { titulo: 'Média final', largura: mediaCol },
      { titulo: 'Média por extenso', largura: 105, alinhar: 'left' }],
    linhas: linhasPorComponente(d, (s) => [s.nome, ...s.notas.map((_, i) => notaOuTraco(s, i)), mediaOuTraco(s, ''),
      s.naoFrequentada ? TRACO : extenso(s.media)]),
  };
}

// ======================================================================
// Declarações (frequência e notas publicadas)
// ======================================================================
const TURNOS_TEXTO = { manha: 'da manhã', tarde: 'da tarde', noite: 'da noite' };

export function declaracao(d) {
  const doc = novoDocumento({ titulo: `Declaração ${d.numeroTexto} ${d.aluno.nome}`, margem: 55 });
  cabecalhoEscola(doc, d.escola);
  doc.moveDown(0.6);
  doc.font('Times-Bold').fontSize(16).text(`DECLARAÇÃO N.º ${d.numeroTexto}`, { align: 'center' });
  if (d.tipo === 'notas') doc.font('Times-Roman').fontSize(11).text('(com classificações)', { align: 'center' });
  doc.moveDown(1.2);

  const a = d.aluno;
  const m = d.matricula;
  const larg = doc.page.width - 110;
  const filiacao = a.nomePai || a.nomeMae ? `, filho(a) de ${[a.nomePai, a.nomeMae].filter(Boolean).join(' e de ')}` : '';
  const nascimento = a.dataNascimento ? `, nascido(a) aos ${dataCurta(a.dataNascimento)}` : '';
  const documento = a.documentoNumero ? `, portador(a) do ${a.documentoTipo === 'passaporte' ? 'Passaporte' : a.documentoTipo === 'cedula' ? 'Cédula Pessoal' : 'B.I.'} n.º ${a.documentoNumero}` : '';
  // "do Complexo Escolar…", "da Escola…", ou "da escola X" quando o nome não diz o tipo
  const daEscola = /^escola/i.test(d.escola.nome) ? 'da' : /^(col[eé]gio|complexo|instituto|liceu)/i.test(d.escola.nome) ? 'do' : 'da escola';
  const director = d.escola.director ? `${d.escola.director}, Director(a) ${daEscola} ${d.escola.nome}` : `A Direcção ${daEscola} ${d.escola.nome}`;
  const verbo = d.tipo === 'frequencia'
    ? `se encontra matriculado(a) e frequenta, no ano lectivo ${m.anoLectivo}, a ${m.turma} do turno ${TURNOS_TEXTO[m.turno] ?? ''} desta escola`
    : `frequentou, no ano lectivo ${m.anoLectivo}, a ${m.turma} desta escola, tendo obtido as classificações abaixo`;
  doc.font('Times-Roman').fontSize(12).text(
    `${director}, declara, para os devidos efeitos, que ${a.nome}${filiacao}${nascimento}${documento}, `
    + `com o processo individual n.º ${a.numeroProcesso}, ${verbo}.`
    + (d.finalidade ? ` A presente declaração destina-se a ${d.finalidade}.` : ''),
    55, doc.y, { width: larg, align: 'justify', lineGap: 4 });

  if (d.tipo === 'notas') {
    doc.moveDown(0.8);
    const publicados = d.trimestresPublicados;
    const final = publicados.includes(3);
    const r = tabela(doc, {
      x: 55, y: doc.y, tamanho: 10.5, alturaLinha: 17,
      colunas: [
        { titulo: 'Disciplina', largura: final ? 175 : 235, alinhar: 'left' },
        { titulo: '1.º Trim.', largura: 60 }, { titulo: '2.º Trim.', largura: 60 }, { titulo: '3.º Trim.', largura: 60 },
        ...(final && d.classeDeExame ? [{ titulo: 'Exame', largura: 50 }] : []),
        ...(final ? [{ titulo: 'Final', largura: d.classeDeExame ? 90 : 140 }] : []),
      ],
      linhas: d.disciplinas.map((x) => [x.nome, ...x.trimestres.map((t) => nota(t)),
        ...(final && d.classeDeExame ? [nota(x.exame, 0)] : []),
        ...(final ? [x.notaFinal === null ? '' : `${x.notaFinal} (${porExtenso(x.notaFinal)})`] : [])]),
    });
    doc.y = r.fim + 6;
    doc.font('Times-Roman').fontSize(9).text(
      `Médias trimestrais dos trimestres publicados (escala 0–${m.escalaMaxima}).`
      + (final ? ` Situação no fim do ano: ${{ transita: 'Transita', nao_transita: 'Não transita', pendente: 'Pendente' }[d.situacao?.situacao] ?? '—'}.` : ' O ano lectivo ainda não terminou.'),
      55, doc.y, { width: larg });
  }

  doc.moveDown(1.5);
  doc.font('Times-Roman').fontSize(12).text(
    'Por ser verdade e me ter sido solicitada, passa-se a presente declaração, que vai assinada e autenticada '
    + 'com o carimbo a óleo/selo branco em uso nesta escola.', 55, doc.y, { width: larg, align: 'justify', lineGap: 4 });
  doc.moveDown(1);
  const p = partesData(d.dataEmissao);
  doc.text(`${d.escola.municipio ?? '__________'}, aos ${p.dia} de ${p.mes} de ${p.ano}.`, 55, doc.y, { width: larg });
  assinaturas(doc, [{ titulo: 'O(A) Director(a)', nome: d.escola.director }], { y: doc.y + 28, larguraLinha: 200 });
  rodape(doc, `Declaração n.º ${d.numeroTexto} emitida pelo sistema PJschool em ${dataCurta(d.dataEmissao)}. `
    + 'Válida só com a assinatura do(a) Director(a) e o carimbo da escola.');
  return paraBuffer(doc);
}

// ======================================================================
// Nota de pedido de redefinição da palavra-passe do director: o director assina, carimba e entrega à
// administração da plataforma, que a anexa quando redefine a palavra-passe.
// ======================================================================
const MOTIVOS_PEDIDO = [
  'Esqueci a palavra-passe.',
  'A conta ficou bloqueada por tentativas falhadas.',
  'Suspeito que outra pessoa conhece a palavra-passe.',
  'Outro motivo: ______________________________________________',
];

export function pedidoPalavraPasseDirector(d) {
  const doc = novoDocumento({ titulo: `Pedido de redefinição de palavra-passe ${d.director.nome}`, margem: 55 });
  const x = 55;
  const larg = doc.page.width - 110;
  cabecalhoEscola(doc, d.escola);
  doc.moveDown(0.6);
  doc.font('Times-Bold').fontSize(15).text('PEDIDO DE REDEFINIÇÃO DE PALAVRA-PASSE', { align: 'center' });
  doc.font('Times-Roman').fontSize(11).text('Conta de Director(a) no sistema PJschool', { align: 'center' });
  doc.moveDown(1.2);
  doc.font('Times-Bold').fontSize(12).text('À Administração da Plataforma PJschool', x, doc.y, { width: larg });
  doc.moveDown(0.8);

  const daEscola = /^escola/i.test(d.escola.nome) ? 'da' : /^(col[eé]gio|complexo|instituto|liceu)/i.test(d.escola.nome) ? 'do' : 'da escola';
  const conta = [d.director.nomeUtilizador && `nome de utilizador ${d.director.nomeUtilizador}`, d.director.email && `email ${d.director.email}`]
    .filter(Boolean).join(' e ');
  doc.font('Times-Roman').fontSize(12).text(
    `Eu, ${d.director.nome}, Director(a) ${daEscola} ${d.escola.nome}${conta ? `, com a conta de ${conta}` : ''}, `
    + 'venho por este meio solicitar a redefinição da palavra-passe da minha conta de Director(a) no sistema PJschool.',
    x, doc.y, { width: larg, align: 'justify', lineGap: 4 });

  doc.moveDown(1);
  doc.font('Times-Bold').fontSize(12).text('Motivo (assinale com X):', x, doc.y, { width: larg });
  doc.moveDown(0.4);
  for (const motivo of MOTIVOS_PEDIDO) {
    const y = doc.y;
    doc.rect(x + 6, y + 1, 10, 10).lineWidth(0.7).stroke();
    doc.font('Times-Roman').fontSize(12).text(motivo, x + 24, y, { width: larg - 24 });
    doc.moveDown(0.35);
  }

  doc.moveDown(0.6);
  doc.font('Times-Roman').fontSize(12).text('Telefone para contacto: ______________________________', x, doc.y, { width: larg });
  doc.moveDown(1);
  doc.text(
    'Tomei conhecimento de que a palavra-passe actual deixa de servir, de que as sessões abertas da minha conta '
    + 'terminam e de que recebo uma palavra-passe provisória, que tenho de trocar no primeiro acesso.',
    x, doc.y, { width: larg, align: 'justify', lineGap: 4 });
  doc.moveDown(1);
  doc.text(`${d.escola.municipio ?? '__________'}, aos ____ de ____________________ de ________.`, x, doc.y, { width: larg });

  // Assinatura à esquerda, espaço para o carimbo à direita
  const y = doc.y + 30;
  const largAssinatura = 220;
  doc.font('Times-Roman').fontSize(10).text('O(A) Director(a)', x, y, { width: largAssinatura, align: 'center' });
  doc.moveTo(x, y + 44).lineTo(x + largAssinatura, y + 44).lineWidth(0.6).stroke();
  doc.fontSize(9).text(`${d.director.nome} (assinatura)`, x, y + 48, { width: largAssinatura, align: 'center' });
  const largCarimbo = 170;
  const xc = x + larg - largCarimbo;
  doc.save().dash(3, { space: 3 }).rect(xc, y - 4, largCarimbo, 90).lineWidth(0.6).stroke().restore();
  doc.fontSize(9).fillColor('#666').text('Carimbo da escola', xc, y + 36, { width: largCarimbo, align: 'center' });
  doc.fillColor('#000');

  rodape(doc, `Nota gerada pelo sistema PJschool em ${dataCurta(d.hoje)}. `
    + 'Válida só com a assinatura do(a) Director(a) e o carimbo da escola. A palavra-passe provisória é entregue só ao próprio Director(a).');
  return paraBuffer(doc);
}

// ======================================================================
// Nota de cobrança da plataforma PJschool à escola (alunos matriculados × preço por aluno)
// ======================================================================
export function notaCobranca(d) {
  const doc = novoDocumento({ titulo: `Nota de cobrança ${d.numeroTexto} ${d.escola.nome}`, margem: 50 });
  if (d.estado === 'paga') marcaDagua(doc, 'PAGA');
  const x = 50;
  const larg = doc.page.width - 100;
  cabecalho(doc, [
    { texto: 'PJSCHOOL', negrito: true, tamanho: 16 },
    { texto: 'Sistema de Gestão Escolar · Administração da Plataforma', tamanho: 10 },
  ], { insignia: false });
  doc.moveDown(0.6);
  doc.font('Times-Bold').fontSize(15).text(`NOTA DE COBRANÇA N.º ${d.numeroTexto}`, x, doc.y, { width: larg, align: 'center' });
  doc.moveDown(1);

  doc.font('Times-Bold').fontSize(11).text('Para: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.escola.nome);
  const local = [d.escola.municipio, d.escola.provincia].filter(Boolean).join(', ');
  if (d.escola.codigo || local) doc.text([d.escola.codigo && `Código ${d.escola.codigo}`, local].filter(Boolean).join(' · '), x, doc.y, { width: larg });
  doc.moveDown(0.4);
  doc.font('Times-Bold').text('Data de emissão: ', x, doc.y, { continued: true }).font('Times-Roman').text(dataCurta(new Date(d.emitidaEm).toISOString()));
  doc.font('Times-Bold').text('Referência: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.referencia);
  if (d.anoLectivo) doc.font('Times-Bold').text('Ano lectivo: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.anoLectivo);
  doc.moveDown(0.8);

  const r = tabela(doc, {
    x, y: doc.y, tamanho: 10.5, alturaLinha: 18,
    colunas: [
      { titulo: 'Descrição', largura: larg - 290, alinhar: 'left' },
      { titulo: 'Alunos', largura: 70, alinhar: 'right' },
      { titulo: 'Preço por aluno', largura: 105, alinhar: 'right' },
      { titulo: 'Total', largura: 115, alinhar: 'right' },
    ],
    linhas: [
      ['Utilização do PJschool: alunos matriculados', String(d.alunos), kwanzas(d.precoAluno), kwanzas(d.total)],
      ['TOTAL A PAGAR', '', '', kwanzas(d.total)],
    ],
    destacar: (li) => li === 1,
  });
  doc.y = r.fim + 12;
  doc.font('Times-Roman').fontSize(11).text(`Valor por extenso: ${kwanzasPorExtenso(d.total)}.`, x, doc.y, { width: larg, align: 'justify' });
  doc.moveDown(0.5);
  doc.fontSize(10).fillColor('#333').text(
    `Os alunos contados são os que tinham matrícula activa no ano lectivo activo da escola no dia em que esta nota foi gerada.`,
    x, doc.y, { width: larg, align: 'justify' }).fillColor('#000');
  if (d.observacao) {
    doc.moveDown(0.5);
    doc.font('Times-Bold').fontSize(11).text('Observação: ', x, doc.y, { continued: true }).font('Times-Roman').text(d.observacao, { width: larg });
  }
  doc.moveDown(0.8);
  if (d.estado === 'paga') {
    doc.font('Times-Bold').fontSize(12).fillColor('#0a6b2d').text(`PAGA em ${dataCurta(d.pagoEm)}.`, x, doc.y, { width: larg }).fillColor('#000');
  } else {
    doc.font('Times-Bold').fontSize(12).text('Estado: por pagar.', x, doc.y, { width: larg });
  }
  assinaturas(doc, [{ titulo: 'Pela Administração da Plataforma PJschool', nome: d.emitidaPor }], { y: doc.y + 30, larguraLinha: 220 });
  rodape(doc, `Nota de cobrança ${d.numeroTexto} gerada pelo sistema PJschool em ${dataCurta(d.hoje)}.`);
  return paraBuffer(doc);
}

// ======================================================================
// Recibo de pagamento
// ======================================================================
const METODOS = { numerario: 'Numerário', transferencia: 'Transferência bancária', multicaixa: 'Multicaixa Express', deposito: 'Depósito bancário', outro: 'Outro' };

export function recibo(d) {
  const doc = novoDocumento({ titulo: `Recibo ${d.numeroTexto}`, margem: 50 });
  if (d.anulado) marcaDagua(doc, 'ANULADO');
  cabecalhoEscola(doc, d.escola);
  doc.moveDown(0.4);
  doc.font('Times-Bold').fontSize(16).text(`RECIBO N.º ${d.numeroTexto}`, { align: 'center' });
  doc.moveDown(0.8);
  const larg = doc.page.width - 100;
  doc.font('Times-Roman').fontSize(11.5).text(
    `Recebemos de ${d.pagador}, referente ao(à) aluno(a) ${d.aluno.nome} (processo n.º ${d.aluno.numeroProcesso}`
    + `${d.aluno.turma ? `, ${d.aluno.turma}` : ''}), a quantia de `, 50, doc.y, { width: larg, align: 'justify', continued: true, lineGap: 3 })
    .font('Times-Bold').text(`${kwanzas(d.valorTotal)} (${kwanzasPorExtenso(d.valorTotal)})`, { continued: true })
    .font('Times-Roman').text(', pelo pagamento de:');
  doc.moveDown(0.6);
  const comMulta = d.itens.some((i) => i.multa > 0);
  const r = tabela(doc, {
    x: 50, y: doc.y, tamanho: 10.5, alturaLinha: 17,
    colunas: [
      { titulo: 'Descrição', largura: comMulta ? 245 : 345, alinhar: 'left' },
      { titulo: 'Valor', largura: 100, alinhar: 'right' },
      ...(comMulta ? [{ titulo: 'Multa', largura: 90, alinhar: 'right' }, { titulo: 'Subtotal', largura: larg - 435, alinhar: 'right' }]
        : [{ titulo: 'Subtotal', largura: larg - 445, alinhar: 'right' }]),
    ],
    linhas: [
      ...d.itens.map((i) => [i.descricao, kwanzas(i.valor), ...(comMulta ? [i.multa ? kwanzas(i.multa) : '—'] : []), kwanzas(i.valor + i.multa)]),
      ['TOTAL', '', ...(comMulta ? [''] : []), kwanzas(d.valorTotal)],
    ],
    destacar: (li) => li === d.itens.length,
  });
  doc.y = r.fim + 12;
  doc.font('Times-Roman').fontSize(11)
    .text(`Forma de pagamento: ${METODOS[d.metodo] ?? d.metodo}${d.referencia ? ` · Referência: ${d.referencia}` : ''}`, 50, doc.y, { width: larg })
    .text(`Data do pagamento: ${dataCurta(d.data)}`, { width: larg });
  if (d.anulado) doc.moveDown(0.5).font('Times-Bold').fillColor('#b00').text(`RECIBO ANULADO: ${d.anuladoMotivo}`, { width: larg }).fillColor('#000');
  const p = partesData(d.data);
  doc.moveDown(1).font('Times-Roman').text(`${d.escola.municipio ?? '__________'}, aos ${p.dia} de ${p.mes} de ${p.ano}.`, { width: larg });
  assinaturas(doc, [{ titulo: 'Pela Secretaria', nome: d.registadoPor }], { y: doc.y + 24, larguraLinha: 200 });
  rodape(doc, `Recibo n.º ${d.numeroTexto} emitido pelo sistema PJschool. Conserve este recibo.`);
  return paraBuffer(doc);
}

// ======================================================================
// Relatório do conselho de notas (fim do ano, uma turma)
// ======================================================================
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

  const secao = (titulo) => {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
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
      x: esq, y: doc.y, tamanho: 8.5,
      colunas: [
        { titulo: 'Aluno', largura: 160, alinhar: 'left' }, { titulo: 'Disciplina', largura: 55 },
        { titulo: 'Nota', largura: 40 }, { titulo: 'Valores', largura: 45 }, { titulo: 'Final', largura: 40 },
        { titulo: 'Justificação', largura: util - 340, alinhar: 'left' },
      ],
      linhas: v.lista.map((x) => [x.aluno, x.sigla, x.notaCalculada, `+${x.valores}`, x.notaFinal, x.justificacao ?? '']),
    });
  }

  secao('3. Resultados por disciplina');
  tabela(doc, {
    x: esq, y: doc.y, tamanho: 8.5,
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

const METODOS_CURTOS = { numerario: 'Numerário', transferencia: 'Transferência', multicaixa: 'Multicaixa Express', deposito: 'Depósito', outro: 'Outro' };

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

/** Lista confidencial dos utilizadores da escola e das palavras-passe geradas (painel do director). */
export function listaCredenciais(d) {
  const doc = novoDocumento({ titulo: 'Lista de acessos', margem: 30 });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('LISTA DE ACESSOS DA EQUIPA', { align: 'center' });
  doc.font('Times-Bold').fontSize(9).fillColor(VERMELHO).text('USO INTERNO · director', { align: 'center' });
  doc.fillColor('#000').moveDown(0.4);
  linhaInfo(doc, [['Data', dataCurta(d.hoje)], ['Contas', String(d.linhas.length)], ['Emitida por', d.director]], doc.y);
  const larguras = [22, 138, 112, 66, 80];
  tabela(doc, {
    x: esq, y: doc.y + 2, tamanho: 8.5, alturaLinha: 17, fonte: 'Helvetica',
    colunas: [
      { titulo: 'N.º', largura: larguras[0] }, { titulo: 'Nome', largura: larguras[1], alinhar: 'left' },
      { titulo: 'Função', largura: larguras[2], alinhar: 'left' }, { titulo: 'Utilizador', largura: larguras[3] },
      { titulo: 'Palavra-passe', largura: larguras[4] },
      { titulo: 'Email', largura: util - larguras.reduce((a, b) => a + b, 0), alinhar: 'left' },
    ],
    linhas: d.linhas.map((l, i) => [i + 1, l.activo ? l.nome : `${l.nome} (inactiva)`, l.perfil, l.utilizador, l.senha, l.email ?? '—']),
    destacar: (li, ci) => ci === 3,
    cor: (li, ci) => (ci === 4 && !d.linhas[li].gerida ? '#666' : undefined),
  });
  doc.font('Times-Roman').fontSize(8.5).text(
    'Entra-se com o utilizador (PJ…) ou com o email, e a palavra-passe. Por segurança, o sistema não guarda as palavras-passe '
    + 'de forma legível: cada uma é mostrada uma só vez, ao criar a conta ou ao gerar uma nova, para ser entregue à pessoa. '
    + '«Gerada»: palavra-passe gerada pelo sistema (fixa). «Própria»: escolhida pelo próprio. Se alguém perder a sua, '
    + 'gere uma nova em Utilizadores › Nova palavra-passe.',
    esq, doc.y, { width: util });
  rodape(doc, `${emitidoEm(d)} Uso interno.`);
  return paraBuffer(doc);
}

export function relatorioFinanceiro(d) {
  const doc = novoDocumento({ titulo: `Relatório financeiro ${d.mes}` });
  const esq = doc.page.margins.left;
  const util = doc.page.width - esq - doc.page.margins.right;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('RELATÓRIO FINANCEIRO MENSAL', { align: 'center' });
  doc.font('Times-Roman').fontSize(10).text(d.nomeMes, { align: 'center' });
  doc.moveDown(0.5);
  const variacao = d.variacao === null ? 'sem recebimentos no mês anterior' : `${d.variacao > 0 ? '+' : ''}${d.variacao} % face a ${d.nomeMesAnterior}`;
  tabela(doc, {
    x: esq, y: doc.y, tamanho: 9.5, alturaLinha: 17,
    colunas: [{ titulo: 'Resumo', largura: util - 200, alinhar: 'left' }, { titulo: 'Valor', largura: 200, alinhar: 'right' }],
    linhas: [
      ['Total recebido no mês', kwanzas(d.totalRecebido)],
      ['Recibos emitidos', String(d.pagamentos)],
      [`Recebido em ${d.nomeMesAnterior}`, `${kwanzas(d.anterior.totalRecebido)} (${variacao})`],
      ['Multas por atraso cobradas', kwanzas(d.multas)],
      ['Recibos anulados no mês', `${d.anulados.recibos} (${kwanzas(d.anulados.total)})`],
      ['Em atraso hoje', `${kwanzas(d.emAtraso)} · ${d.alunosEmDivida} aluno${d.alunosEmDivida === 1 ? '' : 's'}`],
      ['Por cobrar (vencido e por vencer)', kwanzas(d.pendente)],
    ],
  });
  const secao = (titulo, linhas, rotulo) => {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 120) doc.addPage();
    doc.font('Times-Bold').fontSize(11).text(titulo, esq);
    doc.moveDown(0.2);
    if (!linhas.length) { doc.font('Times-Italic').fontSize(9).text('Sem recebimentos neste mês.', esq); doc.moveDown(0.6); return; }
    const total = linhas.reduce((s, l) => s + Math.round(l.total * 100), 0) / 100;
    tabela(doc, {
      x: esq, y: doc.y, tamanho: 9.5, alturaLinha: 16,
      colunas: [{ titulo: rotulo, largura: util - 280, alinhar: 'left' }, { titulo: '% do total', largura: 80 }, { titulo: 'Valor', largura: 200, alinhar: 'right' }],
      linhas: [...linhas.map((l) => [l.nome, total ? `${Math.round((100 * l.total) / total)} %` : '—', kwanzas(l.total)]), ['Total', '100 %', kwanzas(total)]],
      destacar: (li) => li === linhas.length,
    });
  };
  secao('Por método de pagamento', d.porMetodo.map((x) => ({ nome: `${METODOS_CURTOS[x.metodo] ?? x.metodo} (${x.pagamentos})`, total: x.total })), 'Método (recibos)');
  secao('Por classe', d.porClasse, 'Classe');
  secao('Por rubrica', d.porRubrica, 'Rubrica');
  if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage();
  assinaturas(doc, [{ titulo: 'O(A) Subdirector(a) Administrativo(a)' }, { titulo: 'O(A) Director(a)', nome: d.escola.director }]);
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}

// ======================================================================
// Boletim do trimestre (portal do aluno e do encarregado)
// ======================================================================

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
