// Recurso para sessões guardadas antes da Fase 2 (sem `painel` no /auth/eu): o que cada perfil vê no
// front-end, igual a dominio/utilizadores/perfis.js na API. Usado só quando a sessão não traz o painel
// (por exemplo, a sessão guardada no aparelho para usar sem internet). As sessões duram no máximo 7 dias:
// este ficheiro pode sair depois de todas terem sido renovadas.

const DA_TURMA = ['aluno', 'turmas', 'turma', 'notas', 'conselho', 'ranking', 'pautas', 'mapa-turma', 'perfil'];
const PORTAL = ['portal', 'portal-notas', 'portal-faltas', 'portal-propinas', 'portal-provas', 'portal-quadro-honra',
  'portal-avisos', 'portal-escola', 'portal-horario'];

export const PAINEIS_ANTIGOS = Object.freeze({
  admin_plataforma: { vista: 'plataforma', paginas: ['escolas', 'cobranca', 'acesso-restrito', 'aparelhos', 'perfil'] },
  director: { vista: 'escola', paginas: [...DA_TURMA, 'utilizadores', 'auditoria', 'configuracao', 'alunos', 'acessos-portal',
    'matriculas', 'distribuicao', 'horario', 'descritiva', 'mestre', 'faltas', 'quadro-honra-especial', 'pagamentos', 'estagios',
    'acompanhamento', 'pedidos-documentos', 'credenciais', 'conselhos', 'comunicados', 'comunicado-novo', 'comunicado'] },
  subdirector_pedagogico: { vista: 'escola', paginas: [...DA_TURMA, 'configuracao', 'alunos', 'distribuicao', 'horario', 'faltas',
    'quadro-honra-especial', 'estagios', 'acompanhamento', 'conselhos'] },
  subdirector_administrativo: { vista: 'escola', paginas: [...DA_TURMA, 'configuracao', 'alunos', 'acessos-portal', 'matriculas',
    'pagamentos', 'estagios', 'pedidos-documentos', 'horario'] },
  secretaria: { vista: 'escola', paginas: [...DA_TURMA, 'alunos', 'acessos-portal', 'matriculas', 'quadro-honra-especial',
    'pagamentos', 'estagios', 'pedidos-documentos'] },
  coordenador: { vista: 'escola', paginas: [...DA_TURMA, 'configuracao', 'alunos', 'distribuicao', 'estagios'] },
  professor: { vista: 'professor', paginas: [...DA_TURMA, 'descritiva', 'faltas', 'lancar-notas', 'mapa-geral', 'direccao-turma',
    'conselhos', 'auditoria-notas', 'meu-horario'] },
  encarregado: { vista: 'portal', paginas: PORTAL },
  aluno: { vista: 'portal', paginas: PORTAL },
});

const SEM_PAINEL = Object.freeze({ vista: null, paginas: [] });

/**
 * O painel da sessão: o que veio da API ou, numa sessão antiga, o do perfil.
 * @param {{ perfil?: string, painel?: { vista: string | null, paginas: string[] } } | null} utilizador
 * @returns {{ vista: string | null, paginas: string[] }}
 */
export function painelDe(utilizador) {
  if (!utilizador) return SEM_PAINEL;
  if (utilizador.painel?.paginas) return utilizador.painel;
  return PAINEIS_ANTIGOS[utilizador.perfil] ?? SEM_PAINEL;
}
