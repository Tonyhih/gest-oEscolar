import { novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, nota } from '../../util/extenso.js';
import { SITUACOES, emitidoEm, cabecalhoEscola } from './comum.js';

// ======================================================================
// Termo de frequência e aproveitamento (modelo da escola, A4 paisagem, dois anos lado a lado). Nos cursos técnicos
// (d.tecnico, TERMO_TECNICO do catálogo): o curso, as disciplinas por componente de formação, sem a prova de exame,
// a folha do estágio e da PAP na 13.ª e a assinatura do coordenador do curso.
// ======================================================================
const GRUPOS_TECNICO = [
  [['sociocultural', 'geral'], 'Componente Sociocultural / Formação Geral'],
  [['cientifica', 'especifica'], 'Componente Científica / Formação Específica'],
  [['tecnica'], 'Componente Técnica, Tecnológica e Prática'],
];

/** As linhas da tabela técnica, com uma linha de grupo antes de cada componente (as sem componente no fim). */
function porComponente(disciplinas, linha) {
  if (!disciplinas.some((s) => s.componente)) return disciplinas.map(linha);
  const linhas = [];
  const usadas = new Set();
  for (const [chaves, nome] of GRUPOS_TECNICO) {
    const doGrupo = disciplinas.filter((s) => chaves.includes(s.componente));
    if (!doGrupo.length) continue;
    doGrupo.forEach((s) => usadas.add(s));
    linhas.push({ grupo: nome }, ...doGrupo.map(linha));
  }
  const outras = disciplinas.filter((s) => !usadas.has(s));
  if (outras.length) linhas.push({ grupo: 'Outras disciplinas' }, ...outras.map(linha));
  return linhas;
}

/** A folha da 13.ª classe (só estágio): a entidade, o tutor, o professor, as datas, a nota e a PAP. */
function folhaEstagio(doc, e, x, y, largura) {
  const pap = e?.pap ?? {};
  const campos = [
    ['Entidade de estágio', e?.entidade], ['Tutor da entidade', e?.tutor], ['Professor acompanhante', e?.professor],
    ['Início', dataCurta(e?.inicio)], ['Fim', dataCurta(e?.fim)], ['Nota do estágio', nota(e?.nota, 0)],
    ['Projecto tecnológico / PAP: tema', pap.tema], ['Júri', (pap.juri ?? []).join(', ')],
    ['Data da defesa', dataCurta(pap.data)], ['Nota da PAP', nota(pap.nota, 0)],
  ];
  const r = tabela(doc, {
    x, y, tamanho: 8.5, alturaLinha: 15,
    colunas: [{ titulo: 'ESTÁGIO CURRICULAR E PAP', largura: 150, alinhar: 'left' }, { titulo: '', largura: largura - 150, alinhar: 'left' }],
    linhas: campos.map(([rotulo, valor]) => [rotulo, valor ?? '']),
  });
  return r;
}

