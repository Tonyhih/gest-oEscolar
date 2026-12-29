import { marcaDagua, novoDocumento, paraBuffer, tabela } from '../base.js';
import { desenharQr } from '../qr.js';
import { dataCurta, dataHoraAngola, kwanzas, kwanzasPorExtenso } from '../../util/extenso.js';
import { METODOS } from './recibo.js';

// ======================================================================
// Factura-recibo, factura de adiantamento, factura e nota de crédito, em A4 e em talão de 80 mm. Os dados vêm de dominio/facturacao/ImpressaoFiscal.js: aqui só se
// desenha. As duas folhas dizem o mesmo.
// ======================================================================
export function factura(d) { return d.formato === 'talao' ? talao(d) : a4(d); }

const VERMELHO = '#b00000';
const [NORMAL, NEGRITO] = ['Helvetica', 'Helvetica-Bold'];

const quantia = (v) => kwanzas(v).replace(' Kz', '');
/** O preço sem IVA pode ter até seis casas: 100 Kz com IVA são 87,719298 Kz sem ele. */
const preco = (v) => Number(v).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 6, useGrouping: 'always' }).replace(/\s/g, ' ');
const percentagem = (v) => `${String(v).replace('.', ',')}%`;
const iva = (l) => (l.codigoIsencao ? `0% ${l.codigoIsencao}` : percentagem(l.taxa));
const nifDoCliente = (d) => d.cliente.nif ?? 'Consumidor final';
const pagoPor = ({ pagamento: p }) => `${METODOS[p.metodo] ?? p.metodo}${p.referencia ? `, ref. ${p.referencia}` : ''}`;
const localDaEscola = ({ estabelecimento: e, emissor }) => (e.morada === emissor.morada ? e.nome : `${e.nome}, ${e.morada}`);
const esta = (d) => (d.credito ? 'esta nota de crédito' : 'esta factura');
const legendaQr = (d) => (d.semValorFiscal ? `Código de ensaio: a AGT não tem ${esta(d)}.` : `Leia o código com o telemóvel para confirmar ${esta(d)} na AGT.`);
/** O que uma nota de crédito faz à factura, com a palavra que a lei manda escrever nela (artigo 8.º, n.º 5, do Decreto Presidencial n.º 71/25). */
const efeito = ({ credito: c }) => (c.anula ? `Anulação da factura ${c.factura}, no que ela ainda valia.` : c.mes ? `Rectificação da factura de adiantamento ${c.factura}: abate ${c.mes}, que já tem a sua factura.` : `Rectificação da factura ${c.factura}: devolve parte dela.`);
// A lei das facturas (artigo 8.º) pede prova de que o cliente soube da nota de crédito: a escola guarda a folha assinada
const CONHECIMENTO = 'Tomei conhecimento desta nota de crédito.';

/** As frases que dizem que documento é este, quando não basta o título. */
const notas = (d) => [...(d.credito ? [efeito(d)] : []), ...(d.substitui ? [`Substitui ${d.substitui}, que não foi aceite pela AGT.`] : []),
  ...(d.porConta ? ['Meses pagos antes de começarem. Quando cada um começar, sai a factura dele e uma nota de crédito que o abate aqui.'] : []),
  ...(d.adiantamento ? [`Factura ${d.adiantamento.mes}, pago adiantado na ${d.adiantamento.factura}.`] : []),
  ...(d.origem ? [`${d.origem.texto}, de ${dataCurta(d.origem.data)}${d.origem.autorizacao ? `, autorização da AGT n.º ${d.origem.autorizacao}` : ''}.`] : [])];

