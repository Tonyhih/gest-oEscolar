// Fontes das grelhas do catálogo, com um título legível. «oficial: false» mostra o selo «Fonte não oficial»:
// as grelhas mais completas do técnico-profissional são cópias de documentos do MED (DNESTP) publicadas no
// Scribd, sem data. Nos cursos de saúde a componente técnica vem dos folhetos dos cursos e as componentes
// sociocultural e científica vêm da proposta de currículo dos ITS de Luanda (2022), também no Scribd.
export const FONTES = [
  { codigo: 'med-tp-scribd-2', oficial: false, url: 'https://www.scribd.com/document/802077254/PLANO-CURRICULAR-NOVO',
    titulo: 'Plano curricular do ensino técnico-profissional (cópia de documento do MED)', nota: 'Cópia no Scribd, sem data.' },
  { codigo: 'med-tp-scribd-1', oficial: false, url: 'https://www.scribd.com/document/673238220/2Planos-dos-Cursos-Te-cnicos-Revisados-e-Actualizados',
    titulo: 'Planos dos cursos técnicos revistos e actualizados (cópia de documento do MED)', nota: 'Cópia no Scribd, sem data.' },
  { codigo: 'med-ge-studocu', oficial: false,
    url: 'https://www.scribd.com/document/898602674/Gesta-o-Empresarial-REPU-BLICA-DE-ANGOLA-MINISTE-RIO-DA-EDUCAC-A-O-DIRECC-A-O-NACIONAL-DO-ENSINO-Studocu',
    titulo: 'Plano curricular de Gestão Empresarial (cópia de documento do MED)', nota: 'Cópia no Scribd, sem data.' },
  { codigo: 'de-183-20', oficial: true,
    url: 'https://files.lex.ao/ministerio-da-educacao/2020/decreto-executivo-n-o-183-20-de-24-de-junho/download/decreto-executivo-n-o-183-20-de-24-de-junho_ministerio-da-educacao_lex-ao.pdf',
    titulo: 'Decreto Executivo n.º 183/20, de 24 de Junho (cursos de pescas)', nota: null },
  { codigo: 'inide-ii-ciclo', oficial: true, url: 'https://edumedia-depot.gei.de/bitstream/handle/11163/5841/1679539426.pdf?sequence=1',
    titulo: 'Planos curriculares do II Ciclo do Ensino Secundário Geral (INIDE)', nota: 'Anterior ao Decreto Presidencial 162/23.' },
  { codigo: 'inide-i-ciclo', oficial: true, url: 'https://www.ibe.unesco.org/curricula/angola/ao_lsfw_2005_por.pdf',
    titulo: 'Plano curricular do I Ciclo do Ensino Secundário Geral (INIDE)', nota: null },
  { codigo: 'inide-primario-2003', oficial: true, url: 'https://www.ibe.unesco.org/curricula/angola/ao_pr_2003_por.pdf',
    titulo: 'Plano curricular do Ensino Primário (INIDE, 2003)', nota: null },
  { codigo: 'de-169-24', oficial: true, url: 'https://angolex.com/paginas/decreto-executivo/regulamento-na-docencia-na-5a-e-6a-classe-169a-24a.html',
    titulo: 'Decreto Executivo n.º 169/24 (monodocência coadjuvada na 5.ª e 6.ª classe)', nota: null },
  { codigo: 'its-luanda-proposta-2022', oficial: false, url: 'https://www.scribd.com/document/564602604/Proposta-Do-Plano-Curricular-saude',
    titulo: 'Proposta de currículo dos cursos de saúde dos Institutos Técnicos de Saúde de Luanda (2022)',
    nota: 'Cópia no Scribd. Usada só nas componentes sociocultural e científica dos cursos de saúde.' },
  { codigo: 'eftsb-analises', oficial: false, url: 'https://www.rets.epsjv.fiocruz.br/sites/default/files/panfleto_analises_clinicas.pdf',
    titulo: 'Folheto do curso de Análises Clínicas (escola de técnicos de saúde)', nota: 'Só a componente técnica.' },
  { codigo: 'eftsb-enfermagem', oficial: false, url: 'https://www.rets.epsjv.fiocruz.br/sites/default/files/panfleto_enfermagem.pdf',
    titulo: 'Folheto do curso de Enfermagem (escola de técnicos de saúde)', nota: 'Só a componente técnica.' },
  { codigo: 'eftsb-estomatologia', oficial: false, url: 'https://www.rets.epsjv.fiocruz.br/sites/default/files/panfleto_estomatologia.pdf',
    titulo: 'Folheto do curso de Estomatologia (escola de técnicos de saúde)', nota: 'Só a componente técnica.' },
  { codigo: 'eftsb-fisioterapia', oficial: false, url: 'https://www.rets.epsjv.fiocruz.br/sites/default/files/panfleto_fisioterapia.pdf',
    titulo: 'Folheto do curso de Fisioterapia (escola de técnicos de saúde)', nota: 'Só a componente técnica.' },
  { codigo: 'med-iniciacao-2021', oficial: false, url: 'https://www.scribd.com/document/853470536/Programa-Classe-Iniciacao-2021-Final-15-10-2021-1',
    titulo: 'Programa da Iniciação – Educação Pré-Escolar (MED, 2021)', nota: 'Cópia no Scribd da 1.ª edição. Actividades de 25 a 30 minutos.' },
  { codigo: 'inide-formacao-professores-i-ciclo', oficial: false, url: 'https://www.scribd.com/document/452639593/Curriculo-de-formacao-de-professor-1º-Ciclo',
    titulo: 'Currículo de Formação de Professores do 1.º Ciclo do Ensino Secundário (INIDE)',
    nota: 'Cópia no Scribd, sem data. Plano por semestres (16 semanas cada).' },
  // Enviado pelo utilizador (PDF, sem endereço público): por isso sem url
  { codigo: 'inide-ensino-secundario-pedagogico-2019', oficial: true, url: '',
    titulo: 'Plano Curricular do Ensino Secundário Pedagógico (MED/INIDE, 2019)', nota: null },
];

