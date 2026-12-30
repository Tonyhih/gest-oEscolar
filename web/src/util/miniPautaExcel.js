// Mini-pauta em Excel, na página «Lançar notas»: o modelo (.xlsx) para preencher fora da aplicação e a leitura
// desse ficheiro de volta para a grelha. Tudo no browser: o ficheiro não vai ao servidor, só as notas gravadas.
// O modelo tem o cabeçalho da mini-pauta, um aluno por linha (n.º e nome), as colunas do trimestre
// (AV1–AV5, NPP e NPT ou CP1 e CP2, PF) e as fórmulas de MAC e MT; no 3.º trimestre, também a classificação final
// (CF; MF no técnico), com as MT do 1.º e do 2.º trimestre. Ao carregar, cada linha encontra o aluno pelo
// nome (com dois alunos com o mesmo nome, desempata o n.º da linha; um ficheiro antigo com o n.º de processo
// também serve) e as notas vão para a grelha, por gravar: o professor revê e grava.
import { strToU8, zipSync } from 'fflate';
import { ErroFicheiro, TAMANHO_MAXIMO, descodificar, lerCsv, lerXlsx, lerXlsxFolhas } from './ficheiroLista.js';
import { classificacaoFinal, macPonderada, mediaAnual, mtDe } from './avaliacao.js';

export { ErroFicheiro };
export const ACEITES_MINI_PAUTA = ['.xlsx', '.csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'].join(',');

const ROMANOS = ['I', 'II', 'III'];
const LINHA_TITULOS = 11; // linha (1-based) dos títulos da tabela
const COL_NOTAS = 2;      // índice (0-based) da primeira coluna de notas: A N.º, B Nome

// ---------------------------------------------------------------- Escrita do .xlsx

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Caracteres de controlo não são válidos em XML
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** Letra(s) da coluna: 0 → A, 26 → AA. */
export function letra(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// Estilos (índices de cellXfs em ESTILOS)
const S = { titulo: 1, tituloGrande: 2, rotulo: 3, cabecalho: 4, texto: 5, nota: 6, calc: 7, nota_rodape: 8, numero: 9, valor: 10, final: 11 };
const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><color rgb="FF1C3D6E"/><name val="Calibri"/></font>
<font><i/><sz val="9"/><color rgb="FF5B6575"/><name val="Calibri"/></font>
<font><b/><sz val="10"/><color rgb="FF1C3D6E"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F2"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEEF3FA"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FF9AA8BC"/></left><right style="thin"><color rgb="FF9AA8BC"/></right><top style="thin"><color rgb="FF9AA8BC"/></top><bottom style="thin"><color rgb="FF9AA8BC"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="1" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
<dxfs count="1"><dxf><font><color rgb="FFC0392B"/></font></dxf></dxfs>
</styleSheet>`;

function celula(ref, valor, estilo) {
  if (valor === null || valor === undefined || valor === '') return `<c r="${ref}" s="${estilo}"/>`;
  if (typeof valor === 'number') return `<c r="${ref}" s="${estilo}"><v>${valor}</v></c>`;
  if (typeof valor === 'object' && valor.f) {
    const v = valor.v === null || valor.v === undefined || Number.isNaN(valor.v) ? '' : `<v>${valor.v}</v>`;
    return `<c r="${ref}" s="${estilo}"><f>${esc(valor.f)}</f>${v}</c>`;
  }
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${esc(valor)}</t></is></c>`;
}

const numero = (t) => {
  const s = String(t ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const arred = (v) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 1e6) / 1e6);

/**
 * O modelo da mini-pauta em Excel, já com as notas da grelha (as gravadas e as por gravar).
 * @param {object} d
 * @param {string} d.escola, d.turma, d.classe, d.disciplina, d.anoLectivo, d.professor
 * @param {number} d.trimestre
 * @param {{nome: string, campo: string, titulo: string}[]} d.colunas  as colunas da grelha (AV1…, provas, PF)
 * @param {{aluno: {nome: string}, ed: string[], mts?: (number|null)[], exame?: number|null, votos?: number, notaFinal?: number|null}[]} d.linhas
 *   no 3.º trimestre, com as MT gravadas dos três trimestres, a prova final e os votos do conselho, para a classificação final
 * @param {number} d.escala, d.minima
 * @param {number[]} d.pesos  pesos das AC (%)
 * @param {boolean} d.soMac   MT = MAC (3.º trimestre da classe de exame, ensino geral)
 * @param {boolean} d.tecnico
 * @param {boolean} [d.classeDeExame]  a classificação final é CAP × 0,4 + PF × 0,6
 * @returns {Uint8Array} o ficheiro .xlsx
 */
