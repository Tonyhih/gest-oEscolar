// Lista da equipa em Excel (ou CSV) para gerar as credenciais de várias pessoas de uma vez.
// Colunas: Nome, N.º de agente, Telemóvel, Email e Perfil (os três últimos opcionais; sem perfil, é professor).
// O telemóvel (sem o +244) serve para entrar, como o utilizador; o email só para recuperar a palavra-passe.
// O n.º de agente fica na ficha do professor; os outros dados geram o utilizador numérico e a palavra-passe.
import { strToU8, zipSync } from 'fflate';
import { descodificar, ErroFicheiro, lerCsv, lerXlsx, TAMANHO_MAXIMO } from './ficheiroLista.js';

/** Telemóvel com 9 algarismos (sem o +244) ou com o indicativo; espaços, hífenes e pontos não contam. */
export const telefoneValido = (t) => /^(\+?244|00244)?9\d{8}$|^(\+|00)\d{9,15}$/.test(String(t).replace(/[\s.-]/g, ''));

export const ACEITES_LISTA_UTILIZADORES = [
  '.xlsx', '.csv', '.txt',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'text/plain',
].join(',');
export const TITULOS = ['Nome', 'N.º de agente', 'Telemóvel (opcional)', 'Email (opcional)', 'Perfil (opcional)'];
export const MAXIMO_LINHAS = 300;

const semAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** O campo de uma coluna pelo título. */
export function campoDoTitulo(titulo) {
  const t = semAcentos(titulo);
  if (!t) return null;
  if (/agente/.test(t)) return 'numeroAgente';
  if (/e-?mail|correio/.test(t)) return 'email';
  if (/telem|telefone|celular|contacto/.test(t)) return 'telefone';
  if (/perfil|funcao|cargo/.test(t)) return 'perfil';
  if (/^nome|professor|funcionario/.test(t)) return 'nome';
  return null;
}

/** Perfil a partir do texto da célula («Professora», «Subdirector pedagógico», «Secretaria»…); vazio é professor. */
export function perfilDoTexto(texto) {
  const t = semAcentos(texto);
  if (!t) return 'professor';
  if (/sub.?direct?or.*(pedag)|^pedag/.test(t)) return 'subdirector_pedagogico';
  if (/sub.?direct?or.*(admin)|^admin/.test(t)) return 'subdirector_administrativo';
  if (/secretar/.test(t)) return 'secretaria';
  if (/coorden/.test(t)) return 'coordenador';
  if (/^prof|docente/.test(t)) return 'professor';
  return null;
}

/**
 * Linhas da lista a partir das linhas do ficheiro. Procura a linha de títulos nas primeiras 10 linhas;
 * sem títulos, as colunas são Nome, N.º de agente, Email, Perfil e Telemóvel, por esta ordem (a dos ficheiros antigos).
 * @returns {{ linhas: {linha:number, nome:string, numeroAgente:string, telefone:string, email:string, perfil:string}[], erros: {linha:number, nome:string, motivo:string}[] }}
 */
