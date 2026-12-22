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
    titulo: 'Folheto do curso de Enfermagem (escola de técnicos de saúde)', nota: 'Só a componente técnica; a 12.ª e a 13.ª sem horas.' },
  { codigo: 'eftsb-estomatologia', oficial: false, url: 'https://www.rets.epsjv.fiocruz.br/sites/default/files/panfleto_estomatologia.pdf',
    titulo: 'Folheto do curso de Estomatologia (escola de técnicos de saúde)', nota: 'Só a componente técnica.' },
  { codigo: 'eftsb-fisioterapia', oficial: false, url: 'https://www.rets.epsjv.fiocruz.br/sites/default/files/panfleto_fisioterapia.pdf',
    titulo: 'Folheto do curso de Fisioterapia (escola de técnicos de saúde)', nota: 'Só a componente técnica.' },
];

// Fica fora do catálogo a agregação pedagógica (C048): é formação de professores (1.º e 2.º ano) e não cabe
// nas classes da escola.
export const CICLOS_DE_FORA = new Set(['agregacao']);

// Avisos por grelha, mostrados na página (a página também avisa quando o total sai dos limites)
export const NOTAS_DOS_PLANOS = {
  'C010|12': { totalFonte: 32, texto: 'As disciplinas somam 33 tempos e a fonte diz 32.' },
  'C039|11': { totalFonte: 28, texto: 'As disciplinas somam 29 tempos e a fonte diz 28.' },
};