// Fica fora do catálogo a agregação pedagógica (C048): é formação de professores (1.º e 2.º ano) e não cabe
// nas classes da escola.
export const CICLOS_DE_FORA = new Set(['agregacao']);

// Avisos por grelha, mostrados na página (a página também avisa quando o total sai dos limites)
export const NOTAS_DOS_PLANOS = {
  'C010|12': { totalFonte: 32, texto: 'As disciplinas somam 33 tempos e a fonte diz 32.' },
  'C039|11': { totalFonte: 28, texto: 'As disciplinas somam 29 tempos e a fonte diz 28.' },
};

// Grelhas cuja soma sai dos limites da página por causa da própria fonte (o aviso explica porquê)
const POS_LABORAL = 'Regime pós-laboral (noite): a fonte dá menos tempos por semana do que o regime de dia.';
const ESTAGIO = (t) => `A soma inclui o Estágio Curricular Supervisionado (${t} tempos), como na fonte.`;
const SAUDE = 'Junta a componente técnica do folheto do curso e as componentes sociocultural e científica da proposta '
  + 'de currículo dos ITS, por isso a soma pode passar o limite.';
const SAUDE_ESTAGIO = `${SAUDE} Inclui o Estágio Parcelar (15 tempos).`;
for (const curso of ['C002', 'C004', 'C006']) {
  for (const classe of ['10', '11', '12']) NOTAS_DOS_PLANOS[`${curso}|${classe}`] = { texto: POS_LABORAL };
  NOTAS_DOS_PLANOS[`${curso}|13`] = { texto: ESTAGIO(20) };
}
for (const curso of ['C007', 'C008', 'C009']) NOTAS_DOS_PLANOS[`${curso}|9`] = { texto: ESTAGIO(10) };
for (const curso of ['C015', 'C024']) NOTAS_DOS_PLANOS[`${curso}|13`] = { texto: ESTAGIO(20) };
// Geologia de Petróleo: totais conferidos com a linha TOTAL da fonte (40, 42, 38 e 36)
[['10', 40], ['11', 42], ['12', 38], ['13', 36]].forEach(([classe, total]) => {
  NOTAS_DOS_PLANOS[`C022|${classe}`] = { totalFonte: total, texto: `A fonte dá ${total} tempos nesta classe, acima do limite habitual.` };
});
for (const classe of ['10', '11', '12', '13']) {
  NOTAS_DOS_PLANOS[`C023|${classe}`] = { texto: 'Tempos como na fonte; a soma passa o limite habitual.' };
}
for (const curso of ['C058', 'C059']) {
  NOTAS_DOS_PLANOS[`${curso}|13`] = { texto: 'A 13.ª tem 30 tempos: Estágios e Seminários contam 20 + 5.' };
}
Object.assign(NOTAS_DOS_PLANOS, {
  'C044|10': { texto: SAUDE },
  'C045|10': { texto: SAUDE },
  'C045|11': { texto: SAUDE_ESTAGIO },
  'C045|12': { texto: `Só a componente técnica do folheto do curso. Inclui o Estágio Parcelar (15 tempos).` },
  'C046|10': { texto: SAUDE },
  'C046|12': { texto: 'Só a componente técnica do folheto do curso, por isso a soma fica abaixo do limite.' },
  'C047|10': { texto: SAUDE },
  'C047|11': { texto: SAUDE_ESTAGIO },
  'C047|12': { texto: `Só a componente técnica do folheto do curso. Inclui o Estágio Parcelar (15 tempos).` },
});

