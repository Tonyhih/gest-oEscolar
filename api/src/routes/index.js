import { Router } from 'express';
import { validar } from '../middleware/validar.js';
import { exigirAutenticacao, contextoSistema } from '../middleware/autenticacao.js';
import {
  exigirPerfil, GESTAO, PERFIS_ESCOLA, PEDAGOGICA, ADMINISTRATIVA, SUBDIRECTOR_PEDAGOGICO, SUBDIRECTOR_ADMINISTRATIVO,
} from '../middleware/autorizacao.js';
import { limitarLogin, limitarPedidos, limitarGeral, limitarCaros } from '../middleware/limites.js';
import { paginacao, paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { exigirAcessoRestrito } from '../middleware/acessoRestrito.js';
import * as C from '../controllers/index.js';
import { NotasController } from '../controladores/NotasController.js';
import { MatriculasController } from '../controladores/MatriculasController.js';
import { FinancasController } from '../controladores/FinancasController.js';

/**
 * Todas as rotas da API (montadas em /api/v1). A ordem dos middlewares é sempre:
 * autenticação → perfil → validação → controlador. As verificações por recurso
 * (professor da turma, director de turma, mesma escola) estão nos serviços.
 */
export function criarRotas(config) {
  const r = Router();
  const auth = exigirAutenticacao(config);
  const auth2 = exigirAutenticacao(config, { permitirTrocaPendente: true });
  const perfil = exigirPerfil;
  const v = validar;
  const A = C.auth(config);

  const DIR = ['director'];                      // só o director: contas, activar o ano lectivo, auditoria
  const PED = PEDAGOGICA;                        // director e subdirector pedagógico
  const ADM = ADMINISTRATIVA;                    // director e subdirector administrativo
  const SP = SUBDIRECTOR_PEDAGOGICO;
  const SA = SUBDIRECTOR_ADMINISTRATIVO;
  const EST = [...PED, 'coordenador'];           // estrutura: direcção pedagógica e coordenador
  const SEC = ['secretaria', SA];                // trabalho da secretaria (o subdirector administrativo também)
  const LEITURA_ALUNOS = ['director', SP, SA, 'secretaria', 'coordenador', 'professor'];

  // Limites (revisão de segurança, etapa 12): geral por sessão ou IP; PDFs e importações por utilizador
  r.use(limitarGeral(config.limiteGeral ?? { limite: 600, janelaMs: 5 * 60 * 1000 }));
  const { caro, caroSeFicheiro } = limitarCaros(config.limiteCaros ?? { limite: 60, janelaMs: 10 * 60 * 1000 });

  // ---------------------------------------------------------- Sistema e autenticação
  r.get('/saude', C.sistema.saude);
  // Um só contador por IP para todas as entradas públicas (login, activar e recuperar): quem falha
  // no login não ganha mais tentativas por mudar de ecrã. Por identificador, ver services/tentativas.js.
  const limiteEntrada = limitarLogin(config.limiteLogin);
  r.post('/auth/login', contextoSistema, limiteEntrada, v({ body: E.login }), A.entrar);
  r.get('/auth/eu', auth2, A.eu);
  r.post('/auth/renovar', auth, A.renovar);
  r.post('/auth/sair', auth2, A.sair); // termina esta sessão no servidor
  // «Sair» feito sem rede: o telemóvel envia só o identificador da sessão quando a ligação volta
  r.post('/auth/sair-pendente', contextoSistema, limitarPedidos(config.limitePedidos ?? 10), v({ body: E.sairPendente }), A.sairPendente);
  r.post('/auth/palavra-passe', auth2, v({ body: E.alterarPalavraPasse }), A.alterarPalavraPasse);
  // Encarregados: activar a conta com o código da escola, repor a palavra-passe e pedir o acesso (públicas)
  const AC = C.acessosCtrl(config);
  r.post('/auth/activar', contextoSistema, limiteEntrada, v({ body: E.activarConta }), AC.activar);
  r.post('/auth/recuperar', contextoSistema, limiteEntrada, v({ body: E.recuperarConta }), AC.recuperar);
  // Alunos: activar a conta com o n.º de processo e o código, e repor a palavra-passe (públicas)
  r.post('/auth/activar-aluno', contextoSistema, limiteEntrada, v({ body: E.activarContaAluno }), AC.activarAluno);
  r.post('/auth/recuperar-aluno', contextoSistema, limiteEntrada, v({ body: E.recuperarContaAluno }), AC.recuperarAluno);
  r.post('/auth/pedido-acesso', contextoSistema, limitarPedidos(config.limitePedidos ?? 10), v({ body: E.pedidoAcesso }), AC.pedir);

  // ---------------------------------------------------------- Plataforma (só o administrador)
  const AP = [auth, perfil('admin_plataforma')];
  // Acesso restrito: a palavra-passe dos directores só depois de o administrador confirmar a sua (aberto nesta sessão)
  const acessoRestrito = exigirAcessoRestrito;
  const AR = C.acessoRestritoCtrl;
  r.get('/plataforma/acesso-restrito', ...AP, AR.estado);
  r.post('/plataforma/acesso-restrito/entrar', ...AP, v({ body: E.entrarAcessoRestrito }), AR.entrar);
  r.post('/plataforma/acesso-restrito/sair', ...AP, AR.sair);
  r.patch('/plataforma/acesso-restrito/pedido-obrigatorio', ...AP, exigirAcessoRestrito, v({ body: E.pedidoObrigatorio }), AR.pedidoObrigatorio);
  r.get('/plataforma/escolas', ...AP, v({ query: paginacao }), C.escolas.listar);
  r.post('/plataforma/escolas', ...AP, v({ body: E.escola }), C.escolas.criar);
  r.patch('/plataforma/escolas/:id', ...AP, v({ params: paramsId, body: E.estadoEscola }), C.escolas.actualizar);
  r.patch('/plataforma/escolas/:id/local', ...AP, v({ params: paramsId, body: E.localEscola }), C.escolas.actualizarLocal);
  r.get('/plataforma/escolas/:id/logotipo', ...AP, v({ params: paramsId }), C.escolas.logotipo);
  r.put('/plataforma/escolas/:id/logotipo', ...AP, v({ params: paramsId, body: E.logotipo }), C.escolas.guardarLogotipo);
  r.delete('/plataforma/escolas/:id/logotipo', ...AP, v({ params: paramsId }), C.escolas.apagarLogotipo);
  r.post('/plataforma/escolas/:id/director', ...AP, v({ params: paramsId, body: E.pessoaConta }), C.escolas.criarDirector);
  r.get('/plataforma/escolas/:id/equipa', ...AP, v({ params: paramsId }), C.escolas.equipa);
  r.post('/plataforma/escolas/:id/director/mudar', ...AP, v({ params: paramsId, body: E.mudarDirector }), C.escolas.mudarDirector);
  r.post('/plataforma/escolas/:id/director/palavra-passe', ...AP, acessoRestrito, v({ params: paramsId, body: E.redefinirPalavraPasseDirector }), C.escolas.redefinirPalavraPasseDirector);
  r.get('/plataforma/escolas/:id/director/palavra-passe/nota', ...AP, acessoRestrito, caro, v({ params: paramsId, query: E.notaPedidoPalavraPasse }), C.escolas.notaPedidoPalavraPasse);
  r.get('/plataforma/escolas/:id/director/pedidos', ...AP, acessoRestrito, v({ params: paramsId }), C.escolas.pedidosPalavraPasse);
  r.get('/plataforma/escolas/:id/director/pedidos/:pedidoId', ...AP, acessoRestrito, v({ params: E.paramsPedidoPalavraPasse }), C.escolas.pedidoPalavraPasse);
  // Cobrança: definições, preço por aluno, notas de cobrança e o registo de pago ou não pago
  const CB = C.cobrancaCtrl;
  r.get('/plataforma/definicoes', ...AP, CB.definicoes);
  r.patch('/plataforma/definicoes', ...AP, v({ body: E.definicoesPlataforma }), CB.actualizarDefinicoes);
  r.get('/plataforma/cobranca', ...AP, CB.resumo);
  r.put('/plataforma/escolas/:id/preco-aluno', ...AP, v({ params: paramsId, body: E.precoEscola }), CB.definirPreco);
  r.post('/plataforma/escolas/:id/notas-cobranca', ...AP, v({ params: paramsId, body: E.novaNotaCobranca }), CB.emitir);
  r.get('/plataforma/notas-cobranca', ...AP, v({ query: E.filtroNotasCobranca }), CB.listar);
  r.get('/plataforma/notas-cobranca/:id/pdf', ...AP, caro, v({ params: paramsId }), CB.pdf);
  r.patch('/plataforma/notas-cobranca/:id/pagamento', ...AP, v({ params: paramsId, body: E.pagamentoNotaCobranca }), CB.pagamento);
  r.get('/plataforma/auditoria', ...AP, v({ query: E.filtroAuditoriaPlataforma }), CB.auditoria);

  // ---------------------------------------------------------- Utilizadores da escola
  r.get('/utilizadores', auth, perfil(...DIR), v({ query: E.filtroUtilizadores.merge(paginacao) }), C.utilizadoresCtrl.listar);
  r.get('/utilizadores/credenciais/pdf', auth, perfil(...DIR), caro, C.utilizadoresCtrl.credenciaisPdf);
  r.post('/utilizadores', auth, perfil(...DIR), v({ body: E.novoUtilizador }), C.utilizadoresCtrl.criar);
  r.post('/utilizadores/importar', auth, perfil(...DIR), caro, v({ body: E.importarUtilizadores }), C.utilizadoresCtrl.importar);
  r.patch('/utilizadores/:id', auth, perfil(...DIR), v({ params: paramsId, body: E.actualizarUtilizador }), C.utilizadoresCtrl.actualizar);
  r.delete('/utilizadores/:id', auth, perfil(...DIR), v({ params: paramsId }), C.apagarCtrl.utilizador);
  r.post('/utilizadores/:id/repor-palavra-passe', auth, perfil(...DIR), v({ params: paramsId }), C.utilizadoresCtrl.reporPalavraPasse);

  // ---------------------------------------------------------- Estrutura de ensino
  const S = C.estruturaCtrl;
  const escola = [auth, perfil(...PERFIS_ESCOLA)];
  r.get('/anos-lectivos', ...escola, S.listarAnos);
  r.post('/anos-lectivos', auth, perfil(...PED), v({ body: E.anoLectivo }), S.criarAno);
  r.patch('/anos-lectivos/:id', auth, perfil(...PED), v({ params: paramsId, body: E.actualizarAno }), S.actualizarAno);
  // Prazo de lançamento prolongado só para uma turma (direcção pedagógica)
  r.get('/anos-lectivos/:id/prolongamentos', auth, perfil(...PED), v({ params: paramsId }), S.listarProlongamentos);
  r.put('/turmas/:id/trimestres/:n/prolongamento', auth, perfil(...PED), v({ params: E.paramsTurmaTrimestre, body: E.prolongamentoTurma }), S.prolongarTrimestreTurma);
  r.delete('/anos-lectivos/:id', auth, perfil(...PED), v({ params: paramsId }), C.apagarCtrl.ano);
  r.post('/anos-lectivos/:id/activar', auth, perfil(...DIR), v({ params: paramsId }), S.activarAno);
  r.get('/catalogo/classes', ...escola, S.catalogo);
  r.get('/classes', ...escola, S.listarClasses);
  r.post('/classes', auth, perfil(...PED), v({ body: E.classe }), S.criarClasse);
  r.patch('/classes/:id', auth, perfil(...PED), v({ params: paramsId, body: E.configClasse }), S.actualizarClasse);
  r.delete('/classes/:id', auth, perfil(...PED), v({ params: paramsId }), C.apagarCtrl.classe);
  r.get('/cursos', ...escola, S.listarCursos);
  r.post('/cursos', auth, perfil(...EST), v({ body: E.curso }), S.criarCurso);
  r.patch('/cursos/:id', auth, perfil(...EST), v({ params: paramsId, body: E.actualizarCurso }), S.actualizarCurso);
  r.delete('/cursos/:id', auth, perfil(...EST), v({ params: paramsId }), C.apagarCtrl.curso);
  r.get('/disciplinas', ...escola, S.listarDisciplinas);
  r.post('/disciplinas', auth, perfil(...EST), v({ body: E.disciplina }), S.criarDisciplina);
  r.patch('/disciplinas/:id', auth, perfil(...EST), v({ params: paramsId, body: E.actualizarDisciplina }), S.actualizarDisciplina);
  r.delete('/disciplinas/:id', auth, perfil(...EST), v({ params: paramsId }), C.apagarCtrl.disciplina);
  r.get('/planos-curriculares', ...escola, v({ query: E.filtroPlanos }), S.listarPlanos);
  r.post('/planos-curriculares', auth, perfil(...EST), v({ body: E.plano }), S.criarPlano);
  r.put('/planos-curriculares/:id', auth, perfil(...EST), v({ params: paramsId, body: E.substituirPlano }), S.substituirPlano);
  r.delete('/planos-curriculares/:id', auth, perfil(...EST), v({ params: paramsId }), C.apagarCtrl.plano);

  // ---------------------------------------------------------- Pessoas
  const P = C.pessoasCtrl;
  r.get('/alunos', auth, perfil(...LEITURA_ALUNOS), v({ query: E.filtroAlunos }), P.listarAlunos);
  r.post('/alunos', auth, perfil(...SEC), v({ body: E.aluno }), P.criarAluno);
  r.get('/alunos/:id', auth, perfil(...LEITURA_ALUNOS), v({ params: paramsId }), P.obterAluno);
  r.patch('/alunos/:id', auth, perfil(...SEC), v({ params: paramsId, body: E.actualizarAluno }), P.actualizarAluno);
  r.put('/alunos/:id/encarregados', auth, perfil(...SEC), v({ params: paramsId, body: E.encarregadosAluno }), P.definirEncarregados);
  r.get('/encarregados', auth, perfil(...SEC), v({ query: E.filtroPesquisa }), P.listarEncarregados);
  r.get('/encarregados/por-telefone', auth, perfil(...SEC), v({ query: E.filtroTelefone }), C.acessosCtrl(config).porTelefone);
  r.post('/encarregados', auth, perfil(...SEC), v({ body: E.encarregado }), P.criarEncarregado);
  r.get('/professores/eu', auth, perfil('professor'), C.turmasCtrl.areaDoProfessor);
  r.get('/professores', auth, perfil(...GESTAO, SP, SA, 'coordenador'), P.listarProfessores);
  r.post('/professores', auth, perfil(...GESTAO, SA), v({ body: E.professor }), P.criarProfessor);
  r.patch('/professores/:id', auth, perfil(...GESTAO, SA), v({ params: paramsId, body: E.actualizarProfessor }), P.actualizarProfessor);

  // ---------------------------------------------------------- Turmas e matrículas
  const T = C.turmasCtrl;
  r.get('/turmas', ...escola, v({ query: E.filtroTurmas }), T.listar);
  r.post('/turmas', auth, perfil(...GESTAO, SP, SA), v({ body: E.turma }), T.criar);
  r.get('/turmas/:id', ...escola, v({ params: paramsId }), T.obter);
  r.patch('/turmas/:id', auth, perfil(...GESTAO, SP, SA), v({ params: paramsId, body: E.actualizarTurma }), T.actualizar);
  r.delete('/turmas/:id', auth, perfil(...GESTAO, SP, SA), v({ params: paramsId }), C.apagarCtrl.turma);
  r.get('/turmas/:id/atribuicoes', ...escola, v({ params: paramsId }), T.listarAtribuicoes);
  r.get('/turmas/:id/ranking', ...escola, v({ params: paramsId, query: E.queryTrimestreOpcional }), T.ranking);
  // Quadro de honra (médias de 15 ou mais) nos inícios da escola e do professor
  r.get('/quadro-honra', ...escola, v({ query: E.queryQuadroHonra }), T.quadroHonra);
  // Quadro de honra especial: o director, o subdirector pedagógico e a secretaria preparam e publicam no portal
  const QHE = ['director', SP, 'secretaria'];
  r.get('/quadro-honra/especial', auth, perfil(...QHE), T.quadroEspecial);
  r.put('/quadro-honra/especial', auth, perfil(...QHE), v({ body: E.quadroHonraEspecial }), T.guardarQuadroEspecial);
  r.post('/quadro-honra/especial/publicar', auth, perfil(...QHE), T.publicarQuadroEspecial);
  r.post('/quadro-honra/especial/retirar', auth, perfil(...QHE), T.retirarQuadroEspecial);
  r.get('/quadro-honra/especial/fotografias/:id', auth, perfil(...QHE), v({ params: paramsId }), T.fotografiaQuadro);
  r.put('/quadro-honra/especial/fotografias/:id', auth, perfil(...QHE), v({ params: paramsId, body: E.fotografiaQuadro }), T.guardarFotografiaQuadro);
  r.delete('/quadro-honra/especial/fotografias/:id', auth, perfil(...QHE), v({ params: paramsId }), T.apagarFotografiaQuadro);
  r.get('/distribuicao', auth, perfil(...EST), v({ query: E.filtroDistribuicao }), T.distribuicao);
  r.put('/turmas/:id/atribuicoes', auth, perfil(...EST), v({ params: paramsId, body: E.atribuicoes }), T.definirAtribuicoes);
  // Painel do director de turma (o serviço verifica que o professor dirige a turma)
  r.get('/turmas/:id/direccao', auth, perfil(...PED, 'professor'), v({ params: paramsId, query: E.queryTrimestreOpcional }), T.direccao);
  const CONTACTOS = ['director', SP, SA, 'secretaria', 'professor'];
  r.get('/turmas/:id/encarregados', auth, perfil(...CONTACTOS), v({ params: paramsId }), T.encarregados);
  r.get('/turmas/:id/encarregados/pdf', auth, perfil(...CONTACTOS), v({ params: paramsId }), caro, T.listaReuniao);

  const M = new MatriculasController();
  // As rotas fixas vêm antes das que têm parâmetros
  r.post('/matriculas/confirmacoes', auth, perfil(...SEC), v({ body: E.confirmacao }), M.confirmar);
  r.post('/matriculas/novas', auth, perfil(...SEC), v({ body: E.novaMatricula }), M.matricularNovo);
  r.post('/matriculas/importacao', auth, perfil(...SEC), v({ body: E.importacao }), caro, M.importar);
  r.get('/matriculas', auth, perfil('director', SP, SA, 'secretaria', 'professor'), v({ query: E.filtroMatriculas }), M.listar);
  r.post('/matriculas', auth, perfil(...SEC), v({ body: E.matricula }), M.matricular);
  r.post('/matriculas/:id/mudar-turma', auth, perfil(...SEC), v({ params: paramsId, body: E.mudarTurma }), M.mudarTurma);
  r.post('/matriculas/:id/anular', auth, perfil(...SEC), v({ params: paramsId, body: E.motivo }), M.anular);
  r.post('/matriculas/:id/desistencia', auth, perfil(...SEC), v({ params: paramsId, body: E.motivo }), M.desistir);

  // ---------------------------------------------------------- Avaliação
  const N = new NotasController();
  const td = E.paramsTurmaDisciplina;
  r.get('/turmas/:id/disciplinas/:disciplinaId/notas', ...escola, v({ params: td, query: E.queryTrimestre }), N.obter);
  // Datas das provas do trimestre (o professor da disciplina marca; o portal mostra as próximas)
  r.get('/turmas/:id/disciplinas/:disciplinaId/provas', ...escola, v({ params: td, query: E.queryTrimestre }), C.provasCtrl.obter);
  r.put('/turmas/:id/disciplinas/:disciplinaId/provas', auth, perfil('professor'),
    v({ params: td, query: E.queryTrimestre, body: E.datasProvas }), C.provasCtrl.definir);
  // O director lança e altera tudo (acesso mestre); com o trimestre fechado ou publicado, indica a justificação
  r.put('/turmas/:id/disciplinas/:disciplinaId/notas', auth, perfil('professor', 'director'),
    v({ params: td, query: E.queryLancamento, body: E.notasLote }), N.lancar);
  r.put('/turmas/:id/disciplinas/:disciplinaId/exame', auth, perfil('professor', 'secretaria', 'director'),
    v({ params: td, query: E.queryJustificacao, body: E.examesLote }), N.exames);
  r.put('/turmas/:id/avaliacoes-descritivas', auth, perfil('professor', 'director'),
    v({ params: paramsId, query: E.queryLancamento, body: E.descritivasLote }), N.descritivas);
  r.post('/turmas/:id/trimestres/:n/publicar', auth, perfil(...PED, 'professor'), v({ params: E.paramsTurmaTrimestre }), N.publicar);
  // Publicar o trimestre de várias turmas de uma vez (direcção pedagógica): as mesmas regras, turma a turma
  r.post('/trimestres/:n/publicar', auth, perfil(...PED), v({ params: E.paramsTrimestre, body: E.publicarVariasTurmas }), N.publicarVarias);
  r.post('/notas/:id/correccoes', auth, perfil(...PED), v({ params: paramsId, body: E.correccao }), N.corrigir);
  r.get('/turmas/:id/pautas/trimestres/:n', ...escola, v({ params: E.paramsTurmaTrimestre, query: E.formatoPautaTrimestral }), caroSeFicheiro, N.pautaTrimestral);
  r.get('/turmas/:id/pautas/final', ...escola, v({ params: paramsId, query: E.formatoPauta }), caroSeFicheiro, N.pautaFinal);

  // ---------------------------------------------------------- Conselho de notas (fim do ano)
  // Vê: quem vê a turma. Gere (abrir, votar, fechar): director de turma ou direcção pedagógica, verificado no serviço.
  const CN = C.conselhoCtrl;
  const GERE_CN = [auth, perfil(...PED, 'professor')];
  r.get('/turmas/:id/conselho', ...escola, v({ params: paramsId }), CN.obter);
  r.post('/turmas/:id/conselho', ...GERE_CN, v({ params: paramsId, body: E.abrirConselho }), CN.abrir);
  r.patch('/turmas/:id/conselho', ...GERE_CN, v({ params: paramsId, body: E.actualizarConselho }), CN.actualizar);
  r.put('/turmas/:id/conselho/votos', ...GERE_CN, v({ params: paramsId, body: E.votosConselho }), CN.votar);
  r.post('/turmas/:id/conselho/fechar', ...GERE_CN, v({ params: paramsId }), CN.fechar);
  r.post('/turmas/:id/conselho/reabrir', auth, perfil(...PED), v({ params: paramsId, body: E.motivo }), CN.reabrir);
  r.get('/turmas/:id/conselho/relatorio', ...escola, v({ params: paramsId, query: E.formatoRelatorio }), caroSeFicheiro, CN.relatorio);
  r.get('/turmas/:id/disciplinas/:disciplinaId/resultados', ...escola, v({ params: td }), CN.miniPautaAnual);
  // Mapa geral, visão única: todas as disciplinas (do professor) com as MT dos 3 trimestres e a nota final
  r.get('/turmas/:id/visao-unica', ...escola, v({ params: paramsId }), CN.visaoUnica);
  r.get('/turmas/:id/visao-unica/pdf', ...escola, v({ params: paramsId }), caro, CN.visaoUnicaPdf);

  // ---------------------------------------------------------- Assiduidade
  const F = C.faltasCtrl;
  r.put('/turmas/:id/disciplinas/:disciplinaId/faltas', auth, perfil('professor'),
    v({ params: td, query: E.queryData, body: E.faltasLote }), F.marcar);
  r.get('/turmas/:id/faltas/resumo', auth, perfil(...PED, 'professor'), v({ params: paramsId, query: E.queryTrimestre }), F.resumo);
  r.get('/turmas/:id/faltas', auth, perfil(...PED, 'professor'), v({ params: paramsId, query: E.filtroFaltas }), F.listar);
  r.post('/faltas/:id/justificar', auth, perfil('professor'), v({ params: paramsId, body: E.motivo }), F.justificar);
  r.post('/turmas/:id/disciplinas/:disciplinaId/faltas-disciplinares', auth, perfil('professor'),
    v({ params: td, body: E.faltaDisciplinar }), F.disciplinar);
  r.post('/faltas/:id/anular', auth, perfil(...PED), v({ params: paramsId, body: E.motivo }), F.anularDisciplinar);

  // ---------------------------------------------------------- Estágio e TFC (13.ª classe) e painel
  const G = C.estagiosCtrl;
  const ESTAGIO = ['director', SP, SA, 'secretaria', 'coordenador'];
  r.get('/estagios', auth, perfil(...ESTAGIO), v({ query: E.filtroAno }), G.listar);
  r.post('/estagios', auth, perfil(...ESTAGIO), v({ body: E.estagio }), G.criar);
  r.patch('/estagios/:id', auth, perfil(...ESTAGIO), v({ params: paramsId, body: E.actualizarEstagio }), G.actualizar);
  r.patch('/estagios/:id/tfc', auth, perfil(...PED, 'coordenador'), v({ params: paramsId, body: E.tfc }), G.tfc);
  r.get('/painel', auth, perfil(...PED), v({ query: E.filtroAno }), C.painelCtrl.obter);
  r.get('/acompanhamento', auth, perfil(...PED), v({ query: E.queryTrimestreOpcional }), C.acompanhamentoCtrl.obter);
  r.post('/acompanhamento/lembretes', auth, perfil(...PED), v({ body: E.lembrarProfessores }), C.acompanhamentoCtrl.lembrar);
  // Avisos da direcção para a equipa (lembrete de notas em falta), vistos no Início de cada um
  r.get('/avisos-equipa', auth, perfil(...LEITURA_ALUNOS), C.avisosEquipaCtrl.listar);
  r.post('/avisos-equipa/lidos', auth, perfil(...LEITURA_ALUNOS), v({ body: E.lerAvisos }), C.avisosEquipaCtrl.lerAvisos);
  r.get('/acompanhamento/aproveitamento/pdf', auth, perfil(...PED), v({ query: E.queryTrimestreOpcional }), caro, C.acompanhamentoCtrl.aproveitamentoPdf);
  r.get('/inicio/escola', auth, perfil('director', SP, SA, 'secretaria', 'coordenador'), C.inicioCtrl.daEscola);

  // ---------------------------------------------------------- Documentos em PDF e dados da escola
  const D = C.documentosCtrl;
  const SECRETARIA_DIRECCAO = ['director', SA, 'secretaria'];
  r.get('/escola', ...escola, D.escola);
  r.patch('/escola', auth, perfil(...ADM), v({ body: E.dadosEscola }), D.actualizarEscola);
  // Logótipo: vêem-no a equipa e o portal (encarregados e alunos); muda-o a direcção administrativa
  r.get('/escola/logotipo', auth, perfil(...PERFIS_ESCOLA, 'encarregado', 'aluno'), D.logotipo);
  r.put('/escola/logotipo', auth, perfil(...ADM), v({ body: E.logotipo }), D.guardarLogotipo);
  r.delete('/escola/logotipo', auth, perfil(...ADM), D.apagarLogotipo);
  r.put('/escola/autorizacao-turmas', auth, perfil(...DIR), v({ body: E.autorizarTurmas }), D.autorizarTurmas);
  r.get('/turmas/:id/disciplinas/:disciplinaId/mini-pauta', ...escola, v({ params: td, query: E.queryTrimestre }), caro, D.miniPauta);
  r.get('/turmas/:id/disciplinas/:disciplinaId/mini-pauta-final', ...escola, v({ params: td }), caro, D.miniPautaFinal);
  r.get('/alunos/:id/termo', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, query: E.queryAnoLectivo }), caro, D.termo);
  r.get('/alunos/:id/certificados/previa', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, query: E.queryCiclo }), D.previa);
  r.post('/alunos/:id/certificados', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, body: E.certificado }), caro, D.emitir);
  r.post('/alunos/:id/declaracoes', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, body: E.declaracao }), caro, D.declaracao);
  r.get('/alunos/:id/documentos', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId }), D.listar);
  r.get('/alunos/:id/historico', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId }), C.historicoCtrl.listar);
  r.put('/alunos/:id/historico/:classe', auth, perfil(...SECRETARIA_DIRECCAO),
    v({ params: E.paramsHistorico, body: E.historicoClasse }), C.historicoCtrl.definir);
  // Pagamentos e propinas
  const P2 = C.financasCtrl;
  const FC = new FinancasController();
  const FIN = ['director', SA, 'secretaria'];
  r.get('/financas/rubricas', auth, perfil(...FIN), v({ query: E.filtroAno }), P2.rubricas);
  r.post('/financas/rubricas', auth, perfil(...ADM), v({ body: E.rubrica }), P2.criarRubrica);
  r.patch('/financas/rubricas/:id', auth, perfil(...ADM), v({ params: paramsId, body: E.actualizarRubrica }), P2.actualizarRubrica);
  r.delete('/financas/rubricas/:id', auth, perfil(...ADM), v({ params: paramsId }), C.apagarCtrl.rubrica);
  r.post('/financas/rubricas/:id/gerar', auth, perfil(...ADM), v({ params: paramsId }), FC.gerar);
  r.get('/financas/dividas', auth, perfil(...FIN), v({ query: E.filtroDividas }), P2.dividas);
  r.get('/financas/dividas/pdf', auth, perfil(...FIN), v({ query: E.filtroDividas }), caro, P2.dividasPdf);
  r.get('/financas/resumo', auth, perfil(...FIN), v({ query: E.queryMes }), P2.resumo);
  r.get('/financas/relatorio', auth, perfil(...FIN), v({ query: E.queryMes }), P2.relatorio);
  r.get('/financas/relatorio/pdf', auth, perfil(...FIN), v({ query: E.queryMes }), caro, P2.relatorioPdf);

  // Pedidos de documentos à secretaria
  const PD = C.pedidosDocumentosCtrl;
  r.get('/pedidos-documentos', auth, perfil(...SECRETARIA_DIRECCAO), v({ query: E.filtroPedidosDocumentos }), PD.listar);
  r.post('/pedidos-documentos', auth, perfil(...SECRETARIA_DIRECCAO), v({ body: E.pedidoDocumento }), PD.criar);
  r.patch('/pedidos-documentos/:id', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, body: E.estadoPedidoDocumento }), PD.mudarEstado);
  r.get('/alunos/:id/financas', auth, perfil(...FIN), v({ params: paramsId }), FC.ficha);
  r.post('/alunos/:id/cobrancas', auth, perfil(...FIN), v({ params: paramsId, body: E.cobranca }), FC.cobrar);
  r.post('/alunos/:id/pagamentos', auth, perfil(...FIN), v({ params: paramsId, body: E.pagamento }), FC.pagar);
  r.get('/pagamentos/:id/recibo', auth, perfil(...FIN), v({ params: paramsId }), caro, P2.recibo);
  r.post('/pagamentos/:id/anular', auth, perfil(...ADM), v({ params: paramsId, body: E.motivo }), FC.anularPagamento);
  r.post('/cobrancas/:id/anular', auth, perfil(...ADM), v({ params: paramsId, body: E.motivo }), FC.anularCobranca);

  // Portal do encarregado e do aluno
  const PORTAL = ['encarregado', 'aluno'];
  r.post('/alunos/:id/acesso-portal', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, body: E.acessoPortal }), C.portalCtrl.acessoAluno);
  r.post('/encarregados/:id/acesso-portal', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, body: E.acessoPortal }), C.portalCtrl.acessoEncarregado);
  r.post('/encarregados/:id/codigo-acesso', auth, perfil(...SECRETARIA_DIRECCAO, 'professor'), v({ params: paramsId }), AC.codigoEncarregado);
  r.post('/encarregados/:id/utilizador-portal', auth, perfil(...SECRETARIA_DIRECCAO, 'professor'), v({ params: paramsId, body: E.utilizadorEncarregado }), AC.utilizadorEncarregado);
  r.post('/alunos/:id/codigo-acesso', auth, perfil(...SECRETARIA_DIRECCAO, 'professor'), v({ params: paramsId }), AC.codigoAluno);
  r.post('/turmas/:id/acessos-alunos', auth, perfil(...SECRETARIA_DIRECCAO, 'professor'), v({ params: paramsId }), AC.codigosAlunosTurma);
  r.get('/turmas/:id/acessos-encarregados', auth, perfil(...SECRETARIA_DIRECCAO, 'professor'), v({ params: paramsId }), AC.estadoTurma);
  r.post('/turmas/:id/acessos-encarregados', auth, perfil(...SECRETARIA_DIRECCAO, 'professor'), v({ params: paramsId }), AC.codigosTurma);
  r.get('/pedidos-acesso', auth, perfil(...SECRETARIA_DIRECCAO), AC.pedidos);
  r.post('/pedidos-acesso/:id', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId, body: E.resolverPedido }), AC.resolverPedido);
  r.get('/portal/educandos', auth, perfil(...PORTAL), C.portalCtrl.educandos);
  r.get('/portal/alunos/:id', auth, perfil(...PORTAL), v({ params: paramsId }), C.portalCtrl.resumo);
  r.get('/portal/alunos/:id/quadro-honra', auth, perfil(...PORTAL), v({ params: paramsId, query: E.queryQuadroHonraPortal }), C.portalCtrl.quadroHonra);
  r.get('/portal/alunos/:id/quadro-honra-especial', auth, perfil(...PORTAL), v({ params: paramsId }), C.portalCtrl.quadroEspecial);
  r.get('/portal/alunos/:id/quadro-honra-especial/fotografias/:aluno', auth, perfil(...PORTAL), v({ params: E.paramsAlunoFotografia }), C.portalCtrl.fotografiaQuadro);
  r.get('/portal/avisos', auth, perfil(...PORTAL), C.portalCtrl.avisos);
  r.post('/portal/avisos/lidos', auth, perfil(...PORTAL), v({ body: E.lerAvisos }), C.portalCtrl.lerAvisos);
  r.get('/portal/alunos/:id/boletim', auth, perfil(...PORTAL), v({ params: paramsId, query: E.queryBoletim }), caro, C.portalCtrl.boletim);
  r.get('/portal/pagamentos/:id/recibo', auth, perfil(...PORTAL), v({ params: paramsId }), caro, C.financasCtrl.reciboPortal);
  r.get('/documentos/:id/pdf', auth, perfil(...SECRETARIA_DIRECCAO), v({ params: paramsId }), caro, D.pdf);

  // ---------------------------------------------------------- Auditoria
  r.get('/auditoria', auth, perfil(...DIR), v({ query: E.filtroAuditoria }), C.auditoriaCtrl.listar);

  return r;
}