// ---------------------------------------------------------------------- A4
function a4(d) {
  const M = 42;
  const doc = novoDocumento({ titulo: `${d.titulo} ${d.numero}`, margem: M });
  const largura = doc.page.width - 2 * M;
  const direita = M + largura;
  const marcar = () => {
    if (d.semValorFiscal) marcaDagua(doc, 'SEM VALOR FISCAL');
    doc.x = M;
    doc.y = M;
  };
  marcar();
  doc.on('pageAdded', marcar);
  const escrever = (texto, x, y, w, { negrito = false, tamanho = 9, cor = '#000', ...opcoes } = {}) => {
    doc.font(negrito ? NEGRITO : NORMAL).fontSize(tamanho).fillColor(cor).text(texto, x, y, { width: w, ...opcoes });
    doc.fillColor('#000');
    return doc.y;
  };
  const LIMITE = doc.page.height - M - 34; // por baixo fica o rodapé
  /** Passa para outra página se não couberem `altura` pontos a partir de y. */
  const caber = (y, altura) => { if (y + altura <= LIMITE) return y; doc.addPage(); return M; };

  // Quem emite, à esquerda; que documento é, à direita
  const meio = M + 300;
  let y = escrever(d.emissor.nome, M, M, 285, { negrito: true, tamanho: 13 });
  y = escrever(`NIF ${d.emissor.nif}`, M, y + 3, 285);
  y = escrever(d.emissor.morada, M, y + 1, 285);
  y = escrever(`Estabelecimento: ${localDaEscola(d)}`, M, y + 1, 285);
  let z = escrever(d.titulo.toUpperCase(), meio, M, direita - meio, { negrito: true, tamanho: 15, align: 'right' });
  z = escrever(d.numero, meio, z + 2, direita - meio, { negrito: true, tamanho: 11, align: 'right' });
  z = escrever(d.via, meio, z + 3, direita - meio, { align: 'right' });
  z = escrever(`Emitida a ${dataHoraAngola(d.emitidoEm)}`, meio, z + 1, direita - meio, { align: 'right' });
  y = Math.max(y, z) + 10;

  for (const aviso of d.avisos) {
    doc.rect(M, y, largura, 20).lineWidth(1).stroke(VERMELHO);
    escrever(aviso, M, y + 5.5, largura, { negrito: true, tamanho: 10, cor: VERMELHO, align: 'center' });
    y += 25;
  }
  if (d.avisos.length) y += 5;

  // A quem, e porque pagamento
  const coluna = (largura - 16) / 2;
  const ficha = (x, titulo, pares) => {
    let cy = escrever(titulo, x, y + 2, coluna, { negrito: true, tamanho: 8, cor: '#555' }) + 2;
    for (const [rotulo, valor] of pares) {
      if (!valor) continue;
      escrever(rotulo, x, cy, 62, { cor: '#555' });
      cy = escrever(valor, x + 62, cy, coluna - 62) + 1.5;
    }
    return cy;
  };
  const fimCliente = ficha(M, 'CLIENTE', [['Nome', d.cliente.nome], ['NIF', nifDoCliente(d)], ['Morada', d.cliente.morada]]);
  const fimPagamento = d.credito ? ficha(M + coluna + 16, 'FACTURA A QUE DIZ RESPEITO', [['Número', d.credito.factura], ['Motivo', d.credito.motivo],
    ['Aluno', d.aluno.nome], ['Processo n.º', d.aluno.numeroProcesso], ['Recibo n.º', d.recibo]]) : ficha(M + coluna + 16, 'PAGAMENTO', [['Aluno', d.aluno.nome], ['Processo n.º', d.aluno.numeroProcesso],
    ['Data', dataCurta(d.pagamento.data)], ['Forma', pagoPor(d)], ['Recibo n.º', d.recibo]]);
  y = Math.max(fimCliente, fimPagamento) + 10;
  for (const nota of notas(d)) y = escrever(nota, M, y, largura, { negrito: true, tamanho: 9.5 }) + 8;

  // As linhas
  const comDesconto = d.linhas.some((l) => l.desconto);
  const fixas = [{ titulo: 'Qtd.', largura: 48 }, { titulo: 'Preço sem IVA', largura: 88, alinhar: 'right' },
    ...(comDesconto ? [{ titulo: 'Desc.', largura: 42, alinhar: 'right' }] : []),
    { titulo: 'IVA', largura: 52 }, { titulo: 'Total sem IVA', largura: 92, alinhar: 'right' }];
  const r = tabela(doc, {
    x: M, y, tamanho: 9, alturaLinha: 17, fonte: 'Helvetica', textoInteiro: true,
    colunas: [{ titulo: 'Descrição', largura: largura - fixas.reduce((s, c) => s + c.largura, 0), alinhar: 'left' }, ...fixas],
    linhas: d.linhas.map((l) => [l.descricao, `${l.quantidade} ${l.unidade}`, preco(l.preco), ...(comDesconto ? [percentagem(l.desconto)] : []), iva(l), quantia(l.liquido)]),
  });
  y = r.fim + 12;

  // O IVA à esquerda e os totais à direita
  y = caber(y, 70 + 24 * d.impostos.length);
  const topo = y;
  const xTotais = direita - 215;
  const linhaTotal = (rotulo, valor, opcoes = {}) => {
    escrever(rotulo, xTotais, y, 95, opcoes);
    y = escrever(kwanzas(valor), xTotais + 85, y, 130, { ...opcoes, align: 'right' }) + 4;
  };
  linhaTotal('Total sem IVA', d.liquido, { tamanho: 10 });
  linhaTotal('IVA', d.imposto, { tamanho: 10 });
  doc.moveTo(xTotais, y).lineTo(direita, y).lineWidth(0.8).stroke('#000');
  y += 5;
  linhaTotal('TOTAL', d.total, { negrito: true, tamanho: 13 });
  let w = escrever('RESUMO DO IVA', M, topo, 270, { negrito: true, tamanho: 8, cor: '#555' }) + 3;
  for (const i of d.impostos) {
    w = escrever(`${i.nome}: ${quantia(i.imposto)} sobre ${quantia(i.base)}`, M, w, 270) + 1;
    if (i.mencao) w = escrever(i.mencao, M, w, 270, { tamanho: 8, cor: '#444' }) + 3;
  }
  y = Math.max(y, w) + 6;
  y = caber(y, 30);
  y = escrever(`São ${kwanzasPorExtenso(d.total)}.`, M, y, largura, { tamanho: 9.5 }) + 12;

  // O código QR, por inteiro numa página
  const LADO = 100;
  y = caber(y, LADO);
  desenharQr(doc, d.enderecoConsulta, { x: M, y, tamanho: LADO });
  escrever(legendaQr(d), M + LADO + 12, y + LADO / 2 - 8, 240, { tamanho: 8.5, cor: '#333' });

  if (d.credito) {
    y = caber(y + LADO + 26, 50);
    escrever(CONHECIMENTO, M, y, largura);
    doc.moveTo(M, y + 40).lineTo(M + 300, y + 40).moveTo(M + 330, y + 40).lineTo(direita, y + 40).lineWidth(0.6).stroke('#000');
    escrever('Assinatura do cliente', M, y + 44, 300, { tamanho: 8, cor: '#555' });
    escrever('Data', M + 330, y + 44, 100, { tamanho: 8, cor: '#555' });
  }

  // O rodapé fiscal, em todas as páginas. Escreve-se por baixo da margem: anula-se para o pdfkit não abrir outra página
  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i += 1) {
    doc.switchToPage(start + i);
    doc.page.margins.bottom = 0;
    const base = doc.page.height - M - 14;
    doc.moveTo(M, base).lineTo(direita, base).lineWidth(0.5).stroke('#999');
    // O número da factura é comprido: mede-se, para ficar numa linha só, e o resto da largura é do texto fiscal
    const pagina = `${d.numero} · Página ${i + 1} de ${count}`;
    const w = Math.ceil(doc.font(NORMAL).fontSize(8).widthOfString(pagina)) + 1;
    escrever(d.rodape, M, base + 6, largura - w - 12, { tamanho: 8 });
    escrever(pagina, direita - w, base + 6, w, { tamanho: 8, align: 'right' });
  }
  return paraBuffer(doc);
}

