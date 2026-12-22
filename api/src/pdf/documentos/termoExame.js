import { novoDocumento, paraBuffer, rodape } from '../base.js';
import { nota, partesData, porExtenso } from '../../util/extenso.js';
import { cabecalhoEscola, emitidoEm } from './comum.js';

// ======================================================================
// Termo de exame (TERMO_EXAME do catálogo; sem modelo oficial publicado): um termo por disciplina com nota de
// exame, três por página, com o júri (presidente e dois vogais) e o director. Classes de exame (6.ª, 9.ª e 12.ª),
// exames de recurso e extraordinários (DE 106/26).
// ======================================================================
const TIPOS = { nacional: ['EXAME NACIONAL', 'nacional'], recurso: ['EXAME DE RECURSO', 'de recurso'], extraordinario: ['EXAME EXTRAORDINÁRIO', 'extraordinário'] };
const maiuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** «Aos 15 dias do mês de Junho de 2027» ou a linha para escrever à mão. */
function dataPorExtenso(iso) {
  if (!iso) return 'Aos ____ dias do mês de ______________ de ________';
  const p = partesData(iso);
  return `Aos ${Number(p.dia)} dias do mês de ${p.mes} de ${p.ano}`;
}

export function termoExame(d) {
  const margem = 45;
  const doc = novoDocumento({ titulo: `Termo de exame ${d.aluno.nome}`, margem });
  const larg = doc.page.width - 2 * margem;
  const [titulo, adjectivo] = TIPOS[d.tipo] ?? TIPOS.nacional;
  const chamada = d.chamada === 2 ? '2.ª CHAMADA' : '1.ª CHAMADA';
  const porPagina = 3;

  d.exames.forEach((x, i) => {
    if (i % porPagina === 0) {
      if (i > 0) doc.addPage();
      cabecalhoEscola(doc, d.escola);
    }
    const y0 = doc.y + 4;
    doc.font('Times-Bold').fontSize(12).text(`TERMO DE EXAME – ${titulo} – ${chamada}`, margem, y0, { width: larg, align: 'center' });
    doc.moveDown(0.5);
    const valor = Number(x.nota);
    doc.font('Times-Roman').fontSize(11).text(
      `${dataPorExtenso(d.data)}, perante o júri abaixo, realizou ${d.aluno.nome}, processo n.º ${d.aluno.numeroProcesso}, `
      + `da ${d.classe}, turma ${d.turma}, no ano lectivo ${d.anoLectivo}, o exame ${adjectivo} de ${x.disciplina}, tendo obtido a `
      + `classificação de ${nota(valor)} (${maiuscula(porExtenso(valor))}) valores.`,
      margem, doc.y, { width: larg, align: 'justify', lineGap: 3 });
    // O júri e o director
    const y = doc.y + 14;
    const quem = ['O(A) Presidente do Júri', 'O(A) Vogal', 'O(A) Vogal', 'O(A) Director(a)'];
    const passo = larg / quem.length;
    quem.forEach((t, k) => {
      const cx = margem + passo * k;
      doc.font('Times-Roman').fontSize(9).text(t, cx, y, { width: passo, align: 'center' });
      doc.moveTo(cx + 8, y + 30).lineTo(cx + passo - 8, y + 30).lineWidth(0.6).stroke();
      if (k === 3 && d.escola.director) doc.fontSize(8).text(d.escola.director, cx, y + 33, { width: passo, align: 'center' });
    });
    doc.y = y + 52;
    if (i % porPagina !== porPagina - 1 && i < d.exames.length - 1) {
      doc.moveTo(margem, doc.y).lineTo(margem + larg, doc.y).dash(3, { space: 3 }).lineWidth(0.4).stroke().undash();
      doc.y += 10;
    }
  });
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