/** A folha (XML) da mini-pauta de uma disciplina; modeloMiniPauta e modeloTurmaInteira juntam-nas num livro. */
function folhaMiniPauta(d) {
  const notas = d.colunas.filter((c) => c.campo !== 'exame');
  const pf = d.colunas.find((c) => c.campo === 'exame');
  // No 3.º trimestre, a classificação final: a média das três MT ou, nas classes de exame, CAP × 0,4 + PF × 0,6
  const comFinal = d.trimestre === 3;
  const exame = Boolean(pf || d.classeDeExame);
  const nomeFinal = d.tecnico && !exame ? 'MF' : 'CF';
  // Colunas da folha: N.º, Nome, AV1–AV5, MAC, [provas], MT, [MT I, MT II, CAP], [PF], [CF]
  const folha = [
    { titulo: 'N.º', largura: 5 }, { titulo: 'Nome do aluno', largura: 34 },
    ...notas.slice(0, 5).map((c) => ({ titulo: c.nome, campo: c.campo, largura: 7 })),
    { titulo: 'MAC', calc: 'mac', largura: 8 },
    ...notas.slice(5).map((c) => ({ titulo: c.nome, campo: c.campo, largura: 7 })),
    { titulo: 'MT', calc: 'mt', largura: 8 },
    ...(comFinal ? [{ titulo: 'MT I', calc: 'mt1', largura: 7 }, { titulo: 'MT II', calc: 'mt2', largura: 7 }] : []),
    ...(comFinal && exame ? [{ titulo: 'CAP', calc: 'cap', largura: 7 }] : []),
    ...(pf ? [{ titulo: pf.nome, campo: 'exame', largura: 7 }] : []),
    // Quando a PF não se lança neste ficheiro, vai só para consulta, com um título que a leitura não reconhece
    ...(comFinal && exame && !pf ? [{ titulo: 'PF gravada', calc: 'pf', largura: 9 }] : []),
    ...(comFinal ? [{ titulo: nomeFinal, calc: 'final', largura: 7 }] : []),
  ];
  const ultima = letra(folha.length - 1);
  const iCol = (pred) => folha.findIndex(pred);
  const acs = [0, 1, 2, 3, 4].map((k) => letra(iCol((c) => c.campo === `ac${k + 1}`)));
  const lMac = letra(iCol((c) => c.calc === 'mac'));
  const lDe = (calc) => letra(iCol((c) => c.calc === calc));
  const lPf = letra(iCol((c) => c.campo === 'exame' || c.calc === 'pf'));
  const provas = notas.slice(5).map((c) => letra(iCol((x) => x.campo === c.campo)));
  const pesos = d.pesos?.length === 5 ? d.pesos : [20, 20, 20, 20, 20];
  const iguais = pesos.every((p) => p === pesos[0]);

  const linhasXml = [];
  const linha = (n, celulas, altura) => linhasXml.push(`<row r="${n}"${altura ? ` ht="${altura}" customHeight="1"` : ''}>${celulas.join('')}</row>`);
  const titulo = (n, texto, estilo) => linha(n, [celula(`A${n}`, texto, estilo)]);
  titulo(1, 'REPÚBLICA DE ANGOLA', S.titulo);
  titulo(2, 'MINISTÉRIO DA EDUCAÇÃO', S.titulo);
  titulo(3, String(d.escola ?? '').toUpperCase(), S.titulo);
  titulo(4, `MINI-PAUTA · ${ROMANOS[d.trimestre - 1] ?? d.trimestre} TRIMESTRE`, S.tituloGrande);
  const info = [['Disciplina', d.disciplina], ['Turma', d.turma], ['Trimestre', `${d.trimestre}.º trimestre`],
    ['Ano lectivo', d.anoLectivo], ['Professor(a)', d.professor]];
  info.forEach(([r, v], i) => linha(5 + i, [celula(`A${5 + i}`, `${r}:`, S.rotulo), celula(`C${5 + i}`, v ?? '', S.valor)]));
  linha(LINHA_TITULOS, folha.map((c, i) => celula(`${letra(i)}${LINHA_TITULOS}`, c.titulo, S.cabecalho)), 22);

  d.linhas.forEach((l, i) => {
    const n = LINHA_TITULOS + 1 + i;
    const valores = Object.fromEntries(d.colunas.map((c, k) => [c.campo, numero(l.ed?.[k])]));
    const mac = macPonderada([1, 2, 3, 4, 5].map((k) => valores[`ac${k}`]), pesos);
    const mt = d.soMac ? mac : mtDe(mac, valores.npp, valores.npt);
    const faixa = `${acs[0]}${n}:${acs[4]}${n}`;
    const fMac = iguais ? `IF(COUNT(${faixa})=0,"",AVERAGE(${faixa}))`
      : `IF(COUNT(${faixa})=0,"",SUMPRODUCT(${faixa},{${pesos.join(',')}})/SUMPRODUCT(--ISNUMBER(${faixa}),{${pesos.join(',')}}))`;
    const fMt = d.soMac || !provas.length ? `IF(${lMac}${n}="","",${lMac}${n})`
      : `IF(COUNT(${lMac}${n},${provas.map((p) => `${p}${n}`).join(',')})<3,"",(${lMac}${n}+${provas.map((p) => `${p}${n}`).join('+')})/3)`;
    // Classificação final: as MT gravadas dos outros trimestres vão por inteiro, para a conta arredondar como o servidor
    const [mt1, mt2] = [l.mts?.[0] ?? null, l.mts?.[1] ?? null];
    const media = mediaAnual([mt1, mt2, mt]);
    const pfV = pf ? valores.exame : l.exame ?? null;
    const tresMt = [lDe('mt1'), lDe('mt2'), lDe('mt')].map((c) => `${c}${n}`);
    const fCap = `IF(COUNT(${tresMt.join(',')})<3,"",(${tresMt.join('+')})/3)`;
    const fFinal = exame ? `IF(COUNT(${lDe('cap')}${n},${lPf}${n})<2,"",ROUND(ROUND(${lDe('cap')}${n}*0.4+${lPf}${n}*0.6,9),0))`
      : `IF(COUNT(${tresMt.join(',')})<3,"",ROUND(ROUND((${tresMt.join('+')})/3,9),0))`;
    // Com voto do conselho, a nota final é a votada (a conta com as notas do professor daria outra)
    const final = l.votos > 0 ? l.notaFinal : { f: fFinal, v: classificacaoFinal(media, { classeDeExame: exame, pf: pfV }) };
    const calculadas = { mt1, mt2, pf: pfV, cap: { f: fCap, v: arred(media) }, final };
    linha(n, folha.map((c, k) => {
      const ref = `${letra(k)}${n}`;
      if (k === 0) return celula(ref, i + 1, S.numero);
      if (k === 1) return celula(ref, l.aluno?.nome ?? '', S.texto);
      if (c.calc === 'mac') return celula(ref, { f: fMac, v: arred(mac) }, S.calc);
      if (c.calc === 'mt') return celula(ref, { f: fMt, v: arred(mt) }, S.calc);
      if (c.calc === 'final') return celula(ref, calculadas.final, S.final);
      if (c.calc) return celula(ref, calculadas[c.calc], S.calc);
      const v = valores[c.campo];
      // Um valor inválido na grelha vai como texto (fica à vista para corrigir)
      const bruto = l.ed?.[d.colunas.findIndex((x) => x.campo === c.campo)];
      return celula(ref, Number.isNaN(v) ? bruto : v, S.nota);
    }));
  });

  const primeira = LINHA_TITULOS + 1;
  const fimDados = LINHA_TITULOS + Math.max(1, d.linhas.length);
  const nRegra = fimDados + 2;
  const nomesProvas = notas.slice(5).map((c) => c.nome);
  const regra = [
    d.soMac ? 'MT = MAC.' : `MT = (MAC + ${nomesProvas.join(' + ')}) / 3.`,
    iguais ? 'MAC = média das avaliações contínuas lançadas.' : `MAC = média ponderada das avaliações contínuas (pesos ${pesos.join(', ')}%).`,
    ...(comFinal ? [exame ? 'CAP = (MT I + MT II + MT) / 3. CF = CAP × 0,4 + PF × 0,6, arredondada à unidade.'
      : `${nomeFinal} = (MT I + MT II + MT) / 3, arredondada à unidade.`] : []),
    ...(comFinal && d.linhas.some((l) => l.votos > 0) ? [`Nos alunos com voto do conselho de notas, a ${nomeFinal} é a nota votada.`] : []),
  ].join(' ');
  const depois = d.depois ?? 'Depois, em «Lançar notas», escolha a mesma turma, disciplina e trimestre e use «Carregar do Excel».';
  linha(nRegra, [celula(`A${nRegra}`, `Preencha só as colunas das notas (0 a ${d.escala}; com vírgula ou ponto). ${regra} `
    + `${comFinal ? `MAC, MT e ${nomeFinal}` : 'MAC e MT'} são calculadas. Não altere o N.º nem o nome do aluno. As células vazias não apagam notas. ${depois}`, S.nota_rodape)], 48);

  const entradas = folha.map((c, k) => (c.campo ? `${letra(k)}${primeira}:${letra(k)}${fimDados}` : null)).filter(Boolean).join(' ');
  const comNotas = `${letra(COL_NOTAS)}${primeira}:${ultima}${fimDados}`;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${ultima}${nRegra}"/>
<sheetViews><sheetView workbookViewId="0"><pane xSplit="${COL_NOTAS}" ySplit="${LINHA_TITULOS}" topLeftCell="${letra(COL_NOTAS)}${primeira}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${letra(COL_NOTAS)}${primeira}" sqref="${letra(COL_NOTAS)}${primeira}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${folha.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura}" customWidth="1"/>`).join('')}</cols>
<sheetData>${linhasXml.join('')}</sheetData>
<mergeCells count="${4 + info.length * 2 + 1}">${[1, 2, 3, 4].map((n) => `<mergeCell ref="A${n}:${ultima}${n}"/>`).join('')}${
  info.map((_, i) => `<mergeCell ref="A${5 + i}:B${5 + i}"/><mergeCell ref="C${5 + i}:${ultima}${5 + i}"/>`).join('')}<mergeCell ref="A${nRegra}:${ultima}${nRegra}"/></mergeCells>
<conditionalFormatting sqref="${comNotas}"><cfRule type="cellIs" dxfId="0" priority="1" operator="lessThan"><formula>${d.minima}</formula></cfRule></conditionalFormatting>
<dataValidations count="1"><dataValidation type="decimal" allowBlank="1" showErrorMessage="1" errorTitle="Nota inválida" error="A nota tem de estar entre 0 e ${d.escala}." sqref="${entradas}"><formula1>0</formula1><formula2>${d.escala}</formula2></dataValidation></dataValidations>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>
</worksheet>`;

  return xml;
}

