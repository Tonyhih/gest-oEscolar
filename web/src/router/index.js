import { createRouter, createWebHashHistory } from 'vue-router';
import { TURMAS_NA_CONFIGURACAO } from '@/util/menu.js';
import { entradaDoRegresso, entradaPlataformaLembrada, marcarIndexacao } from '@/util/entradaPlataforma.js';

// Hash history (#/...): no GitHub Pages, recarregar a página não dá 404.
// As vistas são carregadas só quando são precisas (import dinâmico), para a primeira página ser leve (RNF06).

// As páginas que cada perfil abre vêm do painel do perfil (API, perfil.painel().paginas; Fase 2). Uma rota
// com meta.restrita só abre se o nome dela estiver nessas páginas.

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
  // Entrada da administração da plataforma: fora do menu de opções do ecrã de entrada, sem ligações e não indexada
  { path: '/plataforma/entrar', name: 'entrar-plataforma', component: () => import('@/views/EntrarPlataformaView.vue'),
    meta: { publica: true, ecraCheio: true, semIndexar: true, titulo: 'Administração' } },
  { path: '/activar', name: 'activar', component: () => import('@/views/ActivarView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Activar a conta' } },
  { path: '/recuperar', name: 'recuperar', component: () => import('@/views/RecuperarView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Recuperar a palavra-passe' } },
  { path: '/esqueci-palavra-passe', name: 'esqueci-palavra-passe', component: () => import('@/views/EsqueciPalavraPasseView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Esqueci a palavra-passe' } },
  { path: '/repor-palavra-passe', name: 'repor-palavra-passe', component: () => import('@/views/ReporPalavraPasseView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Nova palavra-passe' } },
  // Aberta pela ligação do email: funciona com ou sem sessão
  { path: '/confirmar-email', name: 'confirmar-email', component: () => import('@/views/ConfirmarEmailView.vue'),
    meta: { publica: true, sempre: true, ecraCheio: true, titulo: 'Confirmar o email' } },
  { path: '/pedir-acesso', name: 'pedir-acesso', component: () => import('@/views/PedirAcessoView.vue'),
    meta: { publica: true, ecraCheio: true, titulo: 'Pedir acesso' } },
  { path: '/trocar-palavra-passe', name: 'trocar-palavra-passe', component: () => import('@/views/TrocarPalavraPasseView.vue'),
    meta: { titulo: 'Alterar palavra-passe', portal: true } },
  { path: '/privacidade', name: 'privacidade', component: () => import('@/views/PrivacidadeView.vue'),
    meta: { publica: true, sempre: true, titulo: 'Privacidade' } },
  { path: '/', name: 'inicio', component: () => import('@/views/InicioView.vue'), meta: { titulo: 'Início' } },

  { path: '/plataforma/escolas', name: 'escolas', component: () => import('@/views/EscolasView.vue'),
    meta: { restrita: true, titulo: 'Escolas' } },
  { path: '/plataforma/cobranca', name: 'cobranca', component: () => import('@/views/CobrancaView.vue'),
    meta: { restrita: true, titulo: 'Cobrança' } },
  { path: '/plataforma/acesso-restrito', name: 'acesso-restrito', component: () => import('@/views/AcessoRestritoView.vue'),
    meta: { restrita: true, titulo: 'Acesso restrito' } },
  { path: '/plataforma/aparelhos', name: 'aparelhos', component: () => import('@/views/AparelhosView.vue'),
    meta: { restrita: true, titulo: 'Aparelhos' } },

  { path: '/utilizadores', name: 'utilizadores', component: () => import('@/views/UtilizadoresView.vue'),
    meta: { restrita: true, titulo: 'Utilizadores' } },
  { path: '/configuracao', name: 'configuracao', component: () => import('@/views/configuracao/ConfiguracaoView.vue'),
    meta: { restrita: true, titulo: 'Configuração' } },

  { path: '/alunos', name: 'alunos', component: () => import('@/views/AlunosView.vue'),
    meta: { restrita: true, titulo: 'Alunos' } },
  { path: '/alunos/:id', name: 'aluno', component: () => import('@/views/AlunoView.vue'), props: true,
    meta: { restrita: true, titulo: 'Aluno' } },

  { path: '/acessos-portal', name: 'acessos-portal', component: () => import('@/views/PedidosAcessoView.vue'),
    meta: { restrita: true, titulo: 'Pedidos de acesso' } },
  { path: '/matriculas', name: 'matriculas', component: () => import('@/views/MatriculasView.vue'),
    meta: { restrita: true, titulo: 'Matrículas' } },
  // Passo 6 de «Criar uma turma»: as folhas de acesso ao portal de uma turma
  { path: '/credenciais', name: 'credenciais', component: () => import('@/views/CredenciaisView.vue'),
    meta: { restrita: true, titulo: 'Credenciais' } },
  { path: '/distribuicao', name: 'distribuicao', component: () => import('@/views/DistribuicaoView.vue'),
    meta: { restrita: true, titulo: 'Distribuição' } },
  { path: '/horario', name: 'horario', component: () => import('@/views/HorarioView.vue'),
    meta: { restrita: true, titulo: 'Horário' } },
  { path: '/turmas', name: 'turmas', component: () => import('@/views/TurmasView.vue'), meta: { restrita: true, titulo: 'Turmas' } },
  { path: '/turmas/:id', name: 'turma', component: () => import('@/views/TurmaView.vue'), props: true,
    meta: { restrita: true, titulo: 'Turma' } },
  { path: '/turmas/:id/notas/:disciplina', name: 'notas', component: () => import('@/views/NotasView.vue'), props: true,
    meta: { restrita: true, titulo: 'Notas' } },
  { path: '/turmas/:id/descritiva', name: 'descritiva', component: () => import('@/views/DescritivaView.vue'), props: true,
    meta: { restrita: true, titulo: 'Avaliação descritiva' } },
  { path: '/mestre', name: 'mestre', component: () => import('@/views/MestreView.vue'),
    meta: { restrita: true, titulo: 'Acesso mestre' } },
  { path: '/turmas/:id/faltas', name: 'faltas', component: () => import('@/views/FaltasView.vue'), props: true,
    meta: { restrita: true, titulo: 'Faltas' } },
  { path: '/turmas/:id/conselho', name: 'conselho', component: () => import('@/views/ConselhoView.vue'), props: true,
    meta: { restrita: true, titulo: 'Conselho de notas' } },
  // Conselho de notas no menu: as turmas do director de turma, ou todas para a direcção pedagógica
  { path: '/conselhos', name: 'conselhos', component: () => import('@/views/ConselhosView.vue'),
    meta: { restrita: true, titulo: 'Conselho de notas' } },
  { path: '/lancar-notas', name: 'lancar-notas', component: () => import('@/views/LancarNotasView.vue'),
    meta: { restrita: true, titulo: 'Lançar notas' } },
  { path: '/mapa-geral', name: 'mapa-geral', component: () => import('@/views/MapaGeralView.vue'),
    meta: { restrita: true, titulo: 'Mapa geral' } },
  { path: '/perfil', name: 'perfil', component: () => import('@/views/PerfilView.vue'),
    meta: { restrita: true, portal: true, titulo: 'O meu perfil' } },
  // Todos os perfis com sessão (também o portal): o que está guardado neste aparelho para usar sem rede
  { path: '/sem-internet', name: 'sem-internet', component: () => import('@/views/SemInternetView.vue'),
    meta: { portal: true, titulo: 'Disponível sem internet' } },
  { path: '/direccao-turma', name: 'direccao-turma', component: () => import('@/views/DireccaoTurmaView.vue'),
    meta: { restrita: true, titulo: 'Direcção de turma' } },
  { path: '/quadro-honra-especial', name: 'quadro-honra-especial', component: () => import('@/views/QuadroHonraEspecialView.vue'),
    meta: { restrita: true, titulo: 'Quadro de honra especial' } },
  { path: '/turmas/:id/ranking', name: 'ranking', component: () => import('@/views/RankingView.vue'), props: true,
    meta: { restrita: true, titulo: 'Ranking' } },
  { path: '/turmas/:id/pautas', name: 'pautas', component: () => import('@/views/PautasView.vue'), props: true,
    meta: { restrita: true, titulo: 'Pautas' } },

  { path: '/pagamentos', name: 'pagamentos', component: () => import('@/views/FinancasView.vue'),
    meta: { restrita: true, titulo: 'Pagamentos' } },
  { path: '/estagios', name: 'estagios', component: () => import('@/views/EstagiosView.vue'),
    meta: { restrita: true, titulo: 'Estágios e TFC' } },
  { path: '/acompanhamento', name: 'acompanhamento', component: () => import('@/views/AcompanhamentoView.vue'),
    meta: { restrita: true, titulo: 'Acompanhamento pedagógico' } },
  { path: '/pedidos-documentos', name: 'pedidos-documentos', component: () => import('@/views/PedidosDocumentosView.vue'),
    meta: { restrita: true, titulo: 'Pedidos de documentos' } },
  // Comunicados livres da direcção: lista/gestão, editor (novo e editar) e página de um comunicado
  { path: '/comunicados', name: 'comunicados', component: () => import('@/views/comunicados/ComunicadosView.vue'),
    meta: { restrita: true, titulo: 'Comunicados' } },
  { path: '/comunicados/novo', name: 'comunicado-novo', component: () => import('@/views/comunicados/ComunicadoEditarView.vue'),
    meta: { restrita: true, titulo: 'Novo comunicado' } },
  { path: '/comunicados/:id', name: 'comunicado', component: () => import('@/views/comunicados/ComunicadoView.vue'), props: true,
    meta: { restrita: true, titulo: 'Comunicado' } },
  { path: '/turmas/:id/mapa-geral', name: 'mapa-turma', component: () => import('@/views/MapaTurmaView.vue'), props: true,
    meta: { restrita: true, titulo: 'Mapa geral da turma' } },
  // O Painel passou para o Início (transição por classe e alunos por turno)
  { path: '/painel', name: 'painel', redirect: { name: 'inicio' } },
  // Portal do encarregado e do aluno: o Início é um dashboard (gráficos e ranking); o resto tem uma página no menu
  { path: '/portal', component: () => import('@/views/PortalView.vue'), meta: { restrita: true, portal: true },
    children: [
      { path: '', name: 'portal', component: () => import('@/views/portal/PortalInicioView.vue'), meta: { titulo: 'Início' },
        beforeEnter: separadorAntigo },
      { path: 'notas', name: 'portal-notas', component: () => import('@/views/portal/PortalNotasView.vue'), meta: { titulo: 'Notas' } },
      { path: 'faltas', name: 'portal-faltas', component: () => import('@/views/portal/PortalFaltasView.vue'), meta: { titulo: 'Faltas' } },
      { path: 'horario', name: 'portal-horario', component: () => import('@/views/portal/PortalHorarioView.vue'), meta: { titulo: 'Horário' } },
      { path: 'propinas', name: 'portal-propinas', component: () => import('@/views/portal/PortalPropinasView.vue'), meta: { titulo: 'Propinas' } },
      { path: 'provas', name: 'portal-provas', component: () => import('@/views/portal/PortalProvasView.vue'), meta: { titulo: 'Provas' } },
      { path: 'quadro-honra', name: 'portal-quadro-honra', component: () => import('@/views/portal/PortalQuadroHonraView.vue'),
        meta: { titulo: 'Quadro de honra' } },
      { path: 'avisos', name: 'portal-avisos', component: () => import('@/views/portal/PortalAvisosView.vue'), meta: { titulo: 'Avisos' } },
      { path: 'escola', name: 'portal-escola', component: () => import('@/views/portal/PortalEscolaView.vue'), meta: { titulo: 'Contactos da escola' } },
    ] },
  { path: '/o-meu-horario', name: 'meu-horario', component: () => import('@/views/MeuHorarioView.vue'),
    meta: { restrita: true, titulo: 'O meu horário' } },
  // A auditoria do professor: só o que mudou nas suas mini-pautas
  { path: '/auditoria-notas', name: 'auditoria-notas', component: () => import('@/views/AuditoriaNotasView.vue'),
    meta: { restrita: true, titulo: 'Auditoria' } },
  { path: '/auditoria', name: 'auditoria', component: () => import('@/views/AuditoriaView.vue'),
    meta: { restrita: true, titulo: 'Auditoria' } },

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
    // O encarregado e o aluno só têm as páginas do portal, o perfil e a palavra-passe
    if (auth.painel.vista === 'portal') return para.meta.portal ? true : { name: 'portal' };
    if (para.meta.restrita && !auth.podeVer(para.name)) return { name: 'inicio' };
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
  // A sessão terminada, o «Sair» e o bloqueio da administração voltam à entrada dela, não à da escola
  router.beforeEach((para) => entradaDoRegresso(para, entradaPlataformaLembrada()));
  // O director tem as turmas em Configuração › Turmas: os atalhos e o «← Turmas» levam para lá, com o filtro
  router.beforeEach((para) => (para.name === 'turmas' && TURMAS_NA_CONFIGURACAO.includes(auth.perfil)
    ? { name: 'configuracao', query: { ...para.query, separador: 'turmas' } } : true));
  router.afterEach((para) => {
    document.title = `${para.meta.titulo ?? 'Início'} · PJschool`;
    marcarIndexacao(document, Boolean(para.meta.semIndexar));
  });
  return router;
}
