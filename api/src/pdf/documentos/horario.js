import { assinaturas, novoDocumento, paraBuffer, rodape } from '../base.js';
import { cabecalhoEscola, emitidoEm, linhaInfo } from './comum.js';

const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado (manhã)'];
const PRIMEIRA = 62; // largura da coluna dos tempos

/** Texto numa só linha: encolhe até caber e, se nem assim, acaba em «…». */
function linha(doc, texto, x, y, largura, { fonte, tamanho, cor = '#000' }) {
  let t = tamanho;
  doc.font(fonte).fontSize(t).fillColor(cor);
  while (t > 6.5 && doc.widthOfString(texto) > largura) { t -= 0.5; doc.fontSize(t); }
  doc.text(texto, x, y, { width: largura, align: 'center', lineBreak: false, ellipsis: true, height: t + 3 });
}

/** A tabela de um turno (as colunas têm a mesma largura em todos os blocos da folha). Devolve onde acaba. */
function bloco(doc, { turno, horas, linhas, tempos }, dias, { x, y, util, altura }) {
  const largura = (util - PRIMEIRA) / dias;
  const [t1, t2] = altura < 23 ? [8.5, 7.5] : [10, 8.5];
  const caixa = (cx, cy, w, h, fundo) => {
    if (fundo) doc.save().rect(cx, cy, w, h).fill(fundo).restore();
    doc.rect(cx, cy, w, h).lineWidth(0.6).stroke('#000');
    doc.fillColor('#000');
  };
  const titulo = 16;
  caixa(x, y, PRIMEIRA, titulo, '#f0f0f0');
  linha(doc, turno, x + 2, y + 3.5, PRIMEIRA - 4, { fonte: 'Times-Bold', tamanho: 10 });
  for (let d = 0; d < linhas[0].length; d += 1) {
    caixa(x + PRIMEIRA + d * largura, y, largura, titulo, '#f0f0f0');
    linha(doc, DIAS[d], x + PRIMEIRA + d * largura + 2, y + 3.5, largura - 4, { fonte: 'Times-Bold', tamanho: 10 });
  }
  linhas.forEach((celulas, h) => {
    const cy = y + titulo + h * altura;
    caixa(x, cy, PRIMEIRA, altura);
    const meio = cy + (altura - t1 - t2) / 2 + 1;
    linha(doc, `${tempos?.[h] ?? h + 1}.º tempo`, x + 2, meio, PRIMEIRA - 4, { fonte: 'Times-Bold', tamanho: t1 });
    linha(doc, horas[h], x + 2, meio + t1 + 0.5, PRIMEIRA - 4, { fonte: 'Times-Roman', tamanho: t2 });
    celulas.forEach((c, d) => {
      const cx = x + PRIMEIRA + d * largura;
      caixa(cx, cy, largura, altura, c?.cor?.fundo);
      if (!c) return;
      const cor = c.cor?.texto;
      // Uma turma da tarde ou da noite tem, ao sábado, as horas da manhã (só há um bloco: a terceira linha cabe)
      const topo = meio - (c.hora ? t2 / 2 : 0);
      linha(doc, c.linha1, cx + 3, topo, largura - 6, { fonte: 'Times-Bold', tamanho: t1, cor });
      linha(doc, c.linha2, cx + 3, topo + t1 + 0.5, largura - 6, { fonte: 'Times-Roman', tamanho: t2, cor });
      if (c.hora) linha(doc, c.hora, cx + 3, topo + t1 + t2 + 1.5, largura - 6, { fonte: 'Times-Roman', tamanho: t2, cor });
    });
  });
  doc.fillColor('#000');
  return y + titulo + linhas.length * altura;
}

/**
 * Horário semanal (RF119), em A4 deitado: uma página por turma ou por professor.
 * @param {{ escola: object, anoLectivo: string, hoje: string, titulo: string,
 *   folhas: { titulo: string, info: [string, string][], dias: number, blocos: { turno: string, horas: string[], linhas: any[][], tempos?: number[] }[] }[] }} d
 */
export function horario(d) {
  const doc = novoDocumento({ titulo: d.titulo, paisagem: true, margem: 30 });
  d.folhas.forEach((f, i) => {
    if (i) doc.addPage();
    const x = doc.page.margins.left;
    const util = doc.page.width - x - doc.page.margins.right;
    // Com três turnos na mesma folha, o cabeçalho fica só com o nome da escola, para caber tudo numa página
    if (f.blocos.length < 3) cabecalhoEscola(doc, d.escola);
    else doc.font('Times-Bold').fontSize(10).text(d.escola.nome.toUpperCase(), x, doc.page.margins.top, { width: util, align: 'center' });
    doc.font('Times-Bold').fontSize(13).text(`HORÁRIO – ${d.anoLectivo}`, x, doc.y, { width: util, align: 'center' });
    linhaInfo(doc, f.info, doc.y + 4);
    const altura = Math.min(46, Math.floor((f.blocos.length < 3 ? 276 : 360) / f.blocos.reduce((n, b) => n + b.linhas.length, 0)));
    let y = doc.y;
    for (const b of f.blocos) y = bloco(doc, b, f.dias, { x, y, util, altura }) + 6;
    assinaturas(doc, [{ titulo: 'O(A) Director(a)', nome: d.escola.director }], { y: y + 2 });
  });
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
