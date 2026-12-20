import { createRouter, createWebHashHistory } from 'vue-router';

// Hash history (#/...): no GitHub Pages, recarregar a página não dá 404.
// As vistas são carregadas só quando são precisas (import dinâmico), para a primeira página ser leve (RNF06).

const SP = 'subdirector_pedagogico';
const SA = 'subdirector_administrativo';
const TODOS = ['director', SP, SA, 'secretaria', 'coordenador', 'professor'];

// O portal tinha separadores (#/portal?separador=notas): as ligações antigas abrem a página nova
const SEPARADORES_ANTIGOS = { notas: 'portal-notas', faltas: 'portal-faltas', propinas: 'portal-propinas', escola: 'portal-escola' };
export function separadorAntigo(para) {
  const nome = SEPARADORES_ANTIGOS[para.query.separador];
  if (!nome) return true;
  const { separador: _, ...query } = para.query;
  return { name: nome, query };
}

export const rotas = [
  { path: '/entrar', name: 'entrar', component: () => import('@/views/EntrarView.vue'), meta: { publica: true, ecraCheio: true, titulo: 'Entrar' } },
  { path: '/activar', name: 'activar', component: () => import('@/views/ActivarView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Activar a conta' } },
  { path: '/recuperar', name: 'recuperar', component: () => import('@/views/RecuperarView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Recuperar a palavra-passe' } },
  { path: '/pedir-acesso', name: 'pedir-acesso', component: () => import('@/views/PedirAcessoView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Pedir acesso' } },
  { path: '/trocar-palavra-passe', name: 'trocar-palavra-passe', component: () => import('@/views/TrocarPalavraPasseView.vue'),
    meta: { titulo: 'Alterar palavra-passe', permiteTroca: true } },
  { path: '/privacidade', name: 'privacidade', component: () => import('@/views/PrivacidadeView.vue'),
    meta: { publica: true, sempre: true, titulo: 'Privacidade' } },
  { path: '/', name: 'inicio', component: () => import('@/views/InicioView.vue'), meta: { titulo: 'Início' } },

  { path: '/plataforma/escolas', name: 'escolas', component: () => import('@/views/EscolasView.vue'),
    meta: { perfis: ['admin_plataforma'], titulo: 'Escolas' } },
  { path: '/plataforma/cobranca', name: 'cobranca', component: () => import('@/views/CobrancaView.vue'),
    meta: { perfis: ['admin_plataforma'], titulo: 'Cobrança' } },
  { path: '/plataforma/acesso-restrito', name: 'acesso-restrito', component: () => import('@/views/AcessoRestritoView.vue'),
    meta: { perfis: ['admin_plataforma'], titulo: 'Acesso restrito' } },

  { path: '/utilizadores', name: 'utilizadores', component: () => import('@/views/UtilizadoresView.vue'),
    meta: { perfis: ['director'], titulo: 'Utilizadores' } },
  { path: '/configuracao', name: 'configuracao', component: () => import('@/views/configuracao/ConfiguracaoView.vue'),
    meta: { perfis: ['director', SP, SA, 'coordenador'], titulo: 'Configuração' } },

  { path: '/alunos', name: 'alunos', component: () => import('@/views/AlunosView.vue'),
    meta: { perfis: ['director', SP, SA, 'secretaria', 'coordenador'], titulo: 'Alunos' } },
  { path: '/alunos/:id', name: 'aluno', component: () => import('@/views/AlunoView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Aluno' } },

  { path: '/acessos-portal', name: 'acessos-portal', component: () => import('@/views/PedidosAcessoView.vue'),
    meta: { perfis: ['director', SA, 'secretaria'], titulo: 'Pedidos de acesso' } },
  { path: '/matriculas', name: 'matriculas', component: () => import('@/views/MatriculasView.vue'),
    meta: { perfis: ['director', SA, 'secretaria'], titulo: 'Matrículas' } },
  { path: '/distribuicao', name: 'distribuicao', component: () => import('@/views/DistribuicaoView.vue'),
    meta: { perfis: ['director', 'subdirector_pedagogico', 'coordenador'], titulo: 'Distribuição' } },
  { path: '/turmas', name: 'turmas', component: () => import('@/views/TurmasView.vue'), meta: { perfis: TODOS, titulo: 'Turmas' } },
  { path: '/turmas/:id', name: 'turma', component: () => import('@/views/TurmaView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Turma' } },
  { path: '/turmas/:id/notas/:disciplina', name: 'notas', component: () => import('@/views/NotasView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Notas' } },
  { path: '/turmas/:id/descritiva', name: 'descritiva', component: () => import('@/views/DescritivaView.vue'), props: true,
    meta: { perfis: ['professor', 'director'], titulo: 'Avaliação descritiva' } },
  { path: '/mestre', name: 'mestre', component: () => import('@/views/MestreView.vue'),
    meta: { perfis: ['director'], titulo: 'Acesso mestre' } },
  { path: '/turmas/:id/faltas', name: 'faltas', component: () => import('@/views/FaltasView.vue'), props: true,
    meta: { perfis: ['director', SP, 'professor'], titulo: 'Faltas' } },
  { path: '/turmas/:id/conselho', name: 'conselho', component: () => import('@/views/ConselhoView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Conselho de notas' } },
  { path: '/lancar-notas', name: 'lancar-notas', component: () => import('@/views/LancarNotasView.vue'),
    meta: { perfis: ['professor'], titulo: 'Lançar notas' } },
  { path: '/mapa-geral', name: 'mapa-geral', component: () => import('@/views/MapaGeralView.vue'),
    meta: { perfis: ['professor'], titulo: 'Mapa geral' } },
  { path: '/perfil', name: 'perfil', component: () => import('@/views/PerfilView.vue'),
    meta: { perfis: ['admin_plataforma', ...TODOS], titulo: 'O meu perfil' } },
  { path: '/direccao-turma', name: 'direccao-turma', component: () => import('@/views/DireccaoTurmaView.vue'),
    meta: { perfis: ['professor'], titulo: 'Direcção de turma' } },
  { path: '/quadro-honra-especial', name: 'quadro-honra-especial', component: () => import('@/views/QuadroHonraEspecialView.vue'),
    meta: { perfis: ['director', SP, 'secretaria'], titulo: 'Quadro de honra especial' } },
  { path: '/turmas/:id/ranking', name: 'ranking', component: () => import('@/views/RankingView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Ranking' } },
  { path: '/turmas/:id/pautas', name: 'pautas', component: () => import('@/views/PautasView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Pautas' } },

  { path: '/pagamentos', name: 'pagamentos', component: () => import('@/views/FinancasView.vue'),
    meta: { perfis: ['director', SA, 'secretaria'], titulo: 'Pagamentos' } },
  { path: '/estagios', name: 'estagios', component: () => import('@/views/EstagiosView.vue'),
    meta: { perfis: ['director', SP, SA, 'secretaria', 'coordenador'], titulo: 'Estágios e TFC' } },
  { path: '/acompanhamento', name: 'acompanhamento', component: () => import('@/views/AcompanhamentoView.vue'),
    meta: { perfis: ['director', SP], titulo: 'Acompanhamento pedagógico' } },
  { path: '/pedidos-documentos', name: 'pedidos-documentos', component: () => import('@/views/PedidosDocumentosView.vue'),
    meta: { perfis: ['director', SA, 'secretaria'], titulo: 'Pedidos de documentos' } },
  { path: '/turmas/:id/mapa-geral', name: 'mapa-turma', component: () => import('@/views/MapaTurmaView.vue'), props: true,
    meta: { perfis: TODOS, titulo: 'Mapa geral da turma' } },
  // O Painel passou para o Início (transição por classe e alunos por turno)
  { path: '/painel', name: 'painel', redirect: { name: 'inicio' } },
  // Portal do encarregado e do aluno: o Início é um dashboard (gráficos e ranking); o resto tem uma página no menu
  { path: '/portal', component: () => import('@/views/PortalView.vue'), meta: { perfis: ['encarregado', 'aluno'], portal: true },
    children: [
      { path: '', name: 'portal', component: () => import('@/views/portal/PortalInicioView.vue'), meta: { titulo: 'Início' },
        beforeEnter: separadorAntigo },
      { path: 'notas', name: 'portal-notas', component: () => import('@/views/portal/PortalNotasView.vue'), meta: { titulo: 'Notas' } },
      { path: 'faltas', name: 'portal-faltas', component: () => import('@/views/portal/PortalFaltasView.vue'), meta: { titulo: 'Faltas' } },
      { path: 'propinas', name: 'portal-propinas', component: () => import('@/views/portal/PortalPropinasView.vue'), meta: { titulo: 'Propinas' } },
      { path: 'provas', name: 'portal-provas', component: () => import('@/views/portal/PortalProvasView.vue'), meta: { titulo: 'Provas' } },
      { path: 'quadro-honra', name: 'portal-quadro-honra', component: () => import('@/views/portal/PortalQuadroHonraView.vue'),
        meta: { titulo: 'Quadro de honra' } },
      { path: 'avisos', name: 'portal-avisos', component: () => import('@/views/portal/PortalAvisosView.vue'), meta: { titulo: 'Avisos' } },
      { path: 'escola', name: 'portal-escola', component: () => import('@/views/portal/PortalEscolaView.vue'), meta: { titulo: 'Contactos da escola' } },
    ] },
  { path: '/auditoria', name: 'auditoria', component: () => import('@/views/AuditoriaView.vue'),
    meta: { perfis: ['director'], titulo: 'Auditoria' } },

  { path: '/:caminho(.*)*', redirect: '/' },
];

/**
 * Guarda de navegação. Não é uma medida de segurança: a API verifica sempre as permissões.
 * Serve para não mostrar ecrãs que o perfil não pode usar.
 */
export function guarda(auth) {
  return async (para) => {
    await auth.iniciar();
    if (para.meta.sempre) return true;
    if (para.meta.publica) return auth.autenticado ? { name: 'inicio' } : true;
    if (!auth.autenticado) return { name: 'entrar', query: { r: para.fullPath } };
    if (auth.trocaPendente && !para.meta.permiteTroca) return { name: 'trocar-palavra-passe' };
    // O encarregado e o aluno só têm as páginas do portal
    if (auth.temPerfil('encarregado', 'aluno')) return para.meta.portal || para.meta.permiteTroca ? true : { name: 'portal' };
    if (para.meta.perfis && !auth.temPerfil(...para.meta.perfis)) return { name: 'inicio' };
    return true;
  };
}

export function criarRouter(auth) {
  const router = createRouter({
    history: createWebHashHistory(),
    routes: rotas,
    scrollBehavior: () => ({ top: 0 }),
  });
  router.beforeEach(guarda(auth));
  router.afterEach((para) => { document.title = `${para.meta.titulo ?? 'Início'} · PJschool`; });
  return router;
}