// ---------------------------------------------------------------------- Talão de 80 mm
const MM = 72 / 25.4;
const PAPEL = 80 * MM;
const BORDA = 4 * MM; // as impressoras de 80 mm imprimem 72

function talao(d) {
  const novo = (altura) => novoDocumento({ titulo: `${d.titulo} ${d.numero}`, margem: BORDA, tamanho: [PAPEL, altura] });
  // O rolo corta-se onde a factura acaba: desenha-se uma vez para saber o comprimento e outra a sério
  const comprimento = desenharTalao(novo(14000), d) + BORDA;
  const doc = novo(comprimento + 8);
  desenharTalao(doc, d);
  return paraBuffer(doc);
}

/** @returns {number} onde acabou */
function desenharTalao(doc, d) {
  const w = PAPEL - 2 * BORDA;
  let y = BORDA;
  const escrever = (texto, { negrito = false, tamanho = 8, cor = '#000', antes = 0, ...opcoes } = {}) => {
    doc.font(negrito ? NEGRITO : NORMAL).fontSize(tamanho).fillColor(cor).text(texto, BORDA, y + antes, { width: w, ...opcoes });
    doc.fillColor('#000');
    y = doc.y;
  };
  const centro = (texto, opcoes = {}) => escrever(texto, { ...opcoes, align: 'center' });
  /** Um rótulo à esquerda e um valor à direita, na mesma linha. */
  const par = (esquerda, valor, { negrito = false, tamanho = 8 } = {}) => {
    const topo = y;
    doc.font(negrito ? NEGRITO : NORMAL).fontSize(tamanho);
    const larguraValor = doc.widthOfString(valor) + 1;
    doc.text(valor, BORDA + w - larguraValor, topo, { width: larguraValor + 1, lineBreak: false });
    doc.text(esquerda, BORDA, topo, { width: w - larguraValor - 6 });
    y = doc.y + 1.5;
  };
  const risco = () => {
    doc.moveTo(BORDA, y + 4).lineTo(BORDA + w, y + 4).lineWidth(0.6).dash(2, { space: 2 }).stroke('#000').undash();
    y += 8;
  };
  // Fundo preto com letra branca: numa impressora térmica não há vermelho
  const faixa = (texto) => {
    doc.font(NEGRITO).fontSize(9);
    const altura = doc.heightOfString(texto, { width: w - 8, align: 'center' }) + 7;
    doc.rect(BORDA, y + 3, w, altura).fill('#000');
    doc.fillColor('#fff').text(texto, BORDA + 4, y + 7, { width: w - 8, align: 'center' });
    doc.fillColor('#000');
    y += altura + 5;
  };

  centro(d.emissor.nome, { negrito: true, tamanho: 11 });
  centro(`NIF ${d.emissor.nif}`, { antes: 2 });
  centro(d.emissor.morada);
  centro(`Estabelecimento: ${localDaEscola(d)}`);
  risco();
  centro(d.titulo.toUpperCase(), { negrito: true, tamanho: 11 });
  centro(d.numero, { negrito: true, tamanho: 10, antes: 1 });
  centro(d.via, { antes: 1 });
  centro(`Emitida a ${dataHoraAngola(d.emitidoEm)}`);
  for (const aviso of d.avisos) faixa(aviso);
  risco();
  escrever(`Cliente: ${d.cliente.nome}`);
  escrever(`NIF: ${nifDoCliente(d)}`);
  if (d.cliente.morada) escrever(`Morada: ${d.cliente.morada}`);
  escrever(`Aluno: ${d.aluno.nome}`);
  escrever(`Processo n.º ${d.aluno.numeroProcesso}`);
  for (const nota of notas(d)) escrever(nota, { negrito: true, antes: 2 });
  if (d.credito) escrever(`Motivo: ${d.credito.motivo}`);
  risco();
  for (const l of d.linhas) {
    escrever(l.descricao, { negrito: true });
    par(`${l.quantidade} ${l.unidade} x ${preco(l.preco)}${l.desconto ? `, desc. ${percentagem(l.desconto)}` : ''}, IVA ${iva(l)}`, quantia(l.liquido));
    y += 1.5;
  }
  risco();
  par('Total sem IVA', kwanzas(d.liquido));
  par('IVA', kwanzas(d.imposto));
  par('TOTAL', kwanzas(d.total), { negrito: true, tamanho: 12 });
  escrever(`São ${kwanzasPorExtenso(d.total)}.`, { antes: 1 });
  risco();
  for (const i of d.impostos) {
    par(`${i.nome}, sobre ${quantia(i.base)}`, quantia(i.imposto), { tamanho: 7.5 });
    if (i.mencao) escrever(i.mencao, { tamanho: 7 });
  }
  risco();
  if (!d.credito) escrever(`Pago a ${dataCurta(d.pagamento.data)}: ${pagoPor(d)}`);
  escrever(`Recibo n.º ${d.recibo}`);
  const LADO = 40 * MM;
  desenharQr(doc, d.enderecoConsulta, { x: (PAPEL - LADO) / 2, y: y + 4, tamanho: LADO });
  y += LADO + 6;
  centro(legendaQr(d), { tamanho: 7.5 });
  centro(d.rodape, { tamanho: 7.5, antes: 5 });
  if (d.credito) {
    escrever(CONHECIMENTO, { antes: 10 });
    y += 26;
    doc.moveTo(BORDA, y).lineTo(BORDA + w, y).lineWidth(0.6).stroke('#000');
    escrever('Assinatura do cliente e data', { tamanho: 7.5, antes: 3 });
  }
  return y;
}