/** O nome de uma folha do Excel: até 31 caracteres, sem : \\ / ? * [ ] (e sem repetir). */
function nomeDeFolha(nome, usados) {
  const base = String(nome ?? '').replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 28) || 'Folha';
  let n = base;
  for (let i = 2; usados.has(n.toLowerCase()); i += 1) n = `${base.slice(0, 26)} ${i}`;
  usados.add(n.toLowerCase());
  return n;
}

/** Um livro .xlsx com as folhas dadas: [{ nome, xml }]. */
function livroExcel(folhas) {
  const usados = new Set();
  const nomes = folhas.map((f) => nomeDeFolha(f.nome, usados));
  const ficheiros = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${
  folhas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${
  nomes.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${
  folhas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
}<Relationship Id="rId${folhas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(ESTILOS),
  };
  folhas.forEach((f, i) => { ficheiros[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(f.xml); });
  return zipSync(ficheiros);
}

/**
 * Modelo .xlsx da mini-pauta de uma disciplina, com as notas da grelha.
 * @param {object} d  ver folhaMiniPauta
 * @returns {Uint8Array} o ficheiro .xlsx
 */
export function modeloMiniPauta(d) {
  return livroExcel([{ nome: `Mini-pauta ${d.trimestre}.º T`, xml: folhaMiniPauta(d) }]);
}

/**
 * Excel da turma inteira: um livro com uma folha por disciplina (o nome da folha é a sigla). Cada folha é a
 * mesma mini-pauta do modelo de uma disciplina, por isso lê-se da mesma maneira.
 * @param {(object & { sigla: string })[]} lista  os dados de cada folha (ver folhaMiniPauta) com a sigla
 */
export function modeloTurmaInteira(lista) {
  return livroExcel(lista.map((d) => ({ nome: d.sigla, xml: folhaMiniPauta(d) })));
}

/** Nome do ficheiro do Excel da turma inteira: mini-pautas-7A-1T.xlsx */
export function nomeModeloTurma(turma, trimestre) {
  const limpo = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '');
  return `mini-pautas-${limpo(String(turma ?? '').split('–')[0]) || 'turma'}-${trimestre}T.xlsx`;
}

/** Nome do ficheiro do modelo: mini-pauta-MAT-7A-1T.xlsx */
export function nomeModelo(sigla, turma, trimestre) {
  const limpo = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '');
  return `mini-pauta-${limpo(sigla) || 'disciplina'}-${limpo(String(turma ?? '').split('–')[0]) || 'turma'}-${trimestre}T.xlsx`;
}

