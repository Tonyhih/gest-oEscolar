import { assinaturas, cabecalho, marcaDagua, novoDocumento, paraBuffer, rodape, tabela } from '../base.js';
import { dataCurta, nota, partesData, porExtenso } from '../../util/extenso.js';
import { ou, blocoVerificacao } from './comum.js';
import { certificadoFormacaoContinua } from './certificadoFormacaoContinua.js';

// ======================================================================
// Certificados (modelos do MED): Ensino Primário, I Ciclo, II Ciclo geral e II Ciclo técnico-profissional
// Modelo 2 (d.modelo = 2, DE 479/18 e decisões de 22/12/2026): visto no canto superior esquerdo, data de nascimento
// e nacionalidade só se a escola as quiser, «por disciplinas» no II Ciclo geral, a fórmula da escola no técnico e a
// assinatura do Subdirector Pedagógico. Os certificados guardados antes (sem `modelo`) saem como foram emitidos.
// ======================================================================
const maiuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** '2003-02-21' → '21 de Fevereiro de 2003' */
const dataPorExtenso = (iso) => {
  if (!iso) return null;
  const p = partesData(iso);
  return `${p.dia.padStart(2, '0')} de ${p.mes} de ${p.ano}`;
};

/** O que muda de um modelo para o outro. */
const MODELOS = {
  primario: {
    titulo: ['ENSINO PRIMÁRIO'], nomeCiclo: 'ENSINO PRIMÁRIO', alinea: 'b)', datasPorExtenso: false,
    tipoEscola: 'da Escola Primária/Complexo Escolar', feminino: true, classificacoes: 'por ciclos de aprendizagem',
  },
  i_ciclo: {
    titulo: ['I CICLO DO ENSINO SECUNDÁRIO'], nomeCiclo: 'I CICLO DO ENSINO SECUNDÁRIO GERAL', alinea: 'c)', datasPorExtenso: true,
    nacionalidade: true, tipoEscola: 'do Colégio/Complexo Escolar', classificacoes: 'por ciclos de aprendizagem',
  },
  ii_ciclo_geral: {
    titulo: ['II CICLO DO ENSINO SECUNDÁRIO GERAL'], nomeCiclo: 'II CICLO DO ENSINO SECUNDÁRIO GERAL', alinea: 'e)', datasPorExtenso: false,
    area: 'na área de', tipoEscola: 'da Escola/Complexo Escolar', feminino: true, classificacoes: 'por ciclos de aprendizagem',
  },
  ii_ciclo_tecnico: {
    titulo: ['ENSINO SECUNDÁRIO TÉCNICO-PROFISSIONAL'], nomeEscolaNoTitulo: true, nomeCiclo: 'II CICLO DO ENSINO SECUNDÁRIO TÉCNICO',
    prefixoCiclo: 'Curso do ', alinea: 'f)', datasPorExtenso: true, area: 'na especialidade de', tipoEscola: 'do Instituto',
    classificacoes: 'por disciplinas', livro: 'livro de termos',
  },
  // Formação Profissional Básica (DE 479/18, pág. 5037): I Ciclo técnico, 7.ª a 9.ª
  i_ciclo_tecnico: {
    titulo: ['FORMAÇÃO PROFISSIONAL BÁSICA'], nomeEscolaNoTitulo: true, nomeCiclo: 'FORMAÇÃO PROFISSIONAL BÁSICA',
    prefixoCiclo: 'Curso de ', alinea: 'd)', datasPorExtenso: true, area: 'na especialidade de', tipoEscola: 'do Instituto',
    classificacoes: 'por disciplinas',
  },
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

const TRACO = '—';

const notaOuTraco = (s, i) => (s.existe?.[i] === false || s.naoFrequentada ? TRACO : nota(s.notas[i], 0));

const mediaOuTraco = (s, vazio) => (s.naoFrequentada ? TRACO : s.media === null ? vazio : s.media);

/** Linhas das disciplinas, com as linhas de grupo dos componentes de formação (II Ciclo). */
function linhasPorComponente(d, linha) {
  if (!d.componentes || !d.disciplinas.some((s) => s.componente)) return d.disciplinas.map(linha);
  const linhas = [];
  for (const c of [...d.componentes, { chave: null, nome: 'Outras disciplinas' }]) {
    const doGrupo = d.disciplinas.filter((s) => (s.componente ?? null) === c.chave);
    if (!doGrupo.length) continue;
    linhas.push({ grupo: c.nome }, ...doGrupo.map(linha));
  }
  return linhas;
}

const TABELAS = {
  // Disciplinas | I Ciclo 2.ª Classe | II Ciclo 4.ª Classe | III Ciclo 6.ª Classe | Média Final (Extenso) + MÉDIA GERAL
  primario(d, larg) {
    const cls = d.classes.map((c) => ({ titulo: `${c.codigo}.ª Classe`, largura: 62 }));
    const nome = 180;
    const extenso = (v) => (v === null ? '(                    )' : `${v} (${maiuscula(porExtenso(v))} valores)`);
    return {
      cabecalhoExtra: [[{ texto: '', colunas: 1 }, { texto: 'I Ciclo', colunas: 1 }, { texto: 'II Ciclo', colunas: 1 },
        { texto: 'III Ciclo', colunas: 1 }, { texto: '', colunas: 1 }]],
      colunas: [{ titulo: 'Disciplinas', largura: nome, alinhar: 'left' }, ...cls,
        { titulo: 'Média Final (Extenso)', largura: larg - nome - cls.reduce((s, c) => s + c.largura, 0), alinhar: 'left' }],
      linhas: [
        ...d.disciplinas.map((s) => [s.nome, ...s.notas.map((_, i) => notaOuTraco(s, i)), s.naoFrequentada ? TRACO : extenso(s.media)]),
        ['MÉDIA GERAL', ...d.classes.map(() => ''), extenso(d.mediaGeral)],
      ],
      destacar: (li) => li === d.disciplinas.length,
    };
  },
  // Disciplina | 7.ª | 8.ª | 9.ª | Média final | Média por extenso
  i_ciclo: (d, larg) => tabelaPorClasses(d, larg),
  // Disciplina | 10.ª | 11.ª | 12.ª | Média Final | Média por Extenso, agrupadas por Formação Geral / Específica / Opção
  ii_ciclo_geral: (d, larg) => tabelaPorClasses(d, larg),
  // Componentes de formação | Média final | Média por extenso, e no fim a Classificação Final do Curso pela fórmula
  // da escola: PC, PAP e (2 × PC + PAP) / 3 (modelo oficial) ou MA, PAP, NEC e (4 × MA + PAP + NEC) / 6
  ii_ciclo_tecnico(d, larg) { return tabelaTecnica(d, larg); },
  // Disciplina | Média Final | Média por Extenso, e no fim PC, PAT e (2 × PC + PAP) / 3, como no Diário da República
  i_ciclo_tecnico(d, larg) {
    return tabelaTecnica(d, larg, { coluna: 'DISCIPLINA', prova: 'Prova de Aptidão Profissional (PAT)' });
  },
};

function tabelaTecnica(d, larg, { coluna = 'COMPONENTES DE FORMAÇÃO', prova = 'Prova de Aptidão Profissional (PAP)' } = {}) {
  const nome = Math.round(larg * 0.56);
  const mediaCol = 82;
  const extenso = (v) => (v === null || v === undefined ? '' : `(${maiuscula(porExtenso(v))}) valores`);
  const t = d.tecnico ?? {};
  const linhas = linhasPorComponente(d, (s) => [s.nome, mediaOuTraco(s, ''), s.naoFrequentada ? TRACO : extenso(s.media)]);
  const finais = t.formula === '2pc_pap'
    ? [
      ['Média por Plano Curricular (PC)', ou(t.ma, ''), extenso(t.ma)],
      [prova, ou(t.pap, ''), extenso(t.pap)],
      ['Classificação Final por Curso = (2 × PC + PAP) / 3', ou(t.cfc, ''), extenso(t.cfc)],
    ]
    : [
      ['Média Anual (MA)', ou(t.ma, ''), extenso(t.ma)],
      ['Prova de Aptidão Profissional (PAP)', ou(t.pap, ''), extenso(t.pap)],
      ['Nota do Estágio Curricular (NEC)', ou(t.nec, ''), extenso(t.nec)],
      ['Classificação Final do Curso = (4×MA + PAP + NEC) / 6', ou(t.cfc, ''), extenso(t.cfc)],
    ];
  linhas.push(...finais);
  const ultima = linhas.length - 1;
  return {
    colunas: [{ titulo: coluna, largura: nome, alinhar: 'left' }, { titulo: 'MÉDIA FINAL', largura: mediaCol },
      { titulo: 'MÉDIA POR EXTENSO', largura: larg - nome - mediaCol, alinhar: 'left' }],
    linhas,
    destacar: (li) => li === ultima,
  };
}

function tabelaPorClasses(d, larg) {
  // «7.ª classe» cabe na coluna; no II Ciclo basta «10.ª» (como no modelo)
  const cls = d.classes.map((c) => (Number(c.codigo) >= 10 ? { titulo: `${c.codigo}.ª`, largura: 40 } : { titulo: `${c.codigo}.ª classe`, largura: 50 }));
  const mediaCol = 64;
  const nome = larg - mediaCol - 105 - cls.reduce((s, c) => s + c.largura, 0);
  const extenso = (v) => (v === null || v === undefined ? '' : `${maiuscula(porExtenso(v))} valores`);
  return {
    colunas: [{ titulo: 'Disciplina', largura: nome, alinhar: 'left' }, ...cls, { titulo: 'Média final', largura: mediaCol },
      { titulo: 'Média por extenso', largura: 105, alinhar: 'left' }],
    linhas: linhasPorComponente(d, (s) => [s.nome, ...s.notas.map((_, i) => notaOuTraco(s, i)), mediaOuTraco(s, ''),
      s.naoFrequentada ? TRACO : extenso(s.media)]),
  };
}

/** Canto superior esquerdo (modelo 2): «Visto», o cargo, a linha da assinatura e o nome de quem visa. */
function visto(doc, { cargo, nome }, margem) {
  const largura = 150;
  const y = margem - 18;
  doc.font('Times-Bold').fontSize(9).text('Visto', margem, y, { width: largura, align: 'center' });
  doc.font('Times-Roman').fontSize(8).text(`O(A) ${cargo ?? 'Director(a)/Secretário(a) Municipal'}`, margem, doc.y, { width: largura, align: 'center' });
  const linha = doc.y + 16;
  doc.moveTo(margem + 8, linha).lineTo(margem + largura - 8, linha).lineWidth(0.6).stroke();
  if (nome) doc.fontSize(8).text(nome, margem, linha + 3, { width: largura, align: 'center' });
}

export function certificado(d) {
  // A formação contínua tem um modelo à parte (módulos e horas, sem classes)
  if (d.ciclo === 'formacao_continua') return certificadoFormacaoContinua(d);
  const m = MODELOS[d.ciclo] ?? MODELOS.i_ciclo;
  const modelo2 = (d.modelo ?? 1) >= 2;
  const margem = 48;
  const doc = novoDocumento({ titulo: `Certificado ${d.numeroTexto} ${d.aluno.nome}`, margem });
  if (d.rascunho) marcaDagua(doc, 'RASCUNHO');
  const a = d.aluno;
  const e = d.escola;
  const larg = doc.page.width - 2 * margem;
  if (modelo2 && d.visto) visto(doc, d.visto, margem);
  // Os modelos oficiais não têm a data de nascimento nem a nacionalidade (a escola pode pô-las)
  const comNascimento = !modelo2 || Boolean(d.mostraNascimento);
  const classificacoes = modelo2 && d.ciclo === 'ii_ciclo_geral' ? 'por disciplinas' : m.classificacoes;

  cabecalho(doc, [
    { texto: 'REPÚBLICA DE ANGOLA', negrito: true, tamanho: 13 },
    { texto: 'MINISTÉRIO DA EDUCAÇÃO', negrito: true, tamanho: 13, espaco: 4 },
    ...(m.nomeEscolaNoTitulo ? [{ texto: e.nome.toUpperCase(), negrito: true, tamanho: 12, espaco: 3 }] : []),
    ...m.titulo.map((t) => ({ texto: t, negrito: true, tamanho: 12, espaco: 6 })),
    { texto: 'CERTIFICADO', negrito: true, tamanho: 20 },
  ], { tamanhoInsignia: 46 });

  // Caixa do número
  const caixa = { x: margem + larg - 160, y: doc.y - 4, w: 160, h: 19 };
  doc.rect(caixa.x, caixa.y, caixa.w, caixa.h).lineWidth(1.2).stroke();
  doc.font('Times-Bold').fontSize(11).text(`N.º ${d.numeroTexto}`, caixa.x + 6, caixa.y + 5, { width: caixa.w - 12 });
  doc.y = caixa.y + caixa.h + 8;

  // Se o nome já diz o tipo de escola ("Complexo Escolar…", "Escola…", "Instituto…"), não o repetimos
  const temTipo = /^(col[eé]gio|complexo|escola|instituto|liceu)/i.test(e.nome);
  const feminino = temTipo ? /^escola/i.test(e.nome) : Boolean(m.feminino);
  const tipoEscola = temTipo ? (feminino ? 'da' : 'do') : m.tipoEscola;
  const data = (iso, lacuna) => (iso ? (m.datasPorExtenso ? dataPorExtenso(iso) : dataCurta(iso)) : lacuna);
  const extensoMedia = porExtenso(d.mediaGeral);
  const partes = [
    [`${ou(e.director)}, Director(a) ${tipoEscola} ${e.nome}, ${feminino ? 'criada' : 'criado'} sob o Decreto Executivo n.º `
      + `${ou(e.decretoCriacao, '______/______')}, certifica que `],
    [a.nome, true],
    [`, filho(a) de ${ou(a.nomePai)} e de ${ou(a.nomeMae)}, `
      + `${comNascimento ? `nascido(a) aos ${data(a.dataNascimento, '____/____/______')}, ` : ''}`
      + `natural de ${ou(a.naturalidade)}, Município de ${ou(a.municipioNaturalidade)}, Província de ${ou(a.provinciaNaturalidade)}, `
      + `${m.nacionalidade && comNascimento ? `nacionalidade ${ou(a.nacionalidade, 'Angolana')}, ` : ''}`
      + `portador(a) do B.I./Passaporte n.º ${ou(a.documentoNumero)}, passado pelo ${a.documentoEmissaoEntidade || 'Arquivo de Identificação'} de `
      + `${ou(a.documentoEmissaoLocal)} aos ${data(a.documentoEmissaoData, '____/____/______')}, `
      + `concluiu no ano lectivo ${ou(d.anoConclusao, '________')} o ${m.prefixoCiclo ?? ''}`],
    [m.nomeCiclo, true],
    ...(m.area ? [[`, ${m.area} `], [ou(d.curso?.nome), true]] : []),
    [`, conforme o disposto na alínea ${m.alinea} do artigo 109.º da LBSEE n.º 17/16, de 7 de Outubro, com a Média Final de `],
    [`${ou(d.mediaGeral, '___')} (${maiuscula(extensoMedia) || '__________'}) valores`, true],
    [`, obtida nas seguintes classificações ${classificacoes}:`],
  ];
  doc.fontSize(11);
  paragrafo(doc, partes, { x: margem, y: doc.y, width: larg, align: 'justify', lineGap: 2 });
  doc.moveDown(0.5);

  // Tabela: altura das linhas ajustada para caber numa página
  const tabelaCert = TABELAS[d.ciclo] ?? TABELAS.i_ciclo;
  const { colunas, linhas, cabecalhoExtra, destacar } = tabelaCert(d, larg);
  const nLinhas = linhas.length + 1 + (cabecalhoExtra?.length ?? 0);
  const disponivel = doc.page.height - margem - doc.y - 170;
  const alturaLinha = Math.max(12, Math.min(17, Math.floor(disponivel / nLinhas)));
  const r = tabela(doc, {
    x: margem, y: doc.y, tamanho: Math.min(10.5, alturaLinha - 3), alturaLinha, colunas, linhas, cabecalhoExtra, destacar,
  });

  doc.y = r.fim + 10;
  const folha = d.folhaRegisto ? `, folha ${d.folhaRegisto}` : '';
  doc.font('Times-Roman').fontSize(11).text(
    `Para efeitos legais lhe é passado o presente CERTIFICADO, conforme consta do processo individual n.º ${a.numeroProcesso} `
    + `e do ${m.livro ?? 'livro de registo'} n.º ${ou(d.livroRegisto, '__________')}${folha}, assinado por mim e autenticado com carimbo `
    + 'a óleo/selo branco em uso neste estabelecimento de ensino.', margem, doc.y, { align: 'justify', width: larg, lineGap: 2 });
  doc.moveDown(0.6);
  if (e.privada) doc.text(`${e.nome}`, { width: larg });
  const p = partesData(d.dataEmissao);
  doc.text(`${ou(e.municipio, '__________')}, aos ${p.dia} de ${p.mes} de ${p.ano}.`, margem, doc.y,
    { width: larg, align: d.ciclo === 'primario' ? 'left' : 'center' });
  // No técnico também assina o Subdirector Pedagógico (DP 167/23, art. 54.º)
  const tresAssinaturas = modelo2 && d.ciclo === 'ii_ciclo_tecnico';
  assinaturas(doc, [{ titulo: 'Conferido por', nome: d.conferidoPor }, { titulo: 'O(A) Director(a)', nome: e.director },
    ...(tresAssinaturas ? [{ titulo: 'O(A) Subdirector(a) Pedagógico(a)', nome: e.subdirectorPedagogico }] : [])],
  { y: doc.y + 12, larguraLinha: tresAssinaturas ? 150 : 180 });
  blocoVerificacao(doc, d);
  rodape(doc, `${d.rascunho ? 'RASCUNHO sem valor legal. ' : ''}Documento n.º ${d.numeroTexto} emitido pelo sistema PJschool em ${dataCurta(d.dataEmissao)}. `
    + 'Válido só com a assinatura do(a) Director(a) e o carimbo a óleo/selo branco da escola.');
  return paraBuffer(doc);
}
