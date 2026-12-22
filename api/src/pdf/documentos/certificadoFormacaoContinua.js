import { assinaturas, cabecalho, marcaDagua, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, partesData, porExtenso } from '../../util/extenso.js';
import { ou, blocoVerificacao } from './comum.js';

// ======================================================================
// Certificado de um curso de formação contínua (DE 479/18, págs. 5025–5026). Frente: o texto, o registo e as três
// assinaturas (Coordenador(a) Pedagógico(a), Formador(a) com a certidão de aptidão, Director(a)). Verso: «Perfil de
// saída profissional e/ou competências», com os módulos, a modalidade, a classificação e a caixa do registo.
// ======================================================================
const maiuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const dataPorExtenso = (iso) => {
  if (!iso) return null;
  const p = partesData(iso);
  return `${p.dia.padStart(2, '0')} de ${p.mes} de ${p.ano}`;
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

export function certificadoFormacaoContinua(d) {
  const margem = 48;
  const doc = novoDocumento({ titulo: `Certificado ${d.numeroTexto} ${d.aluno.nome}`, margem });
  if (d.rascunho) marcaDagua(doc, 'RASCUNHO');
  const a = d.aluno;
  const e = d.escola;
  const f = d.formacao ?? { modulos: [] };
  const larg = doc.page.width - 2 * margem;
  const comNascimento = Boolean(d.mostraNascimento);

  cabecalho(doc, [
    { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 13 },
    { texto: 'MINISTÉRIO DA EDUCAÇÃO', negrito: true, tamanho: 13, espaco: 4 },
    { texto: 'CURSO DE FORMAÇÃO CONTÍNUA', negrito: true, tamanho: 12, espaco: 6 },
    { texto: 'CERTIFICADO', negrito: true, tamanho: 20 },
  ], { tamanhoInsignia: 46 });

  const caixa = { x: margem + larg - 160, y: doc.y - 4, w: 160, h: 19 };
  doc.rect(caixa.x, caixa.y, caixa.w, caixa.h).lineWidth(1.2).stroke();
  doc.font('Times-Bold').fontSize(11).text(`N.º ${d.numeroTexto}`, caixa.x + 6, caixa.y + 5, { width: caixa.w - 12 });
  doc.y = caixa.y + caixa.h + 14;

  const creditos = f.creditos === null || f.creditos === undefined ? '' : ` equivalente a ${f.creditos} Créditos`;
  const partes = [
    [`${ou(e.director)}, Director(a) do(a) ${e.nome}, criada sob o Decreto Executivo n.º ${ou(e.decretoCriacao, '______/______')}, certifica que `],
    [a.nome, true],
    [`, filho(a) de ${ou(a.nomePai)} e de ${ou(a.nomeMae)}, `
      + `${comNascimento ? `nascido(a) aos ${ou(dataPorExtenso(a.dataNascimento), '____/____/______')}, ` : ''}`
      + `natural de ${ou(a.naturalidade)}, Município de ${ou(a.municipioNaturalidade)}, Província de ${ou(a.provinciaNaturalidade)}, `
      + `portador(a) do B.I./Passaporte n.º ${ou(a.documentoNumero)}, passado pelo ${a.documentoEmissaoEntidade || 'Arquivo de Identificação'} de `
      + `${ou(a.documentoEmissaoLocal)} aos ${ou(dataPorExtenso(a.documentoEmissaoData), '____/____/______')}, `
      + `concluiu em ${ou(dataPorExtenso(f.dataConclusao), '________')} a formação em `],
    [ou(f.curso), true],
    [', conforme o disposto nos n.os 1 e 2 do artigo 47.º, conjugado com o n.º 1 do artigo 109.º da LBSEE n.º 17/16, de 7 de Outubro, '
      + `com ${ou(f.horas, '____')} Horas${creditos}, com a Média final de `],
    [`${ou(d.mediaGeral, '___')} (${maiuscula(porExtenso(d.mediaGeral)) || '__________'}) valores`, true],
    ['.'],
  ];
  doc.fontSize(12);
  paragrafo(doc, partes, { x: margem, y: doc.y, width: larg, align: 'justify', lineGap: 4 });
  doc.moveDown(1);

  const folha = d.folhaRegisto ? ` folha ${d.folhaRegisto}` : '';
  doc.font('Times-Roman').fontSize(12).text(
    `Para efeitos legais lhe é passado o presente CERTIFICADO, que consta no livro de registo n.º ${ou(d.livroRegisto, '__________')}${folha}, `
    + 'assinado por mim e autenticado com carimbo a óleo/selo branco em uso neste Centro/estabelecimento de ensino.',
    margem, doc.y, { align: 'justify', width: larg, lineGap: 4 });
  doc.moveDown(1);
  const p = partesData(d.dataEmissao);
  doc.text(`${ou(e.municipio, '__________')}, aos ${p.dia} de ${p.mes} de ${p.ano}.`, margem, doc.y, { width: larg, align: 'center' });
  assinaturas(doc, [
    { titulo: 'O(A) Coordenador(a) Pedagógico(a)', nome: f.coordenador },
    { titulo: 'O(A) Formador(a)', nome: [f.formador, f.certidaoFormador ? `Certidão de Aptidão n.º ${f.certidaoFormador}` : null].filter(Boolean).join(' · ') },
    { titulo: 'O(A) Director(a)', nome: e.director },
  ], { y: doc.y + 24, larguraLinha: 150 });

  // Verso: os módulos
  doc.addPage();
  if (d.rascunho) marcaDagua(doc, 'RASCUNHO');
  doc.font('Times-Bold').fontSize(13).text('Perfil de saída profissional e/ou competências', margem, margem, { width: larg, align: 'center' });
  doc.moveDown(1);
  const r = tabela(doc, {
    x: margem, y: doc.y, tamanho: 10.5, alturaLinha: 18,
    colunas: [{ titulo: 'Módulos', largura: larg - 230, alinhar: 'left' }, { titulo: 'Modalidade de Ensino', largura: 140 },
      { titulo: 'Classificação', largura: 90 }],
    linhas: [...f.modulos.map((m) => [m.nome, m.modalidade, m.classificacao]), ['Classificação Final', '', ou(d.mediaGeral, '')]],
    destacar: (li) => li === f.modulos.length,
  });
  doc.y = r.fim + 24;
  const caixaRegisto = [
    `Emitido por ${ou(e.nome)} em ${dataCurta(d.dataEmissao)}`,
    `Certificado n.º ${d.numeroTexto}, livro ${ou(d.livroRegisto, '______')}, Registado por ____________________, em ____/____/______`,
    `Acção Formativa n.º ${ou(f.accaoFormativa, '______')}`,
  ];
  const y0 = doc.y;
  doc.rect(margem, y0, larg, 16 * caixaRegisto.length + 12).lineWidth(0.8).stroke();
  caixaRegisto.forEach((t, i) => doc.font('Times-Roman').fontSize(10).text(t, margem + 8, y0 + 8 + i * 16, { width: larg - 16 }));

  blocoVerificacao(doc, d);
  rodape(doc, `${d.rascunho ? 'RASCUNHO sem valor legal. ' : ''}Documento n.º ${d.numeroTexto} emitido pelo sistema PJschool em ${dataCurta(d.dataEmissao)}. `
    + 'Válido só com as assinaturas e o carimbo a óleo/selo branco da escola.');
  return paraBuffer(doc);
}