// ---------------------------------------------------------------- Leitura

const semAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const chaveProcesso = (t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** O campo de uma coluna pelo título: AV1–AV5 (ou AC1–AC5), NPP, NPT, CP1, CP2, PF (ou Exame); o processo e o nome. */
export function campoDoTitulo(titulo) {
  const t = semAcentos(titulo);
  const compacto = t.replace(/[\s.ºª°]/g, '').toUpperCase();
  const ac = compacto.match(/^A[VC]([1-5])$/);
  if (ac) return `ac${ac[1]}`;
  if (compacto === 'NPP' || compacto === 'CP1') return 'npp';
  if (compacto === 'NPT' || compacto === 'CP2') return 'npt';
  if (compacto === 'PF' || compacto === 'EXAME' || t.startsWith('prova final')) return 'exame';
  if (t.includes('processo')) return 'processo';
  if (t.startsWith('nome') || t === 'aluno') return 'nome';
  if (['N', 'NO', 'NUM', 'NUMERO', 'ORDEM'].includes(compacto)) return 'numero';
  return null;
}

/** Uma nota lida do ficheiro como texto para a grelha («12,5»); vazio ou «-» não muda nada (null). */
function valorDaCelula(v) {
  const s = String(v ?? '').trim();
  if (s === '' || /^[-–—]$/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n)) return s; // fica na grelha a vermelho, para corrigir
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

const FIXAS = new Set(['numero', 'nome', 'processo']);

/**
 * Lê as linhas de uma folha (matriz de células) com a mini-pauta.
 * @returns {{ meta: {disciplina?: string, turma?: string, trimestre?: number}, campos: string[], alunos: {numero: number|null, processo: string, nome: string, notas: Record<string, string>}[] }}
 */
export function lerLinhasMiniPauta(linhas) {
  const meta = {};
  const iTitulos = linhas.findIndex((l) => {
    const campos = l.map(campoDoTitulo);
    return (campos.includes('nome') || campos.includes('processo')) && campos.some((c) => c && !FIXAS.has(c));
  });
  if (iTitulos < 0) {
    throw new ErroFicheiro('Não encontrámos a tabela da mini-pauta no ficheiro: falta a linha com «Nome do aluno» e as colunas das notas (AV1, NPP…). '
      + 'Use o modelo descarregado nesta página.');
  }
  // Cabeçalho: «Disciplina: …», «Turma: …», «Trimestre: 1.º trimestre»
  for (const l of linhas.slice(0, iTitulos)) {
    const rotulo = semAcentos(l[0] ?? '').replace(/:$/, '');
    const valor = l.slice(1).find((c) => String(c ?? '').trim()) ?? '';
    if (rotulo === 'disciplina') meta.disciplina = String(valor).trim();
    else if (rotulo === 'turma') meta.turma = String(valor).trim();
    else if (rotulo === 'trimestre') meta.trimestre = Number(String(valor).match(/[1-3]/)?.[0]) || undefined;
  }
  const campos = linhas[iTitulos].map(campoDoTitulo);
  const iProcesso = campos.indexOf('processo');
  const iNome = campos.indexOf('nome');
  const iNumero = campos.indexOf('numero');
  const alunos = [];
  for (const l of linhas.slice(iTitulos + 1)) {
    const processo = iProcesso >= 0 ? String(l[iProcesso] ?? '').trim() : '';
    const nome = iNome >= 0 ? String(l[iNome] ?? '').trim() : '';
    if (!processo && !nome) continue; // linha vazia ou a nota do rodapé
    const notas = {};
    campos.forEach((c, i) => {
      if (!c || FIXAS.has(c)) return;
      const v = valorDaCelula(l[i]);
      if (v !== null) notas[c] = v;
    });
    const numero = iNumero >= 0 ? Number.parseInt(String(l[iNumero] ?? ''), 10) : NaN;
    alunos.push({ numero: Number.isInteger(numero) ? numero : null, processo, nome, notas });
  }
  return { meta, campos: campos.filter(Boolean), alunos };
}

/** Lê o ficheiro escolhido (.xlsx ou .csv) com a mini-pauta. */
export async function lerFicheiroMiniPauta(ficheiro) {
  const nome = ficheiro.name ?? '';
  if (ficheiro.size > TAMANHO_MAXIMO) throw new ErroFicheiro('O ficheiro é demasiado grande (máximo 5 MB).');
  if (/\.(xls|ods|numbers)$/i.test(nome)) {
    throw new ErroFicheiro('Este formato não é suportado. Abra o ficheiro no Excel e use «Guardar como» › Livro do Excel (.xlsx); depois escolha o novo ficheiro.');
  }
  const bytes = new Uint8Array(await ficheiro.arrayBuffer());
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!zip && /\.(xlsx|xlsm)$/i.test(nome)) throw new ErroFicheiro('Não foi possível abrir o ficheiro Excel. Confirme que é um ficheiro .xlsx.');
  if (!zip && bytes.includes(0)) throw new ErroFicheiro('Escolha um ficheiro Excel (.xlsx) ou CSV.');
  return lerLinhasMiniPauta(zip ? lerXlsx(bytes) : lerCsv(descodificar(bytes)));
}