export function organizarLista(linhasFicheiro) {
  const limpas = linhasFicheiro.map((l) => l.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()));
  const iTitulos = limpas.slice(0, 10).findIndex((l) => {
    const campos = l.map(campoDoTitulo);
    return campos.includes('nome') && campos.filter(Boolean).length >= 2;
  });
  const mapa = iTitulos >= 0 ? limpas[iTitulos].map(campoDoTitulo) : ['nome', 'numeroAgente', 'email', 'perfil', 'telefone'];
  const dados = iTitulos >= 0 ? limpas.slice(iTitulos + 1) : limpas;
  const linhas = [];
  const erros = [];
  dados.forEach((l, i) => {
    if (!l.some(Boolean)) return;
    const r = { nome: '', numeroAgente: '', telefone: '', email: '', perfil: '' };
    l.forEach((c, k) => { if (mapa[k] && !r[mapa[k]]) r[mapa[k]] = c; });
    const linha = i + 1;
    const perfil = perfilDoTexto(r.perfil);
    let motivo = null;
    if (r.nome.length < 3) motivo = 'Falta o nome (pelo menos 3 letras).';
    else if (!perfil) motivo = `Perfil desconhecido: «${r.perfil}».`;
    else if (perfil === 'professor' && !r.numeroAgente) motivo = 'Falta o n.º de agente.';
    else if (r.numeroAgente.length > 30) motivo = 'O n.º de agente tem mais de 30 caracteres.';
    else if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) motivo = `Email inválido: «${r.email}».`;
    else if (r.telefone && !telefoneValido(r.telefone)) motivo = `Telemóvel inválido: «${r.telefone}».`;
    if (motivo) erros.push({ linha, nome: r.nome || '—', motivo });
    else linhas.push({ linha, nome: r.nome, numeroAgente: r.numeroAgente, telefone: r.telefone, email: r.email.toLowerCase(), perfil });
  });
  if (linhas.length + erros.length > MAXIMO_LINHAS) {
    throw new ErroFicheiro(`A lista tem mais de ${MAXIMO_LINHAS} pessoas. Divida-a em ficheiros mais pequenos.`);
  }
  return { linhas, erros };
}

/** Lê o ficheiro escolhido (Excel .xlsx ou CSV). */
export async function lerListaUtilizadores(ficheiro) {
  const nome = ficheiro.name ?? '';
  if (ficheiro.size > TAMANHO_MAXIMO) throw new ErroFicheiro('O ficheiro é demasiado grande (máximo 5 MB).');
  if (/\.(xls|ods|numbers)$/i.test(nome)) {
    throw new ErroFicheiro('Este formato não é suportado. No Excel, use «Guardar como» › Livro do Excel (.xlsx) ou CSV.');
  }
  const bytes = new Uint8Array(await ficheiro.arrayBuffer());
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!zip && /\.(xlsx|xlsm)$/i.test(nome)) throw new ErroFicheiro('Não foi possível abrir o ficheiro Excel. Confirme que é um ficheiro .xlsx.');
  if (!zip && bytes.includes(0)) throw new ErroFicheiro('Escolha um ficheiro Excel (.xlsx) ou CSV.');
  const r = organizarLista(zip ? lerXlsx(bytes) : lerCsv(descodificar(bytes)));
  if (!r.linhas.length && !r.erros.length) throw new ErroFicheiro('Não encontrámos pessoas no ficheiro.');
  return r;
}

// ---------------------------------------------------------------- Modelo

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (ref, v, s) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
const PERFIS_MODELO = ['Professor', 'Coordenador', 'Secretaria', 'Subdirector pedagógico', 'Subdirector administrativo'];

/** Modelo .xlsx: títulos, 300 linhas em branco, lista de perfis na coluna E e o n.º de agente e o telemóvel como texto. */
export function modeloListaUtilizadores() {
  const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const folha = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols><col min="1" max="1" width="40" customWidth="1"/><col min="2" max="2" width="18" customWidth="1" style="2"/><col min="3" max="3" width="20" customWidth="1" style="2"/><col min="4" max="4" width="32" customWidth="1"/><col min="5" max="5" width="28" customWidth="1"/></cols>
<sheetData><row r="1">${TITULOS.map((t, i) => texto(`${'ABCDE'[i]}1`, t, 1)).join('')}</row></sheetData>
<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Perfil" error="Escolha um perfil da lista (ou deixe em branco para professor)." sqref="E2:E${MAXIMO_LINHAS + 1}"><formula1>"${PERFIS_MODELO.join(',')}"</formula1></dataValidation></dataValidations>
</worksheet>`;
  return zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Equipa" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(ESTILOS),
    'xl/worksheets/sheet1.xml': strToU8(folha),
  });
}