export function termo(d) {
  const doc = novoDocumento({ titulo: `Termo de frequência e aproveitamento ${d.aluno.nome}`, paisagem: true, margem: 28 });
  cabecalhoEscola(doc, d.escola);
  const esq = 28;
  const larg = doc.page.width - 56;
  let y = doc.y;
  doc.font('Times-Roman').fontSize(10).text('DIRECTOR(A) DA ESCOLA', esq + 20, y);
  doc.text(`PROCESSO N.º ${d.aluno.numeroProcesso}`, esq, y, { width: larg - 20, align: 'right' });
  doc.text(d.escola.director ?? '', esq + 20, y + 16);

  // Caixa da fotografia
  const foto = { x: esq + larg - 80, y: y + 18, w: 72, h: 86 };
  doc.rect(foto.x, foto.y, foto.w, foto.h).lineWidth(0.6).stroke();
  doc.fontSize(7).fillColor('#777').text('Fotografia', foto.x, foto.y + foto.h / 2 - 4, { width: foto.w, align: 'center' }).fillColor('#000');

  y += 40;
  const a = d.aluno;
  const linhas = [
    ['Nome', a.nome],
    ['Filiação', [a.nomePai, a.nomeMae].filter(Boolean).join(' e de ') || ''],
    ['Nascido(a) aos', `${dataCurta(a.dataNascimento)}   Município: ${a.municipioNaturalidade ?? ''}   Província: ${a.provinciaNaturalidade ?? ''}`],
    ['Encarregado de Educação', `${d.encarregado?.nome ?? ''}   Morada: ${a.morada ?? ''}   Telefone: ${d.encarregado?.telefone ?? a.telefone ?? ''}`],
  ];
  for (const [r, v] of linhas) {
    doc.font('Times-Bold').fontSize(10).text(`${r}: `, esq, y, { continued: true, width: larg - 100 });
    doc.font('Times-Roman').text(v);
    y += 15;
  }
  y = Math.max(y, foto.y + foto.h) + 6;
  doc.font('Times-Bold').fontSize(13).text(`TERMO DE FREQUÊNCIA E APROVEITAMENTO${d.tecnico ? ' – CURSO TÉCNICO' : ''}`,
    esq, y, { width: larg, align: 'center' });
  y += 18;
  if (d.tecnico) {
    doc.font('Times-Roman').fontSize(10).text(`CURSO / ESPECIALIDADE: ${d.curso ?? '______________________'}`, esq, y, { width: larg, align: 'center' });
    y += 16;
  } else y += 4;

  const metade = (larg - 20) / 2;
  d.anos.forEach((ano, i) => {
    const x = esq + i * (metade + 20);
    doc.font('Times-Roman').fontSize(9.5)
      .text(`ANO LECTIVO ${ano?.anoLectivo ?? '20____/____'}`, x, y)
      .text(`CLASSE ${ano?.classe ?? '____'}   TURMA ${ano?.turma ?? '____'}   N.º ${ano?.numero ?? '____'}`, x, y + 13);
    doc.font('Times-Bold').fontSize(10).text('CLASSIFICAÇÃO', x, y + 28, { width: metade, align: 'center' });
    const disciplinas = ano?.disciplinas ?? d.disciplinasVazias;
    let r;
    if (d.tecnico && ano?.estagio) r = folhaEstagio(doc, ano.estagio, x, y + 42, metade);
    else if (d.tecnico) {
      const linha = (s) => [s.nome, nota(s.ct[0]), s.f[0] || '', nota(s.ct[1]), s.f[1] || '', nota(s.ct[2]), s.f[2] || '',
        nota(s.cap), nota(s.cf, 0), s.obs ?? ''];
      const linhas = porComponente(disciplinas, linha);
      // As linhas de grupo tornam a tabela mais alta: a altura ajusta-se para caber na página (com as assinaturas)
      const disponivel = doc.page.height - doc.page.margins.bottom - (y + 42) - 130;
      const alturaLinha = Math.max(9, Math.min(13, Math.floor(disponivel / (linhas.length + 1))));
      r = tabela(doc, {
        x, y: y + 42, tamanho: Math.min(7.5, alturaLinha - 3), alturaLinha,
        colunas: [
          { titulo: 'Disciplinas', largura: 118, alinhar: 'left' },
          { titulo: 'Ct 1', largura: 24 }, { titulo: 'F', largura: 16 }, { titulo: 'Ct 2', largura: 24 }, { titulo: 'F', largura: 16 },
          { titulo: 'Ct 3', largura: 24 }, { titulo: 'F', largura: 16 }, { titulo: 'CAP', largura: 26 },
          { titulo: 'CF', largura: 24 }, { titulo: 'OBS', largura: metade - 288 },
        ],
        linhas,
      });
    } else {
      r = tabela(doc, {
        x, y: y + 42, tamanho: 7.5, alturaLinha: 13,
        colunas: [
          { titulo: 'Disciplinas', largura: 92, alinhar: 'left' },
          { titulo: 'Ct 1', largura: 24 }, { titulo: 'F', largura: 16 }, { titulo: 'Ct 2', largura: 24 }, { titulo: 'F', largura: 16 },
          { titulo: 'Ct 3', largura: 24 }, { titulo: 'F', largura: 16 }, { titulo: 'CAP', largura: 26 }, { titulo: 'CPE', largura: 26 },
          { titulo: 'CF', largura: 24 }, { titulo: 'OBS', largura: metade - 288 },
        ],
        linhas: disciplinas.map((s) => [s.nome, nota(s.ct[0]), s.f[0] || '', nota(s.ct[1]), s.f[1] || '', nota(s.ct[2]), s.f[2] || '',
          nota(s.cap), nota(s.cpe), nota(s.cf, 0), s.obs ?? '']),
      });
    }
    if (ano?.situacao && !ano?.estagio) doc.font('Times-Bold').fontSize(9).text(`Resultado: ${SITUACOES[ano.situacao]}`, x, r.fim + 4);
    // Assinaturas: o director de turma e, no técnico, o coordenador do curso
    const quem = [['O DIRECTOR DE TURMA', ano?.directorTurma], ...(d.tecnico ? [['O COORDENADOR DO CURSO', ano?.coordenadorCurso]] : [])];
    const passo = metade / quem.length;
    quem.forEach(([titulo, nome], k) => {
      const cx = x + passo * k;
      const meio = cx + passo / 2;
      const meia = Math.min(85, passo / 2 - 10);
      doc.font('Times-Roman').fontSize(9.5).text(titulo, cx, r.fim + 20, { width: passo, align: 'center' });
      doc.moveTo(meio - meia, r.fim + 50).lineTo(meio + meia, r.fim + 50).lineWidth(0.6).stroke();
      if (nome) doc.fontSize(8.5).text(nome, cx, r.fim + 53, { width: passo, align: 'center' });
    });
  });
  doc.font('Times-Roman').fontSize(7).text(d.tecnico
    ? 'Ct – classificação trimestral · F – faltas · CAP – classificação anual · CF – classificação final'
    : 'Ct – classificação trimestral · F – faltas · CAP – classificação anual · CPE – classificação da prova de exame · CF – classificação final',
    esq, doc.page.height - 48, { width: larg, align: 'center' });
  rodape(doc, emitidoEm(d));
  return paraBuffer(doc);
}
