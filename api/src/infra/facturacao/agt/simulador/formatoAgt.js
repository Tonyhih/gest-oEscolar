/**
 * A primeira coisa que a AGT faz a um pedido: ver se traz os campos todos e com a forma certa. Responde na hora, com os
 * erros E01 a E04 («Solicitar Registo de Documento», versão 2.0, lida a 27 dez 2026).
 */
const MAXIMO_DE_DOCUMENTOS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JWS = /^[\w-]+\.[\w-]+\.[\w-]+$/;
const NUMERO = /^[A-Z]{2} [^\s/]+\/[1-9]\d*$/; // sem zeros à esquerda
const INSTANTE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
const TIPOS = ['FA', 'FT', 'FR', 'FG', 'GF', 'AC', 'AR', 'TV', 'RC', 'RG', 'RE', 'ND', 'NC', 'AF', 'RP', 'RA', 'CS', 'LD'];
const OPERACOES = ['SE', 'SS', 'STP', 'SR', 'SIF', 'SHS', 'ST', 'SG', 'TB', 'AS', 'QT', 'RD'];

// Cada conferência devolve 'E02' (forma errada), 'E03' (valor que não se espera) ou null
const texto = (minimo, maximo, forma = null) => (v) => (typeof v === 'string' && v.length >= minimo && v.length <= maximo && (!forma || forma.test(v)) ? null : 'E02');
const umDe = (...valores) => (v) => (typeof v !== 'string' ? 'E02' : valores.includes(v) ? null : 'E03');
const numero = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? null : 'E02');
const inteiro = (minimo) => (v) => (Number.isSafeInteger(v) && v >= minimo ? null : 'E02');
const objecto = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? null : 'E02');
const lista = (v) => (Array.isArray(v) && v.length ? null : 'E02');
const instante = (v) => (typeof v === 'string' && INSTANTE.test(v) && !Number.isNaN(Date.parse(v)) ? null : 'E02');
const dia = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v) ? null : 'E02');
const opcional = (conferir) => Object.assign((v) => conferir(v), { opcional: true });

const CABECALHO = {
  schemaVersion: umDe('2.0'),
  submissionUUID: texto(36, 36, UUID),
  taxRegistrationNumber: texto(1, 15),
  submissionTimeStamp: instante,
  softwareInfo: objecto,
};
const PROGRAMA = { softwareInfoDetail: objecto, jwsSoftwareSignature: texto(1, Infinity, JWS) };
const DETALHE = { productId: texto(1, Infinity), productVersion: texto(1, Infinity), softwareValidationNumber: texto(1, Infinity) };
const DOCUMENTO = {
  documentNo: texto(8, 60, NUMERO),
  documentStatus: umDe('N', 'C'),
  rejectedDocumentNo: opcional(texto(8, 60, NUMERO)),
  jwsDocumentSignature: texto(1, Infinity, JWS),
  documentDate: dia,
  documentType: umDe(...TIPOS),
  eacCode: opcional(texto(5, 5)),
  systemEntryDate: instante,
  customerCountry: texto(2, 2, /^[A-Z]{2}$/),
  customerTaxID: texto(1, 50),
  companyName: texto(1, 200),
  lines: opcional(lista),
  paymentReceipt: opcional(objecto),
  documentTotals: objecto,
};
const LINHA = {
  lineNumber: inteiro(1),
  operationType: umDe(...OPERACOES),
  operationDate: opcional(dia),
  productCode: texto(1, 60),
  productDescription: texto(1, 200),
  quantity: numero,
  unitOfMeasure: texto(1, 20),
  unitPriceBase: numero,
  unitPrice: numero,
  debitAmount: opcional(numero),
  creditAmount: opcional(numero),
  referenceInfo: opcional(objecto),
  taxes: opcional(lista),
  settlementAmount: numero,
};
const REFERENCIA = { reference: texto(1, 60), reason: opcional(texto(1, 60)) };
const IMPOSTO = {
  taxType: umDe('IVA', 'IS', 'IEC', 'CEOC', 'NS'),
  taxCountryRegion: texto(2, 6),
  taxCode: opcional(texto(2, 10)),
  taxPercentage: opcional(numero),
  taxContribution: opcional(numero),
  taxExemptionCode: opcional(texto(3, 3)),
};
const TOTAIS = { taxPayable: numero, netTotal: numero, grossTotal: numero };

const mostrar = (v) => String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 40);
const DESCRICAO = {
  E01: (campo) => `Falta de parâmetro ${campo}`,
  E02: (campo, v) => `Formato inválido do parâmetro ${campo} (${mostrar(v)}).`,
  E03: (campo, v) => `Valor não esperado do parâmetro ${campo} (${mostrar(v)}).`,
};
const erro = (codigo, campo, valor) => ({ codigo, descricao: DESCRICAO[codigo](campo, valor) });

/** @param {any} dados @param {Record<string, ((v: any) => string|null) & { opcional?: boolean }>} esquema */
function campos(dados, esquema, prefixo = '') {
  return Object.entries(esquema).flatMap(([campo, conferir]) => {
    const valor = dados[campo];
    if (valor === undefined || valor === null) return conferir.opcional ? [] : [erro('E01', prefixo + campo)];
    const codigo = conferir(valor);
    return codigo ? [erro(codigo, prefixo + campo, valor)] : [];
  });
}

