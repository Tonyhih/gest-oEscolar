import { assinaturas, novoDocumento, paraBuffer, rodape } from '../base.js';
import { cabecalhoEscola, emitidoEm, linhaInfo } from './comum.js';

const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado (manhã)'];
const PRIMEIRA = 62; // largura da coluna dos tempos

/**
 * A largura como o pdfkit a conta ao partir linhas: palavra a palavra, cada uma com o seu espaço. É um pouco maior do que a do
 * texto seguido (sem o acerto entre letras de palavras diferentes); pela outra, um texto mesmo à justa perdia o fim.
 */
const larguraDe = (doc, texto) => texto.split(' ').reduce((soma, palavra) => soma + doc.widthOfString(`${palavra} `), 0);

/** Texto numa só linha: encolhe até caber e, se nem assim, acaba em «…». */
function linha(doc, texto, x, y, largura, { fonte, tamanho }) {
  let t = tamanho;
  doc.font(fonte).fontSize(t).fillColor('#000');
  while (t > 6.5 && larguraDe(doc, texto) > largura) { t -= 0.5; doc.fontSize(t); }
  doc.text(texto, x, y, { width: largura, align: 'center', lineBreak: false, ellipsis: true, height: t + 3 });
}

/** «Ana · Campo», para quando o espaço não tem uma linha sua. Se não couber, encurta-se o texto: o espaço lê-se sempre. */
function comEspaco(doc, texto, espaco, largura) {
  const cabe = (t) => larguraDe(doc.font('Times-Bold').fontSize(6.5), `${t} · ${espaco}`) <= largura;
  if (cabe(texto)) return `${texto} · ${espaco}`;
  let n = texto.length - 1;
  while (n > 5 && !cabe(`${texto.slice(0, n).trim()}…`)) n -= 1;
  return `${texto.slice(0, n).trim()}… · ${espaco}`;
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
      caixa(cx, cy, largura, altura);
      if (!c) return;
      // O espaço da aula (RF132) tem a sua linha; numa folha com muitos tempos não há altura para ela, e fica ao lado do nome
      const aoLado = c.espaco && t1 + (c.hora ? 3 : 2) * (t2 + 1) > altura - 2;
      // Uma turma da tarde ou da noite tem, ao sábado, as horas da manhã (só há um bloco: mais uma linha cabe)
      const mais = [aoLado ? null : c.espaco, c.hora].filter(Boolean);
      const topo = meio - (mais.length * (t2 + 2)) / 2;
      linha(doc, aoLado ? comEspaco(doc, c.linha1, c.espaco, largura - 6) : c.linha1, cx + 3, topo, largura - 6, { fonte: 'Times-Bold', tamanho: t1 });
      linha(doc, c.linha2, cx + 3, topo + t1 + 0.5, largura - 6, { fonte: 'Times-Roman', tamanho: t2 });
      mais.forEach((texto, n) => linha(doc, texto, cx + 3, topo + t1 + t2 + 1.5 + n * (t2 + 1), largura - 6, { fonte: texto === c.espaco ? 'Times-Italic' : 'Times-Roman', tamanho: t2 }));
    });
  });
  doc.fillColor('#000');
  return y + titulo + linhas.length * altura;
}

/**
 * Horário semanal (RF119), em A4 deitado: uma página por turma ou por professor. Cada aula diz em que espaço é (RF132).
 * Sempre a preto e branco, com a insígnia em cinzento: as cores das disciplinas (RF125) são só do ecrã.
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
    if (f.blocos.length < 3) cabecalhoEscola(doc, d.escola, { cinzenta: true });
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