/**
 * Lê o Excel da turma inteira: cada folha com uma mini-pauta (as outras folhas ficam de fora).
 * @returns {Promise<{ folha: string, dados: ReturnType<typeof lerLinhasMiniPauta> }[]>}
 */
export async function lerFicheiroTurmaInteira(ficheiro) {
  const nome = ficheiro.name ?? '';
  if (ficheiro.size > TAMANHO_MAXIMO) throw new ErroFicheiro('O ficheiro é demasiado grande (máximo 5 MB).');
  const bytes = new Uint8Array(await ficheiro.arrayBuffer());
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b) || !/\.(xlsx|xlsm)$/i.test(nome)) {
    throw new ErroFicheiro('Escolha o ficheiro Excel (.xlsx) da turma, com uma folha por disciplina.');
  }
  const folhas = [];
  for (const f of lerXlsxFolhas(bytes)) {
    try { folhas.push({ folha: f.nome, dados: lerLinhasMiniPauta(f.linhas) }); } catch { /* folha sem mini-pauta */ }
  }
  if (!folhas.length) throw new ErroFicheiro('Nenhuma folha do ficheiro tem uma mini-pauta. Use o modelo da turma descarregado nesta página.');
  return folhas;
}

/**
 * Confirma que o ficheiro é da grelha aberta (quando o ficheiro o diz): disciplina, turma e trimestre.
 * @returns {string} a mensagem de erro, ou '' se está certo
 */
