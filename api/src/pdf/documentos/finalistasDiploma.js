import { novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, porExtenso } from '../../util/extenso.js';
import { cabecalhoEscola, emitidoEm, ou } from './comum.js';

// ======================================================================
// Pedido dos diplomas ao Ministério da Educação (os diplomas são assinados pelo Ministro; a escola não os imprime):
// a lista dos finalistas da turma (A4 paisagem) e uma ficha por aluno com os dados que o diploma leva.
// ======================================================================
const NOMES = {
  ii_ciclo_geral: 'II Ciclo do Ensino Secundário Geral', ii_ciclo_tecnico: 'Ensino Secundário Técnico-Profissional (Técnico Médio)',
  i_ciclo_tecnico: 'Formação Profissional Básica (Técnico Básico)',
};
const maiuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const media = (v) => (v === null || v === undefined ? '' : `${v} (${maiuscula(porExtenso(v))})`);

export function finalistasDiploma(d) {
  const margem = 32;
  const doc = novoDocumento({ titulo: `Finalistas ${d.turma} ${d.anoLectivo}`, paisagem: true, margem });
  const larg = doc.page.width - 2 * margem;
  cabecalhoEscola(doc, d.escola);
  doc.font('Times-Bold').fontSize(13).text('LISTA DOS FINALISTAS PARA O PEDIDO DE DIPLOMAS', margem, doc.y, { width: larg, align: 'center' });
  doc.font('Times-Roman').fontSize(10)
    .text(`${NOMES[d.ciclo]} · Turma ${d.turma}${d.curso ? ` · ${d.curso}` : ''} · Ano lectivo ${d.anoLectivo}`, margem, doc.y + 2, { width: larg, align: 'center' })
    .text(`${d.prontos} de ${d.finalistas.length} com os dados completos e o certificado emitido.`, margem, doc.y + 2, { width: larg, align: 'center' });
  doc.moveDown(0.6);
  const r = tabela(doc, {
    x: margem, y: doc.y, tamanho: 8.5, alturaLinha: 15,
    colunas: [
      { titulo: 'N.º', largura: 26 }, { titulo: 'Nome', largura: 170, alinhar: 'left' }, { titulo: 'B.I./Passaporte', largura: 92 },
      { titulo: 'Naturalidade', largura: 110, alinhar: 'left' }, { titulo: 'Conclusão', largura: 62 }, { titulo: 'Média final', largura: 78 },
      { titulo: 'Certificado', largura: 70 }, { titulo: 'O que falta', largura: larg - 608, alinhar: 'left' },
    ],
    linhas: d.finalistas.map((f, i) => [i + 1, f.aluno.nome, f.aluno.documentoNumero ?? '',
      [f.aluno.naturalidade, f.aluno.provinciaNaturalidade].filter(Boolean).join(', '), f.anoConclusao ?? '', media(f.mediaFinal),
      f.certificado?.numeroTexto ?? '', f.pronto ? 'Pronto' : f.emFalta.join('; ')]),
  });
  doc.font('Times-Roman').fontSize(9).text('O(A) Director(a)', margem + larg - 220, r.fim + 24, { width: 220, align: 'center' });
  doc.moveTo(margem + larg - 200, r.fim + 58).lineTo(margem + larg - 20, r.fim + 58).lineWidth(0.6).stroke();
  if (d.escola.director) doc.fontSize(8.5).text(d.escola.director, margem + larg - 220, r.fim + 61, { width: 220, align: 'center' });

  // Uma ficha por aluno: os dados do diploma, como o modelo os pede
  for (const f of d.finalistas) {
    doc.addPage();
    cabecalhoEscola(doc, d.escola);
    doc.font('Times-Bold').fontSize(12).text(`FICHA DE DADOS PARA O DIPLOMA – ${NOMES[d.ciclo].toUpperCase()}`, margem, doc.y, { width: larg, align: 'center' });
    doc.moveDown(0.6);
    const a = f.aluno;
    const campos = [
      ['Nome completo', a.nome], ['Processo individual n.º', a.numeroProcesso], ['Filho(a) de', ou(a.nomePai, '')], ['e de', ou(a.nomeMae, '')],
      ['Natural de', ou(a.naturalidade, '')], ['Município', ou(a.municipioNaturalidade, '')], ['Província', ou(a.provinciaNaturalidade, '')],
      ['B.I./Passaporte n.º', ou(a.documentoNumero, '')], ['Passado pelo', a.documentoEmissaoEntidade], ['de', ou(a.documentoEmissaoLocal, '')],
      ['aos', dataCurta(a.documentoEmissaoData)], [d.ciclo === 'ii_ciclo_geral' ? 'Área' : 'Especialidade', ou(f.curso, '')],
      ...(f.nivelQnq ? [['Nível do QNQ', f.nivelQnq]] : []), ['Ano lectivo de conclusão', ou(f.anoConclusao, '')],
      ['Média final', media(f.mediaFinal)],
      ['Certificado emitido', f.certificado ? `N.º ${f.certificado.numeroTexto}${f.certificado.livroRegisto ? `, livro ${f.certificado.livroRegisto}` : ''}`
        + `${f.certificado.folhaRegisto ? `, folha ${f.certificado.folhaRegisto}` : ''}` : 'Ainda não'],
      ...(f.pronto ? [] : [['O que falta', f.emFalta.join('; ')]]),
    ];
    tabela(doc, {
      x: margem + 80, y: doc.y, tamanho: 10, alturaLinha: 18,
      colunas: [{ titulo: 'Campo', largura: 190, alinhar: 'left' }, { titulo: 'Dados', largura: larg - 350, alinhar: 'left' }],
      linhas: campos,
    });
  }
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