/** Cada elemento de uma lista ou um objecto, se lá estiver e tiver a forma certa (se não tiver, já se disse). */
const dentro = (valor, esquema, nome) => (objecto(valor) ? [] : campos(valor, esquema, `${nome}.`));
const elementos = (valor) => (Array.isArray(valor) ? valor : []);
const naoObjectos = (valor, nome) => elementos(valor).filter(objecto).map((v) => erro('E02', nome, v));

function doCabecalho(p, regras) {
  const detalhe = p.softwareInfo?.softwareInfoDetail;
  return [...campos(p, CABECALHO), ...dentro(p.softwareInfo, PROGRAMA, 'softwareInfo'),
    ...dentro(detalhe, { ...DETALHE, signatureVersion: regras.exigeVersaoDaAssinatura ? inteiro(1) : opcional(inteiro(1)) }, 'softwareInfoDetail')];
}

function doDocumento(d, regras) {
  const linhas = elementos(d.lines);
  const erros = [...campos(d, DOCUMENTO), ...dentro(d.documentTotals, TOTAIS, 'documentTotals'), ...naoObjectos(linhas, 'lines'),
    ...linhas.flatMap((l) => [...dentro(l, LINHA, 'lines'), ...dentro(l?.referenceInfo, REFERENCIA, 'referenceInfo'), ...naoObjectos(l?.taxes, 'taxes'), ...elementos(l?.taxes).flatMap((t) => dentro(t, IMPOSTO, 'taxes'))])];
  if (d.documentStatus === 'C' && !d.rejectedDocumentNo) erros.push(erro('E01', 'rejectedDocumentNo'));
  if (regras.limiteDaAssinatura && d.jwsDocumentSignature?.length > regras.limiteDaAssinatura) erros.push(erro('E02', 'jwsDocumentSignature', d.jwsDocumentSignature));
  return erros.map((e) => ({ ...e, numero: typeof d.documentNo === 'string' ? d.documentNo : null }));
}

/**
 * Os erros de forma de um pedido de registo.
 * @param {any} p
 * @param {typeof import('./regrasDaAgt.js').REGRAS} regras
 * @returns {{ codigo: string, descricao: string, numero?: string|null }[]}
 */
export function errosDoRegisto(p, regras) {
  const erros = doCabecalho(p, regras);
  if (!Array.isArray(p.documents) || !p.documents.length) return [...erros, erro(p.documents === undefined ? 'E01' : 'E02', 'documents', p.documents)];
  if (p.numberOfEntries === undefined) erros.push(erro('E01', 'numberOfEntries'));
  else if (p.numberOfEntries !== p.documents.length) {
    erros.push({ codigo: 'E04', descricao: `Número de facturas especificado no parâmetro “numberOfEntries” (${mostrar(p.numberOfEntries)}) não coincide com o número de ocorrências do array “documents” (${p.documents.length}).` });
  }
  if (p.documents.length > MAXIMO_DE_DOCUMENTOS) erros.push(erro('E03', 'documents', p.documents.length));
  return [...erros, ...naoObjectos(p.documents, 'documents'), ...p.documents.filter((d) => !objecto(d)).flatMap((d) => doDocumento(d, regras))];
}

/** Se a pergunta pelo resultado traz os campos todos («Obter Estado de Validação de Documento»). */
export const perguntaBemFeita = (p, regras) =>
  !doCabecalho(p, regras).length && !campos(p, { requestID: texto(1, 15), jwsSignature: texto(1, Infinity, JWS) }).length;

const ASSINATURA = { jwsSignature: texto(1, Infinity, JWS) };
const ANO = (v) => (Number.isInteger(Number(v)) && Number(v) >= 2025 && Number(v) < 3000 ? null : 'E02');
// «Solicitar Série», «Listar Séries» e «Listar Facturas» (versão 2.0, lidas a 28 dez 2026)
const PEDIDOS = {
  solicitarSerie: { ...ASSINATURA, seriesYear: ANO, documentType: umDe(...TIPOS), establishmentNumber: texto(1, 200), seriesContingencyIndicator: umDe('N', 'C') },
  listarSeries: { ...ASSINATURA, establishmentNumber: texto(1, 200), seriesYear: opcional(ANO), documentType: opcional(umDe(...TIPOS)), seriesStatus: opcional(umDe('A', 'U', 'F')) },
  listarFacturas: { ...ASSINATURA, queryStartDate: dia, queryEndDate: dia, tipoListagem: opcional(umDe('EMITIDAS', 'RECEBIDAS')), page: opcional(inteiro(0)), size: opcional(inteiro(1)) },
};

/** Os erros de forma de um pedido de série ou de uma lista. @param {'solicitarSerie'|'listarSeries'|'listarFacturas'} servico */
export const errosDoPedido = (servico, p, regras) => [...doCabecalho(p, regras), ...campos(p, PEDIDOS[servico])];
