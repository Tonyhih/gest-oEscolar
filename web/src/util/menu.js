// Menu lateral: definido só aqui, para ter os mesmos itens, nomes e ordem em todas as páginas.
// Cada item é uma rota (o item activo vem da rota). A API volta a verificar as permissões.

const SP = 'subdirector_pedagogico';
const SA = 'subdirector_administrativo';
const DIRECCAO = ['director', SP, SA, 'coordenador'];

/**
 * Grupos do menu para um perfil.
 * @param {string} perfil
 * @param {{ ehDirectorTurma?: boolean }} [opcoes]
 * @returns {{ titulo: string | null, itens: { nome: string, texto: string }[] }[]}
 */
export function gruposMenu(perfil, { ehDirectorTurma = false } = {}) {
  if (!perfil) return [];
  if (perfil === 'admin_plataforma') {
    return [{ titulo: null, itens: [
      { nome: 'escolas', texto: 'Escolas' }, { nome: 'cobranca', texto: 'Cobrança' },
      // A palavra-passe dos directores: página à parte, que pede outra vez a palavra-passe do administrador
      { nome: 'acesso-restrito', texto: 'Acesso restrito' },
    ] }];
  }
  if (perfil === 'encarregado' || perfil === 'aluno') {
    return [{ titulo: null, itens: [{ nome: 'portal', texto: perfil === 'aluno' ? 'O meu portal' : 'Os meus educandos' }] }];
  }

  const tem = (...perfis) => perfis.includes(perfil);
  const professor = perfil === 'professor';
  const grupos = [
    // O Início fica no topo (sem título de grupo); o Painel passou para dentro dele
    { titulo: null, itens: professor ? [] : [{ nome: 'inicio', texto: 'Início' }] },
    {
      titulo: professor ? 'Turmas e avaliação' : 'Avaliação',
      itens: [
        ...(tem('director', SP) ? [{ nome: 'acompanhamento', texto: 'Acompanhamento' }] : []),
        { nome: 'turmas', texto: professor ? 'As minhas turmas' : 'Turmas' },
        ...(professor && ehDirectorTurma ? [{ nome: 'direccao-turma', texto: 'Direcção de turma' }] : []),
        ...(professor ? [{ nome: 'lancar-notas', texto: 'Lançar notas' }, { nome: 'mapa-geral', texto: 'Mapa geral' }] : []),
        // Distribuição dos professores pelas disciplinas e turmas
        ...(tem('director', SP, 'coordenador') ? [{ nome: 'distribuicao', texto: 'Distribuição' }] : []),
        // Acesso mestre: o director liga-o para alterar as notas de qualquer turma
        ...(perfil === 'director' ? [{ nome: 'mestre', texto: 'Acesso mestre' }] : []),
      ],
    },
    {
      titulo: 'Secretaria',
      itens: [
        ...(tem(...DIRECCAO, 'secretaria') ? [{ nome: 'alunos', texto: 'Alunos' }] : []),
        // Pedidos de acesso ao portal dos encarregados (antes só se abriam pelo aviso do início)
        ...(tem('director', SA, 'secretaria') ? [{ nome: 'acessos-portal', texto: 'Pedidos de acesso' }] : []),
        ...(tem('director', SA, 'secretaria') ? [{ nome: 'matriculas', texto: 'Matrículas' }] : []),
        ...(tem('director', SA, 'secretaria') ? [{ nome: 'pagamentos', texto: 'Pagamentos' }, { nome: 'pedidos-documentos', texto: 'Documentos' }] : []),
        ...(tem(...DIRECCAO, 'secretaria') ? [{ nome: 'estagios', texto: 'Estágios' }] : []),
      ],
    },
    {
      titulo: 'Escola',
      itens: [
        ...(tem(...DIRECCAO) ? [{ nome: 'configuracao', texto: 'Configuração' }] : []),
        // Só o director: contas e auditoria
        ...(perfil === 'director' ? [{ nome: 'utilizadores', texto: 'Utilizadores' }, { nome: 'auditoria', texto: 'Auditoria' }] : []),
      ],
    },
    { titulo: 'Conta', itens: professor ? [{ nome: 'perfil', texto: 'Perfil' }] : [] },
  ];
  return grupos.filter((g) => g.itens.length);
}

/** Os itens do menu, sem grupos, pela ordem em que aparecem. */
export const itensMenu = (perfil, opcoes) => gruposMenu(perfil, opcoes).flatMap((g) => g.itens);