export function conferirMiniPauta(meta, { disciplina, sigla, turma, trimestre }) {
  // A disciplina do ficheiro pode vir pelo nome («Matemática») ou pela sigla («MAT»)
  const nomes = [disciplina, sigla].filter(Boolean).map(semAcentos);
  if (meta.disciplina && nomes.length && !nomes.includes(semAcentos(meta.disciplina))) {
    return `Este ficheiro é da disciplina «${meta.disciplina}» e a grelha aberta é de «${disciplina || sigla}». Escolha a disciplina certa ou carregue o ficheiro certo.`;
  }
  if (meta.turma && turma && semAcentos(meta.turma) !== semAcentos(turma)) {
    return `Este ficheiro é da turma «${meta.turma}» e a grelha aberta é da turma «${turma}». Escolha a turma certa ou carregue o ficheiro certo.`;
  }
  if (meta.trimestre && trimestre && meta.trimestre !== trimestre) {
    return `Este ficheiro é do ${meta.trimestre}.º trimestre e a grelha aberta é do ${trimestre}.º. Escolha o trimestre certo.`;
  }
  return '';
}

/**
 * Põe na grelha as notas lidas: cada aluno do ficheiro encontra a sua linha pelo nome; com dois alunos com o
 * mesmo nome, desempata o n.º (a posição na grelha). Um ficheiro antigo com o n.º de processo encontra-o por ele.
 * Só mexe nas colunas que se podem editar e não grava: as notas ficam por gravar.
 * @param {ReturnType<typeof lerLinhasMiniPauta>} dados
 * @param {{aluno: {numeroProcesso: string, nome: string}, ed: string[]}[]} linhas  a grelha (alterada aqui)
 * @param {{campo: string}[]} colunas
 * @param {(k: number) => boolean} editavel
 * @param {{ ler?: (l: object, k: number) => string, escrever?: (l: object, k: number, v: string) => void }} [acesso]
 *   como ler e escrever a célula k de uma linha (por omissão, l.ed[k])
 */
