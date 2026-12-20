// Lê a lista de alunos a partir de um ficheiro escolhido no telemóvel ou no computador:
// Excel (.xlsx), CSV ou texto. O resultado é texto com uma linha por aluno (campos separados por tabulação),
// que vai para a caixa da lista e passa pela mesma validação que uma lista colada (util/importacao.js).
import { unzipSync, strFromU8 } from 'fflate';

export const TAMANHO_MAXIMO = 5 * 1024 * 1024;
export const ACEITES = [
  '.xlsx', '.csv', '.txt',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'text/plain',
].join(',');

const CABECALHO = ['Nome', 'Data de nascimento', 'Sexo', 'Encarregado', 'Telefone do encarregado'];

export class ErroFicheiro extends Error {}

// ---------------------------------------------------------------- CSV e texto

/** Texto do ficheiro: UTF-8 ou, se não for, Windows-1252 (o CSV do Excel em português). */
export function descodificar(bytes) {
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { t = new TextDecoder('windows-1252').decode(bytes); }
  return t.replace(/^\uFEFF/, '');
}

/** CSV com aspas («"Paulo, Ana"») e separador ; , ou tabulação (o mais frequente na primeira linha). */
export function lerCsv(texto) {
  const primeira = texto.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].map((s) => [s, primeira.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i += 1; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"' && campo === '') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i += 1;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

// ---------------------------------------------------------------- Excel (.xlsx)

const xml = (texto) => new DOMParser().parseFromString(texto, 'application/xml');
const nos = (pai, nome) => [...pai.getElementsByTagNameNS('*', nome)];
const textoDe = (no) => nos(no, 't').map((t) => t.textContent).join('');

/** Coluna de uma referência do Excel: «C7» → 2. */
function coluna(ref) {
  let n = 0;
  for (const l of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (l.charCodeAt(0) - 64);
  return n - 1;
}

/** Estilos de célula que mostram uma data (para converter o número de série em dd/mm/aaaa). */
function estilosDeData(ficheiros) {
  const datas = new Set();
  const estilos = ficheiros['xl/styles.xml'];
  if (!estilos) return datas;
  const doc = xml(strFromU8(estilos));
  const formatosData = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);
  for (const f of nos(doc, 'numFmt')) {
    const codigo = (f.getAttribute('formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]/g, '');
    if (/[dy]/i.test(codigo) || /m.*[dy]|[dy].*m/i.test(codigo)) formatosData.add(Number(f.getAttribute('numFmtId')));
  }
  const xfs = nos(doc, 'cellXfs')[0];
  if (xfs) nos(xfs, 'xf').forEach((xf, i) => { if (formatosData.has(Number(xf.getAttribute('numFmtId')))) datas.add(i); });
  return datas;
}

function serieParaData(serie) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(serie) * 86400000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}

/** Caminho da primeira folha do livro (normalmente xl/worksheets/sheet1.xml). */
function primeiraFolha(ficheiros) {
  try {
    const livro = xml(strFromU8(ficheiros['xl/workbook.xml']));
    const folha = nos(livro, 'sheet')[0];
    const id = folha.getAttribute('r:id') ?? [...folha.attributes].find((a) => a.localName === 'id')?.value;
    const rels = xml(strFromU8(ficheiros['xl/_rels/workbook.xml.rels']));
    const alvo = nos(rels, 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target');
    if (alvo) {
      const caminho = alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`;
      if (ficheiros[caminho]) return caminho;
    }
  } catch { /* usa a primeira folha que existir */ }
  return Object.keys(ficheiros).filter((f) => /^xl\/worksheets\/[^/]+\.xml$/.test(f)).sort()[0];
}

// Um .xlsx é um zip: 5 MB comprimidos podem dar gigabytes e bloquear o separador (revisão de segurança, etapa 18).
// Uma lista de alunos real descomprimida fica muito abaixo disto.
export const DESCOMPRIMIDO_MAXIMO = 50 * 1024 * 1024;

function abrirXlsx(bytes) {
  let ficheiros;
  let total = 0;
  let grandeDemais = false;
  try {
    ficheiros = unzipSync(bytes, {
      filter: (f) => {
        if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(f.name)) return false;
        total += f.originalSize;
        if (total > DESCOMPRIMIDO_MAXIMO) { grandeDemais = true; throw new Error('grande demais'); }
        return true;
      },
    });
  } catch {
    if (grandeDemais) throw new ErroFicheiro('O ficheiro Excel é demasiado grande depois de aberto. Guarde só a folha com a lista de alunos e tente de novo.');
    throw new ErroFicheiro('Não foi possível abrir o ficheiro Excel. Confirme que é um ficheiro .xlsx.');
  }
  const partilhados = ficheiros['xl/sharedStrings.xml'] ? nos(xml(strFromU8(ficheiros['xl/sharedStrings.xml'])), 'si').map(textoDe) : [];
  const datas = estilosDeData(ficheiros);
  return { ficheiros, partilhados, datas };
}

/** As linhas (matriz de células, em texto) de uma folha do .xlsx já aberto. */
function linhasDaFolha({ ficheiros, partilhados, datas }, caminho) {
  const folha = xml(strFromU8(ficheiros[caminho]));
  return nos(folha, 'row').map((row) => {
    const linha = [];
    nos(row, 'c').forEach((c) => {
      const ref = c.getAttribute('r');
      const col = ref ? coluna(ref) : linha.length;
      const tipo = c.getAttribute('t');
      const v = nos(c, 'v')[0]?.textContent ?? '';
      let valor;
      if (tipo === 's') valor = partilhados[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = textoDe(c);
      else if (tipo === 'b') valor = v === '1' ? 'VERDADEIRO' : 'FALSO';
      else if (!tipo || tipo === 'n') valor = v !== '' && datas.has(Number(c.getAttribute('s') ?? 0)) ? serieParaData(Number(v)) : v;
      else valor = v;
      linha[col] = valor;
    });
    return Array.from(linha, (x) => x ?? '');
  });
}

/** A primeira folha de um .xlsx, como matriz de células em texto. */
export function lerXlsx(bytes) {
  const aberto = abrirXlsx(bytes);
  const caminho = primeiraFolha(aberto.ficheiros);
  if (!caminho) throw new ErroFicheiro('O ficheiro Excel não tem nenhuma folha.');
  return linhasDaFolha(aberto, caminho);
}

/** Todas as folhas de um .xlsx, pela ordem do livro: [{ nome, linhas }] (Excel da turma inteira). */
export function lerXlsxFolhas(bytes) {
  const aberto = abrirXlsx(bytes);
  const { ficheiros } = aberto;
  let folhas = [];
  try {
    const livro = xml(strFromU8(ficheiros['xl/workbook.xml']));
    const rels = xml(strFromU8(ficheiros['xl/_rels/workbook.xml.rels']));
    folhas = nos(livro, 'sheet').map((f) => {
      const id = f.getAttribute('r:id') ?? [...f.attributes].find((x) => x.localName === 'id')?.value;
      const alvo = nos(rels, 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target');
      const caminho = alvo ? (alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`) : null;
      return { nome: f.getAttribute('name') ?? '', caminho };
    }).filter((f) => f.caminho && ficheiros[f.caminho]);
  } catch { folhas = []; }
  if (!folhas.length) {
    folhas = Object.keys(ficheiros).filter((f) => /^xl\/worksheets\/[^/]+\.xml$/.test(f)).sort().map((caminho, i) => ({ nome: `Folha${i + 1}`, caminho }));
  }
  if (!folhas.length) throw new ErroFicheiro('O ficheiro Excel não tem nenhuma folha.');
  return folhas.map((f) => ({ nome: f.nome, linhas: linhasDaFolha(aberto, f.caminho) }));
}

// ---------------------------------------------------------------- Colunas

const semAcentos = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Que campo é cada título de coluna: 0 nome, 1 nascimento, 2 sexo, 3 encarregado, 4 telefone; -1 ignora. */
function campoDoTitulo(titulo) {
  const t = semAcentos(titulo);
  if (!t) return -1;
  if (/tel|contacto|celular|movel/.test(t)) return 4;
  if (/encarregado|pai|mae|responsavel|filiacao/.test(t)) return 3;
  if (/nasc|data/.test(t)) return 1;
  if (/sexo|genero/.test(t)) return 2;
  if (/nome|aluno/.test(t)) return 0;
  return -1;
}

/**
 * Organiza as linhas do ficheiro na ordem esperada. Se houver uma linha de títulos (Nome, Data de nascimento,
 * Sexo, …) nas primeiras linhas, as colunas são reconhecidas pelo título, em qualquer ordem; as linhas acima
 * (o título da folha, por exemplo) e as colunas desconhecidas são ignoradas.
 */
export function organizar(linhas) {
  const limpas = linhas
    .map((l) => l.map((c) => String(c ?? '').replace(/[\t\r\n;]+/g, ' ').replace(/\s+/g, ' ').trim()))
    .filter((l) => l.some(Boolean));
  const iTitulos = limpas.slice(0, 10).findIndex((l) => {
    const campos = l.map(campoDoTitulo);
    return campos.includes(0) && campos.filter((c) => c >= 0).length >= 2;
  });
  if (iTitulos < 0) {
    // Sem títulos: tiram-se as colunas vazias (uma tabela que começa na coluna B, por exemplo)
    const largura = Math.max(0, ...limpas.map((l) => l.length));
    const usadas = Array.from({ length: largura }, (_, i) => limpas.some((l) => l[i])).map((u, i) => (u ? i : -1)).filter((i) => i >= 0);
    return limpas.map((l) => usadas.map((i) => l[i] ?? '').join('\t').replace(/\t+$/, '')).join('\n');
  }
  const mapa = limpas[iTitulos].map(campoDoTitulo);
  const dados = limpas.slice(iTitulos + 1).map((l) => {
    const campos = ['', '', '', '', ''];
    l.forEach((c, i) => { if (mapa[i] >= 0 && !campos[mapa[i]]) campos[mapa[i]] = c; });
    return campos.join('\t').replace(/\t+$/, '');
  }).filter(Boolean);
  return [CABECALHO.join('\t'), ...dados].join('\n');
}

/** Lê o ficheiro escolhido e devolve o texto da lista (uma linha por aluno). */
export async function lerFicheiroLista(ficheiro) {
  const nome = ficheiro.name ?? '';
  if (ficheiro.size > TAMANHO_MAXIMO) throw new ErroFicheiro('O ficheiro é demasiado grande (máximo 5 MB).');
  if (/\.(xls|ods|numbers)$/i.test(nome)) {
    throw new ErroFicheiro('Este formato não é suportado. Abra o ficheiro no Excel (ou noutra folha de cálculo) e use '
      + '«Guardar como» › Livro do Excel (.xlsx) ou CSV; depois escolha o novo ficheiro.');
  }
  const bytes = new Uint8Array(await ficheiro.arrayBuffer());
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b; // «PK»: o .xlsx é um ficheiro zip
  if (!zip && /\.(xlsx|xlsm)$/i.test(nome)) throw new ErroFicheiro('Não foi possível abrir o ficheiro Excel. Confirme que é um ficheiro .xlsx.');
  if (!zip && bytes.includes(0)) throw new ErroFicheiro('Escolha um ficheiro Excel (.xlsx) ou CSV.');
  const texto = organizar(zip ? lerXlsx(bytes) : lerCsv(descodificar(bytes)));
  if (!texto.trim()) throw new ErroFicheiro('Não encontrámos alunos no ficheiro.');
  return texto;
}

/** Modelo para preencher no Excel (CSV com ; e acentos, que o Excel em português abre com as colunas certas). */
export function modeloCsv() {
  return new Blob([`\uFEFF${CABECALHO.join(';')}\r\n`], { type: 'text/csv;charset=utf-8' });
}
