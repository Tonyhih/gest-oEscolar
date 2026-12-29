// Menu lateral: definido só aqui, para ter os mesmos itens, nomes e ordem em todas as páginas.
// Cada item é uma rota (o item activo vem da rota). Que páginas aparecem diz o painel do perfil, que vem da
// API (perfil.painel(), Fase 2); a API volta a verificar as permissões.
import { painelDe } from './paineisAntigos.js';

/** Perfis cujas turmas ficam num separador da Configuração, e não no menu. */
export const TURMAS_NA_CONFIGURACAO = ['director'];

/** Perfis com o grupo «Criar uma turma» no menu: os seis passos para pôr uma turma a funcionar, por ordem. */
export const PASSOS_TURMA_NO_MENU = ['director'];

/**
 * Os seis passos para pôr uma turma a funcionar, pela ordem em que se fazem. Os três primeiros abrem um separador
 * da Configuração (por isso levam a query); o 6.º é a página das credenciais, que pede a turma.
 */
const PASSOS_TURMA = [
  { id: 'passo-ano', nome: 'configuracao', query: { separador: 'anos' }, texto: 'Ano lectivo' },
  { id: 'passo-turma', nome: 'configuracao', query: { separador: 'turmas' }, texto: 'Nova turma' },
  { id: 'passo-dt', nome: 'configuracao', query: { separador: 'turmas', filtro: 'sem-dt' }, texto: 'Director de turma' },
  { id: 'passo-distribuicao', nome: 'distribuicao', texto: 'Distribuição' },
  { id: 'passo-matriculas', nome: 'matriculas', texto: 'Matrículas' },
  { id: 'passo-credenciais', nome: 'credenciais', texto: 'Credenciais' },
];

/** Chave única de um item do menu: o id, quando há mais de um item para a mesma rota, ou o nome da rota. */
export const chaveItem = (item) => item.id ?? item.nome;

/**
 * Grupos do menu para um perfil.
 * @param {string} perfil
 * @param {{ ehDirectorTurma?: boolean, painel?: { vista: string | null, paginas: string[] },
 *   propinas?: boolean, avaliacao?: 'notas'|'descritiva'|'estagio' }} [opcoes]
 *   painel: o da sessão (sem ele, o do perfil); propinas e avaliacao só contam no portal (encarregado e aluno)
 * @returns {{ titulo: string | null, itens: { nome: string, texto: string, id?: string, query?: object, passo?: number }[] }[]}
 */
export function gruposMenu(perfil, { ehDirectorTurma = false, painel, ...opcoesPortal } = {}) {
  if (!perfil) return [];
  const { vista, paginas } = painel ?? painelDe({ perfil });
  const ve = (nome) => paginas.includes(nome);
  const item = (nome, texto) => (ve(nome) ? [{ nome, texto }] : []);
  if (vista === 'plataforma') {
    // A palavra-passe dos directores: página à parte, que pede outra vez a palavra-passe do administrador
    return [{ titulo: null, itens: [...item('escolas', 'Escolas'), ...item('cobranca', 'Cobrança'), ...item('acesso-restrito', 'Acesso restrito')] }];
  }
  if (vista === 'portal') return gruposPortal(perfil, opcoesPortal);
  if (!vista) return [];

  const professor = vista === 'professor';
  // O director tem os passos da turma num grupo próprio: Distribuição e Matrículas saem dos outros grupos
  const comPassos = PASSOS_TURMA_NO_MENU.includes(perfil);
  const foraDosPassos = (nome, texto) => (comPassos ? [] : item(nome, texto));
  const passos = comPassos
    ? PASSOS_TURMA.filter((p) => ve(p.nome)).map((p) => ({ ...p, passo: PASSOS_TURMA.indexOf(p) + 1 }))
    : [];
  const grupos = [
    // O Início fica no topo (sem título de grupo); o Painel passou para dentro dele
    { titulo: null, itens: professor ? [] : [{ nome: 'inicio', texto: 'Início' }] },
    // Logo a seguir ao Início: os passos para pôr uma turma a funcionar, numerados pela ordem em que se fazem
    { titulo: 'Criar uma turma', itens: passos },
    {
      titulo: professor ? 'Turmas e avaliação' : 'Avaliação',
      itens: [
        ...item('acompanhamento', 'Acompanhamento'),
        // O director abre as turmas em Configuração › Turmas (TURMAS_NA_CONFIGURACAO)
        ...(TURMAS_NA_CONFIGURACAO.includes(perfil) ? [] : item('turmas', professor ? 'As minhas turmas' : 'Turmas')),
        ...item('meu-horario', 'O meu horário'),
        ...(ehDirectorTurma ? item('direccao-turma', 'Direcção de turma') : []),
        // O director de turma abre o das suas turmas; a direcção pedagógica vê todas e liberta o acesso
        ...(ehDirectorTurma || !professor ? item('conselhos', 'Conselho de notas') : []),
        ...item('lancar-notas', 'Lançar notas'),
        ...item('mapa-geral', 'Mapa geral'),
        // Distribuição dos professores pelas disciplinas e turmas
        ...foraDosPassos('distribuicao', 'Distribuição'),
        // Horário automático das turmas (director e subdirectores)
        ...item('horario', 'Horário'),
        // Acesso mestre: o director liga-o para alterar as notas de qualquer turma
        ...item('mestre', 'Acesso mestre'),
        // O que mudou nas mini-pautas do professor
        ...item('auditoria-notas', 'Auditoria'),
      ],
    },
    {
      titulo: 'Secretaria',
      itens: [
        ...item('alunos', 'Alunos'),
        // Pedidos de acesso ao portal dos encarregados (antes só se abriam pelo aviso do início)
        ...item('acessos-portal', 'Pedidos de acesso'),
        ...foraDosPassos('matriculas', 'Matrículas'),
        ...item('pagamentos', 'Pagamentos'),
        // Só nas escolas com a facturação ligada (RF122): a página vem no painel da sessão do director
        ...item('facturacao', 'Facturação'),
        ...item('pedidos-documentos', 'Documentos'),
        ...item('estagios', 'Estágios'),
      ],
    },
    // O Perfil (dados da conta, email e palavra-passe) vem antes da Escola; também abre pelo nome no fundo do menu
    { titulo: 'Conta', itens: item('perfil', 'Perfil') },
    {
      titulo: 'Escola',
      itens: [...item('configuracao', 'Configuração'), ...item('utilizadores', 'Utilizadores'), ...item('auditoria', 'Auditoria')],
    },
  ];
  return grupos.filter((g) => g.itens.length);
}

