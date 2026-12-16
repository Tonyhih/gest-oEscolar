// Perfis do ecrã de entrada: textos da apresentação e os passos de «Como aceder».
// A entrada é a mesma para todos (utilizador PJ…, email, telemóvel ou n.º de processo, e a palavra-passe); o perfil escolhido só adapta o ecrã.
export const PERFIS_ENTRADA = {
  aluno: {
    area: 'Área do aluno',
    nome: 'Aluno',
    rotulo: 'Aluno(a)',
    icone: 'portal',
    resumo: 'Notas, faltas e horário',
    titulo: 'Aluno',
    texto: 'Acompanha as tuas notas, faltas, provas e horário, onde estiveres.',
    vantagens: ['As tuas notas e quanto precisas para passar', 'Faltas e próximas provas', 'Horário da turma e boletim em PDF'],
    passos: [
      'Pede o teu código de acesso à secretaria ou ao teu director de turma.',
      'Abre «Tenho um código da escola», escreve o teu n.º de processo e o código, e escolhe a tua palavra-passe.',
      'Entra sempre com o n.º de processo (está no cartão de estudante) e a tua palavra-passe.',
      'Esqueceste-te da palavra-passe? Usa o código de recuperação que guardaste ao activar a conta.',
    ],
  },
  professor: {
    area: 'Área do professor',
    nome: 'Professor',
    rotulo: 'Professor(a)',
    icone: 'notas',
    resumo: 'Notas, faltas e pautas',
    titulo: 'Professor',
    texto: 'Faça a gestão de todo o processo pedagógico de forma simples: avaliação contínua, provas, faltas e pautas.',
    vantagens: ['Avaliação contínua e MAC calculado', 'Faltas por aula', 'Mapa geral e conselho de notas'],
    passos: [
      'A conta é criada pela direcção da escola, que lhe atribui as turmas e as disciplinas.',
      'Recebe do director o seu utilizador (PJ seguido de 6 letras e números) e a palavra-passe.',
      'Entre com o utilizador PJ (ou com o email, se a escola o registou) e essa palavra-passe.',
      'Esqueceu-se da palavra-passe? Peça ao director: ele tem a lista de acessos.',
    ],
  },
  encarregado: {
    area: 'Área do encarregado',
    nome: 'Encarregado',
    rotulo: 'Encarregado(a)',
    icone: 'alunos',
    resumo: 'Acompanhar os educandos',
    titulo: 'Encarregado de educação',
    texto: 'Acompanhe os seus educandos: notas publicadas, faltas, avisos e propinas.',
    vantagens: ['Todos os educandos numa conta', 'Avisos de faltas e notas', 'Propinas e recibos'],
    passos: [
      'Na matrícula, a escola entrega-lhe um código de activação (em papel, com QR, ou por WhatsApp).',
      'Abra «Tenho um código da escola», escreva o seu telemóvel e o código, e escolha a sua palavra-passe.',
      'Entre sempre com o número de telemóvel: vê todos os seus educandos na mesma conta.',
      'Esqueceu-se da palavra-passe? Use o código de recuperação que guardou ao activar a conta.',
    ],
  },
  director: {
    area: 'Área do director',
    nome: 'Director',
    rotulo: 'Director(a)',
    icone: 'painel',
    resumo: 'Direcção, subdirecção e coordenação',
    titulo: 'Director',
    texto: 'Acompanhe a escola em tempo real: painel de indicadores, turmas, pautas, publicação de notas e auditoria.',
    vantagens: ['Painel com a transição por classe', 'Publicação e correcção de notas', 'Utilizadores e auditoria'],
    passos: [
      'A conta do director é criada pela administração da plataforma.',
      'Recebe o email de acesso e uma palavra-passe provisória; no primeiro acesso, escolha uma só sua.',
      'O director cria as contas dos subdirectores, da secretaria, da coordenação e dos professores: o sistema gera o utilizador PJ e a palavra-passe.',
      'Subdirectores e coordenação entram também por esta opção, com o utilizador PJ que o director lhes entregou.',
    ],
  },
  secretaria: {
    area: 'Área da secretaria',
    nome: 'Secretária',
    rotulo: 'Secretária',
    icone: 'matriculas',
    resumo: 'Matrículas, propinas e documentos',
    titulo: 'Secretária',
    texto: 'Matrículas, processos dos alunos, propinas, recibos e documentos oficiais num só lugar.',
    vantagens: ['Matrículas e importação de listas', 'Propinas e recibos em PDF', 'Declarações e certificados'],
    passos: [
      'A conta é criada pelo director da escola.',
      'Recebe do director o seu utilizador (PJ seguido de 6 letras e números) e a palavra-passe.',
      'Entre com o utilizador PJ (ou com o email, se a escola o registou) e essa palavra-passe.',
      'Esqueceu-se da palavra-passe? Peça ao director: ele tem a lista de acessos.',
    ],
  },
};

export const ORDEM_PERFIS = ['director', 'professor', 'secretaria', 'aluno', 'encarregado'];

const CHAVE = 'ge-perfil-entrada';
/** O perfil escolhido da última vez neste aparelho (ou null). */
export function perfilLembrado() {
  try {
    const p = localStorage.getItem(CHAVE);
    return PERFIS_ENTRADA[p] ? p : null;
  } catch { return null; }
}
export function lembrarPerfil(p) {
  try { localStorage.setItem(CHAVE, p); } catch { /* sem armazenamento: não faz mal */ }
}
