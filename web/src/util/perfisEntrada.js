// Perfis do ecrã de entrada: textos da apresentação e os passos de «Como aceder».
// A entrada é a mesma para todos (utilizador numérico, telemóvel, n.º de processo ou email, e a palavra-passe); o perfil escolhido só adapta o ecrã.
export const PERFIS_ENTRADA = {
  aluno: {
    area: 'Área do aluno',
    nome: 'Aluno',
    rotulo: 'Aluno(a)',
    icone: 'portal',
    resumo: 'Notas, faltas e provas',
    titulo: 'Aluno',
    texto: 'Acompanha as tuas notas, faltas e provas, onde estiveres.',
    vantagens: ['As tuas notas e quanto precisas para passar', 'Faltas e próximas provas', 'Boletim em PDF'],
    passos: [
      'A secretaria ou o teu director de turma dá-te uma folha com a palavra-passe: a tua conta já fica activa.',
      'Entra com o teu n.º de processo (está no cartão de estudante) e essa palavra-passe, e escolhe logo a tua.',
      'Depois entras sempre com o n.º de processo e a palavra-passe que escolheste.',
      'Esqueceste-te da palavra-passe? Usa o código de recuperação que guardaste no primeiro acesso.',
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
      'Recebe do director o seu utilizador (4 números, por exemplo 4827) e uma palavra-passe provisória.',
      'Entre com o utilizador (4 números), o seu telemóvel, sem o +244, ou o seu email, e essa palavra-passe; no primeiro acesso, escolha uma só sua.',
      'Esqueceu-se da palavra-passe? Peça ao director uma nova (provisória).',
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
      'Na matrícula, a escola activa a sua conta e entrega-lhe uma palavra-passe (em papel, com QR, ou por WhatsApp).',
      'Entre com o seu número de telemóvel e essa palavra-passe, e escolha logo a sua.',
      'Entre sempre com o número de telemóvel: vê todos os seus educandos na mesma conta.',
      'Não tem telemóvel? A escola dá-lhe um utilizador (o n.º de processo do educando e dois algarismos) e uma palavra-passe em papel.',
      'Esqueceu-se da palavra-passe? Use o código de recuperação que guardou no primeiro acesso.',
    ],
  },
  director: {
    area: 'Área do director',
    nome: 'Director',
    rotulo: 'Director(a)',
    icone: 'painel',
    resumo: 'Direcção da escola',
    titulo: 'Director',
    texto: 'Acompanhe a escola em tempo real: painel de indicadores, turmas, pautas, publicação de notas e auditoria.',
    vantagens: ['Painel com a transição por classe', 'Publicação e correcção de notas', 'Utilizadores e auditoria'],
    passos: [
      'A conta do director é criada pela administração da plataforma.',
      'Recebe o utilizador (4 números) e uma palavra-passe provisória; no primeiro acesso, escolha uma só sua e, em «Utilizadores», junte o seu telemóvel para entrar também com ele. Também pode entrar com o seu email.',
      'O director cria as contas dos subdirectores, da coordenação, da secretaria e dos professores: o sistema gera o utilizador (4 números) e uma palavra-passe provisória, que cada pessoa troca no primeiro acesso.',
      'Cada conta criada pelo director tem a sua opção neste ecrã (Subdirector pedagógico, Subdirector administrativo, Coordenador, Professor, Secretária).',
    ],
  },
  subdirector_pedagogico: {
    area: 'Área do subdirector pedagógico',
    nome: 'Subdirector pedagógico',
    rotulo: 'Subdirector(a) pedagógico(a)',
    icone: 'acompanhamento',
    resumo: 'Notas, pautas e acompanhamento',
    titulo: 'Subdirector pedagógico',
    texto: 'Acompanhe o lançamento das notas, o aproveitamento e os alunos em risco; gira turmas, pautas e o plano de estudos.',
    vantagens: ['Lançamento de notas por turma', 'Aproveitamento e alunos em risco', 'Turmas, pautas e plano de estudos'],
    passos: [
      'A conta é criada pelo director da escola.',
      'Recebe do director o seu utilizador (4 números, por exemplo 4827) e uma palavra-passe provisória.',
      'Escolha a opção «Subdirector pedagógico» e entre com o utilizador (4 números), o seu telemóvel, sem o +244, ou o seu email, e essa palavra-passe; no primeiro acesso, escolha uma só sua.',
      'Esqueceu-se da palavra-passe? Peça ao director uma nova (provisória).',
    ],
  },
  subdirector_administrativo: {
    area: 'Área do subdirector administrativo',
    nome: 'Subdirector administrativo',
    rotulo: 'Subdirector(a) administrativo(a)',
    icone: 'pagamentos',
    resumo: 'Finanças, matrículas e secretaria',
    titulo: 'Subdirector administrativo',
    texto: 'Acompanhe a receita, as propinas em atraso e as matrículas, e o trabalho da secretaria.',
    vantagens: ['Receita do mês e devedores', 'Matrículas e preçário', 'Relatório mensal em PDF'],
    passos: [
      'A conta é criada pelo director da escola.',
      'Recebe do director o seu utilizador (4 números, por exemplo 4827) e uma palavra-passe provisória.',
      'Escolha a opção «Subdirector administrativo» e entre com o utilizador (4 números), o seu telemóvel, sem o +244, ou o seu email, e essa palavra-passe; no primeiro acesso, escolha uma só sua.',
      'Esqueceu-se da palavra-passe? Peça ao director uma nova (provisória).',
    ],
  },
  coordenador: {
    area: 'Área da coordenação',
    nome: 'Coordenador',
    rotulo: 'Coordenador(a)',
    icone: 'conselho',
    resumo: 'Cursos, turmas e estágios',
    titulo: 'Coordenador',
    texto: 'Organize os cursos e os planos, atribua os professores às turmas e acompanhe os estágios.',
    vantagens: ['Cursos e disciplinas-chave', 'Professores por turma', 'Estágios e TFC'],
    passos: [
      'A conta é criada pelo director da escola.',
      'Recebe do director o seu utilizador (4 números, por exemplo 4827) e uma palavra-passe provisória.',
      'Escolha a opção «Coordenador» e entre com o utilizador (4 números), o seu telemóvel, sem o +244, ou o seu email, e essa palavra-passe; no primeiro acesso, escolha uma só sua.',
      'Esqueceu-se da palavra-passe? Peça ao director uma nova (provisória).',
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
      'Recebe do director o seu utilizador (4 números, por exemplo 4827) e uma palavra-passe provisória.',
      'Entre com o utilizador (4 números), o seu telemóvel, sem o +244, ou o seu email, e essa palavra-passe; no primeiro acesso, escolha uma só sua.',
      'Esqueceu-se da palavra-passe? Peça ao director uma nova (provisória).',
    ],
  },
};

/** Os perfis da apresentação (carrossel e cartões). */
export const ORDEM_PERFIS = ['director', 'professor', 'secretaria', 'aluno', 'encarregado'];
/** As opções de «Aceder à sua conta como»: o director, cada conta que ele cria, o aluno e o encarregado. */
export const ORDEM_ENTRADA = ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'coordenador',
  'professor', 'secretaria', 'aluno', 'encarregado'];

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