export function aplicarMiniPauta(dados, linhas, colunas, editavel, {
  ler = (l, k) => l.ed[k], escrever = (l, k, v) => { l.ed[k] = v; },
} = {}) {
  const porProcesso = new Map(linhas.filter((l) => l.aluno?.numeroProcesso).map((l) => [chaveProcesso(l.aluno.numeroProcesso), l]));
  const porNome = new Map(); // nome → [{ linha, numero }]
  linhas.forEach((l, i) => {
    const k = semAcentos(l.aluno?.nome);
    porNome.set(k, [...(porNome.get(k) ?? []), { linha: l, numero: i + 1 }]);
  });
  const encontrar = (a) => {
    if (a.processo && porProcesso.has(chaveProcesso(a.processo))) return porProcesso.get(chaveProcesso(a.processo));
    const mesmos = a.nome ? porNome.get(semAcentos(a.nome)) ?? [] : [];
    if (mesmos.length === 1) return mesmos[0].linha;
    // Dois alunos com o mesmo nome: o n.º da linha do modelo diz qual é
    return mesmos.find((m) => m.numero === a.numero)?.linha ?? null;
  };
  const r = { notas: 0, alunos: 0, naoEncontrados: [], bloqueadas: 0, semColuna: new Set() };
  for (const a of dados.alunos) {
    const l = encontrar(a);
    if (!l) { r.naoEncontrados.push(a.nome || a.processo); continue; }
    let mudou = false;
    for (const [campo, v] of Object.entries(a.notas)) {
      const k = colunas.findIndex((c) => c.campo === campo);
      if (k < 0) { r.semColuna.add(campo); continue; }
      if (!editavel(k)) { r.bloqueadas += 1; continue; }
      if (ler(l, k) !== v) { escrever(l, k, v); r.notas += 1; mudou = true; }
    }
    if (mudou) r.alunos += 1;
  }
  r.semColuna = [...r.semColuna];
  return r;
}
