// Menu lateral: definido só aqui, para ter os mesmos itens, nomes e ordem em todas as páginas.
// Cada item é uma rota (o item activo vem da rota). Que páginas aparecem diz o painel do perfil, que vem da
// API (perfil.painel(), Fase 2); a API volta a verificar as permissões.
import { painelDe } from './paineisAntigos.js';

/** Perfis cujas turmas ficam num separador da Configuração, e não no menu. */
export const TURMAS_NA_CONFIGURACAO = ['director'];

/**
 * Grupos do menu para um perfil.
 * @param {string} perfil
 * @param {{ ehDirectorTurma?: boolean, painel?: { vista: string | null, paginas: string[] },
 *   propinas?: boolean, avaliacao?: 'notas'|'descritiva'|'estagio' }} [opcoes]
 *   painel: o da sessão (sem ele, o do perfil); propinas e avaliacao só contam no portal (encarregado e aluno)
 * @returns {{ titulo: string | null, itens: { nome: string, texto: string }[] }[]}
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
  const grupos = [
    // O Início fica no topo (sem título de grupo); o Painel passou para dentro dele
    { titulo: null, itens: professor ? [] : [{ nome: 'inicio', texto: 'Início' }] },
    {
      titulo: professor ? 'Turmas e avaliação' : 'Avaliação',
      itens: [
        ...item('acompanhamento', 'Acompanhamento'),
        // O director abre as turmas em Configuração › Turmas (TURMAS_NA_CONFIGURACAO)
        ...(TURMAS_NA_CONFIGURACAO.includes(perfil) ? [] : item('turmas', professor ? 'As minhas turmas' : 'Turmas')),
        ...(ehDirectorTurma ? item('direccao-turma', 'Direcção de turma') : []),
        ...item('lancar-notas', 'Lançar notas'),
        ...item('mapa-geral', 'Mapa geral'),
        // Distribuição dos professores pelas disciplinas e turmas
        ...item('distribuicao', 'Distribuição'),
        // Acesso mestre: o director liga-o para alterar as notas de qualquer turma
        ...item('mestre', 'Acesso mestre'),
      ],
    },
    {
      titulo: 'Secretaria',
      itens: [
        ...item('alunos', 'Alunos'),
        // Pedidos de acesso ao portal dos encarregados (antes só se abriam pelo aviso do início)
        ...item('acessos-portal', 'Pedidos de acesso'),
        ...item('matriculas', 'Matrículas'),
        ...item('pagamentos', 'Pagamentos'),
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
        { nome: 'portal-faltas', texto: 'Faltas' },
        ...(propinas ? [{ nome: 'portal-propinas', texto: 'Propinas' }] : []),
        { nome: 'portal-provas', texto: 'Provas' },
        { nome: 'portal-quadro-honra', texto: 'Quadro de honra' },
      ],
    },
    { titulo: 'Escola', itens: [{ nome: 'portal-avisos', texto: 'Avisos' }, { nome: 'portal-escola', texto: 'Contactos' }] },
  ];
}

/** Os itens do menu, sem grupos, pela ordem em que aparecem. */
export const itensMenu = (perfil, opcoes) => gruposMenu(perfil, opcoes).flatMap((g) => g.itens);