// Formação de Professores do I Ciclo (C050 a C057), pelo Plano Curricular do Ensino Secundário Pedagógico (2019).
// Na 11.ª duas disciplinas alternam por semana (semana A e semana B) com os mesmos 3 tempos, e ficam as duas na grelha;
// a fonte também tem Necessidades Educativas Especiais na 10.ª fora do total. Por isso a soma pode diferir da fonte.
// soma: o que as disciplinas da grelha somam; fonte: o «N.º Total de Horas/ Semana» da fonte (conferidos no teste).
export const TOTAIS_FORMACAO_PROFESSORES = {
  C050: { soma: [34, 34, 29, 26], fonte: [32, 31, 29, 26], alternam: ['Metodologia de Ensino do Português', 'Metodologia de Ensino da Educação Moral e Cívica'] },
  C051: { soma: [32, 32, 29, 26], fonte: [30, 29, 29, 26], alternam: ['Metodologia de Ensino do Francês', 'Metodologia de Ensino da Educação Moral e Cívica'] },
  C052: { soma: [32, 32, 29, 26], fonte: [30, 29, 29, 26], alternam: ['Metodologia de Ensino do Inglês', 'Metodologia de Ensino da Educação Moral e Cívica'] },
  C053: { soma: [31, 33, 28, 26], fonte: [29, 31, 28, 26], alternam: ['Metodologia de Ensino da Física', 'Metodologia de Ensino da Matemática'] },
  C054: { soma: [30, 34, 28, 26], fonte: [28, 31, 28, 26], alternam: ['Metodologia de Ensino da História', 'Metodologia de Ensino da Geografia'] },
  C055: { soma: [30, 34, 28, 26], fonte: [30, 31, 28, 26], alternam: ['Metodologia de Ensino da Química', 'Metodologia de Ensino da Biologia'] },
  C056: { soma: [32, 29, 28, 22], fonte: [30, 31, 28, 22], alternam: null },
  C057: { soma: [31, 32, 28, 27], fonte: [33, 29, 28, 27], alternam: ['Metodologia da Educação Física', 'Prática Pedagógica'] },
};
for (const [curso, { soma, fonte, alternam }] of Object.entries(TOTAIS_FORMACAO_PROFESSORES)) {
  ['10', '11', '12', '13'].forEach((classe, i) => {
    const partes = [];
    if (classe === '10' && curso === 'C057') partes.push('A fonte tem mais 2 tempos de Formação Facultativa na 10.ª, sem dizer a disciplina.');
    else if (classe === '10' && soma[i] !== fonte[i]) {
      partes.push('A fonte põe Necessidades Educativas Especiais (2 tempos) na 10.ª sem as contar no total.');
    }
    if (classe === '11' && alternam) partes.push(`Na 11.ª, ${alternam[0]} e ${alternam[1]} alternam por semana (semana A e semana B), com 3 tempos.`);
    if (classe === '13') partes.push('Metodologia de Ensino de Empreendedorismo é formação facultativa (2 tempos).');
    if (soma[i] !== fonte[i]) partes.push(`As disciplinas somam ${soma[i]} tempos e a fonte diz ${fonte[i]}.`);
    if (partes.length) NOTAS_DOS_PLANOS[`${curso}|${classe}`] = { totalFonte: soma[i] !== fonte[i] ? fonte[i] : undefined, texto: partes.join(' ') };
  });
}