/** Nome da página das notas no portal, conforme a avaliação da classe. */
export const TEXTO_AVALIACAO = { notas: 'Notas', descritiva: 'Avaliação', estagio: 'Estágio' };

/**
 * Menu do portal: o Início (dashboard com gráficos e ranking) e uma página para cada parte da informação do aluno.
 * As Propinas saem do menu quando a escola não as mostra ao aluno.
 */
function gruposPortal(perfil, { propinas = true, avaliacao = 'notas' } = {}) {
  const aluno = perfil === 'aluno';
  return [
    { titulo: null, itens: [{ nome: 'portal', texto: 'Início' }] },
    {
      titulo: aluno ? 'O meu percurso' : 'O educando',
      itens: [
        { nome: 'portal-notas', texto: TEXTO_AVALIACAO[avaliacao] ?? 'Notas' },
        { nome: 'portal-horario', texto: 'Horário' },
        { nome: 'portal-faltas', texto: 'Faltas' },
        ...(propinas ? [{ nome: 'portal-propinas', texto: 'Propinas' }] : []),
        { nome: 'portal-provas', texto: 'Provas' },
        { nome: 'portal-quadro-honra', texto: 'Quadro de honra' },
      ],
    },
    { titulo: 'Escola', itens: [{ nome: 'portal-avisos', texto: 'Avisos' }, { nome: 'portal-escola', texto: 'Contactos' }] },
  ];
}

/**
 * O item do menu activo na rota actual (a chave dele), ou null. Entre os itens da mesma rota ganha o que tem
 * mais valores da query iguais aos do endereço (Configuração › Turmas com o filtro «sem director de turma» é o
 * passo 3, sem o filtro é o passo 2); um item sem query só ganha se nenhum com query servir.
 * @param {{ itens: object[] }[]} grupos
 * @param {{ name?: string | symbol | null, query?: object }} rota
 */
export function itemActivo(grupos, rota) {
  let melhor = null;
  let pontos = -1;
  for (const i of grupos.flatMap((g) => g.itens)) {
    if (i.nome !== rota.name) continue;
    const chaves = Object.keys(i.query ?? {});
    if (!chaves.every((k) => (rota.query?.[k] ?? '') === i.query[k])) continue;
    if (chaves.length > pontos) { melhor = chaveItem(i); pontos = chaves.length; }
  }
  return melhor;
}

/** Os itens do menu, sem grupos, pela ordem em que aparecem. */
export const itensMenu = (perfil, opcoes) => gruposMenu(perfil, opcoes).flatMap((g) => g.itens);
