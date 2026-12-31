import { Router } from 'express';
import { validar } from '../middleware/validar.js';
import { exigirAutenticacao } from '../middleware/autenticacao.js';
import { exigirPermissao } from '../middleware/autorizacao.js';
import { limitarLogin, limitarGeral, limitarCaros } from '../middleware/limites.js';
import { paginacao, paramsId } from '../validacao/comum.js';
import * as E from '../validacao/esquemas.js';
import { exigirAcessoRestrito } from '../middleware/acessoRestrito.js';
import * as C from '../controllers/index.js';
import { NotasController } from '../controladores/NotasController.js';
import { DireccaoTurmaController } from '../controladores/DireccaoTurmaController.js';
import { QuadroHonraController } from '../controladores/QuadroHonraController.js';
import { PainelController } from '../controladores/PainelController.js';
import { InicioController } from '../controladores/InicioController.js';
import { AuditoriaController } from '../controladores/AuditoriaController.js';
import { AcompanhamentoController } from '../controladores/AcompanhamentoController.js';
import { AcessoRestritoController } from '../controladores/AcessoRestritoController.js';
import { HistoricoController } from '../controladores/HistoricoController.js';
import { PedidosDocumentosController } from '../controladores/PedidosDocumentosController.js';
import { ProvasController } from '../controladores/ProvasController.js';
import { AvisosController } from '../controladores/AvisosController.js';
import { ComunicadosController } from '../controladores/ComunicadosController.js';
import { EstagiosController } from '../controladores/EstagiosController.js';
import { rotasAcessos } from './acessos.js';
import { rotasAutenticacao } from './autenticacao.js';
import { ApagarController } from '../controladores/ApagarController.js';
import { rotasConselho } from './conselho.js';
import { rotasEscola } from './escola.js';
import { rotasUtilizadores } from './utilizadores.js';
import { rotasCobranca } from './cobranca.js';
import { rotasPlataforma } from './plataforma.js';
import { rotasEstatistica } from './estatistica.js';
import { rotasPortal } from './portal.js';
import { rotasPessoas } from './pessoas.js';
import { rotasFaltas } from './faltas.js';
import { rotasEstrutura } from './estrutura.js';
import { EstruturaController } from '../controladores/EstruturaController.js';
import { rotasTurmas } from './turmas.js';
import { rotasHorario } from './horario.js';
import { TurmasController } from '../controladores/TurmasController.js';
import { rotasDocumentos, rotaReimpressao } from './documentos.js';
import { DocumentosController } from '../controladores/DocumentosController.js';
import { EscolaController } from '../controladores/EscolaController.js';
import { MatriculasController } from '../controladores/MatriculasController.js';
import { FinancasController } from '../controladores/FinancasController.js';

/**
 * Todas as rotas da API (montadas em /api/v1). A ordem dos middlewares (cadeia de responsabilidade, F5.2) está em
 * middleware/cadeia.js e o teste tests/unit/cadeia-middlewares.test.js confirma-a em todas as rotas: limite geral →
 * entrada pública ou autenticação (com a idempotência no fim) → permissão → validação → controlador.
 * Cada rota pede uma acção (`pode('notas.lancar')`) e o perfil do utilizador diz se a tem
 * (dominio/utilizadores/perfis.js); o teste tests/unit/perfis-rotas.test.js confirma que cada rota aceita os mesmos perfis que antes da Fase 2. As verificações por recurso
 * (professor da turma, director de turma, mesma escola) estão nos serviços e no domínio.
 */
export function criarRotas(config) {
  const r = Router();
  const auth = exigirAutenticacao(config);
  const pode = exigirPermissao;
  const v = validar;
  // Apagar o que se criou nos painéis da direcção: um handler por tipo, usado nas rotas de cada módulo
  const AC = new ApagarController();
  // Avisos do portal, da direcção à equipa e o lembrete aos professores
  const AV = new AvisosController();
  // Comunicados livres da direcção (gestão e feed do portal)
  const CM = new ComunicadosController();

  // Limites (revisão de segurança, etapa 12): geral por sessão ou IP; PDFs e importações por utilizador
  r.use(limitarGeral(config.limiteGeral ?? { limite: 600, janelaMs: 5 * 60 * 1000 }));
  const { caro, caroSeFicheiro } = limitarCaros(config.limiteCaros ?? { limite: 60, janelaMs: 10 * 60 * 1000 });

  // ---------------------------------------------------------- Sistema e autenticação
  r.get('/saude', C.sistema.saude);
  // Um só contador por IP para todas as entradas públicas (login, activar e recuperar): quem falha
  // no login não ganha mais tentativas por mudar de ecrã. Por identificador, ver aplicacao/tentativas.
  const limiteEntrada = limitarLogin(config.limiteLogin);
  // Entrar, sessão, sair e trocar a palavra-passe: routes/autenticacao.js
  rotasAutenticacao(r, { config, auth, limiteEntrada });
  // Acessos ao portal (activar, recuperar e pedir o acesso; credenciais; pedidos): routes/acessos.js
  rotasAcessos(r, { config, auth, limiteEntrada });

  // ---------------------------------------------------------- Plataforma (só o administrador)
  const AP = [auth, pode('plataforma.gerir')];
  const EC = new EscolaController();
  // Acesso restrito: a palavra-passe dos directores só depois de o administrador confirmar a sua (aberto nesta sessão)
  const acessoRestrito = exigirAcessoRestrito;
  const AR = new AcessoRestritoController();
  r.get('/plataforma/acesso-restrito', ...AP, AR.estado);
  r.post('/plataforma/acesso-restrito/entrar', ...AP, v({ body: E.entrarAcessoRestrito }), AR.entrar);
  r.post('/plataforma/acesso-restrito/sair', ...AP, AR.sair);
  r.patch('/plataforma/acesso-restrito/pedido-obrigatorio', ...AP, exigirAcessoRestrito, v({ body: E.pedidoObrigatorio }), AR.pedidoObrigatorio);
  rotasPlataforma(r, { AP, acessoRestrito, caro, logotipo: EC });
  // Estatística anónima dos aparelhos (entrada pública e resumo para a plataforma): routes/estatistica.js
  rotasEstatistica(r, { config, AP });
  // Cobrança: definições, preço por aluno, notas de cobrança e o registo de pago ou não pago
  rotasCobranca(r, { AP, caro });

  // ---------------------------------------------------------- Utilizadores da escola
  rotasUtilizadores(r, { auth, caro, apagar: AC.utilizador });

  // ---------------------------------------------------------- Estrutura de ensino
  const escola = [auth, pode('escola.consultar')];
  rotasEstrutura(r, { auth, escola, controller: new EstruturaController(), apagar: AC });

  // ---------------------------------------------------------- Pessoas
  rotasPessoas(r, { auth });
  const TC = new TurmasController();
  r.get('/professores/eu', auth, pode('areaProfessor.ver'), TC.areaDoProfessor);

  // ---------------------------------------------------------- Turmas e matrículas
  const QH = new QuadroHonraController();
  rotasTurmas(r, { auth, escola, controller: TC });
  rotasHorario(r, { auth, caro });
  r.delete('/turmas/:id', auth, pode('turmas.gerir'), v({ params: paramsId }), AC.turma);
  // Quadro de honra (médias de 15 ou mais) nos inícios da escola e do professor
  r.get('/quadro-honra', ...escola, v({ query: E.queryQuadroHonra }), QH.daEscola);
  // Quadro de honra especial: o director, o subdirector pedagógico e a secretaria preparam e publicam no portal
  r.get('/quadro-honra/especial', auth, pode('quadroHonraEspecial.gerir'), QH.especial);
  r.put('/quadro-honra/especial', auth, pode('quadroHonraEspecial.gerir'), v({ body: E.quadroHonraEspecial }), QH.guardarEspecial);
  r.post('/quadro-honra/especial/publicar', auth, pode('quadroHonraEspecial.gerir'), QH.publicar);
  r.post('/quadro-honra/especial/retirar', auth, pode('quadroHonraEspecial.gerir'), QH.retirar);
  r.get('/quadro-honra/especial/fotografias/:id', auth, pode('quadroHonraEspecial.gerir'), v({ params: paramsId }), QH.fotografia);
  r.put('/quadro-honra/especial/fotografias/:id', auth, pode('quadroHonraEspecial.gerir'), v({ params: paramsId, body: E.fotografiaQuadro }), QH.guardarFotografia);
  r.delete('/quadro-honra/especial/fotografias/:id', auth, pode('quadroHonraEspecial.gerir'), v({ params: paramsId }), QH.apagarFotografia);
  // Painel do director de turma (o serviço verifica que o professor dirige a turma)
  const DTC = new DireccaoTurmaController();
  r.get('/turmas/:id/direccao', auth, pode('direccaoTurma.ver'), v({ params: paramsId, query: E.queryTrimestreOpcional }), DTC.painel);
  r.get('/turmas/:id/encarregados', auth, pode('encarregadosTurma.ver'), v({ params: paramsId }), DTC.contactos);
  r.get('/turmas/:id/encarregados/pdf', auth, pode('encarregadosTurma.ver'), v({ params: paramsId }), caro, DTC.listaReuniao);

  const M = new MatriculasController();
  // As rotas fixas vêm antes das que têm parâmetros
  r.post('/matriculas/confirmacoes', auth, pode('matriculas.gerir'), v({ body: E.confirmacao }), M.confirmar);
  r.post('/matriculas/novas', auth, pode('matriculas.gerir'), v({ body: E.novaMatricula }), M.matricularNovo);
  r.post('/matriculas/importacao', auth, pode('matriculas.gerir'), v({ body: E.importacao }), caro, M.importar);
  r.get('/matriculas', auth, pode('matriculas.ver'), v({ query: E.filtroMatriculas }), M.listar);
  r.post('/matriculas', auth, pode('matriculas.gerir'), v({ body: E.matricula }), M.matricular);
  r.post('/matriculas/:id/mudar-turma', auth, pode('matriculas.gerir'), v({ params: paramsId, body: E.mudarTurma }), M.mudarTurma);
  r.post('/matriculas/:id/anular', auth, pode('matriculas.gerir'), v({ params: paramsId, body: E.motivo }), M.anular);
  r.post('/matriculas/:id/desistencia', auth, pode('matriculas.gerir'), v({ params: paramsId, body: E.motivo }), M.desistir);

  // ---------------------------------------------------------- Avaliação
  const N = new NotasController();
  const td = E.paramsTurmaDisciplina;
  const PV = new ProvasController();
  r.get('/turmas/:id/disciplinas/:disciplinaId/notas', ...escola, v({ params: td, query: E.queryTrimestre }), N.obter);
  // Datas das provas do trimestre (o professor da disciplina marca; o portal mostra as próximas)
  r.get('/turmas/:id/disciplinas/:disciplinaId/provas', ...escola, v({ params: td, query: E.queryTrimestre }), PV.obter);
  r.put('/turmas/:id/disciplinas/:disciplinaId/provas', auth, pode('provas.marcar'),
    v({ params: td, query: E.queryTrimestre, body: E.datasProvas }), PV.definir);
  // O director lança e altera tudo (acesso mestre); com o trimestre fechado ou publicado, indica a justificação
  r.put('/turmas/:id/disciplinas/:disciplinaId/notas', auth, pode('notas.lancar'),
    v({ params: td, query: E.queryLancamento, body: E.notasLote }), N.lancar);
  r.put('/turmas/:id/disciplinas/:disciplinaId/exame', auth, pode('exames.lancar'),
    v({ params: td, query: E.queryJustificacao, body: E.examesLote }), N.exames);
  r.put('/turmas/:id/avaliacoes-descritivas', auth, pode('notas.lancar'),
    v({ params: paramsId, query: E.queryLancamento, body: E.descritivasLote }), N.descritivas);
  r.post('/turmas/:id/trimestres/:n/publicar', auth, pode('notas.publicarTrimestre'), v({ params: E.paramsTurmaTrimestre }), N.publicar);
  // Publicar o trimestre de várias turmas de uma vez (direcção pedagógica): as mesmas regras, turma a turma
  r.post('/trimestres/:n/publicar', auth, pode('notas.publicarVarias'), v({ params: E.paramsTrimestre, body: E.publicarVariasTurmas }), N.publicarVarias);
  r.post('/notas/:id/correccoes', auth, pode('notas.corrigir'), v({ params: paramsId, body: E.correccao }), N.corrigir);
  r.get('/turmas/:id/pautas/trimestres/:n', ...escola, v({ params: E.paramsTurmaTrimestre, query: E.formatoPautaTrimestral }), caroSeFicheiro, N.pautaTrimestral);
  r.get('/turmas/:id/pautas/final', ...escola, v({ params: paramsId, query: E.formatoPauta }), caroSeFicheiro, N.pautaFinal);

  // ---------------------------------------------------------- Conselho de notas (fim do ano): routes/conselho.js
  rotasConselho(r, { auth, escola, caro, caroSeFicheiro });

  // ---------------------------------------------------------- Assiduidade
  rotasFaltas(r, { auth });

  // ---------------------------------------------------------- Estágio e TFC (13.ª classe) e painel
  const G = new EstagiosController();
  r.get('/estagios', auth, pode('estagios.gerir'), v({ query: E.filtroAno }), G.listar);
  r.post('/estagios', auth, pode('estagios.gerir'), v({ body: E.estagio }), G.criar);
  r.patch('/estagios/:id', auth, pode('estagios.gerir'), v({ params: paramsId, body: E.actualizarEstagio }), G.actualizar);
  r.patch('/estagios/:id/tfc', auth, pode('estagios.tfc'), v({ params: paramsId, body: E.tfc }), G.tfc);
  const PNL = new PainelController();
  r.get('/painel', auth, pode('painel.ver'), v({ query: E.filtroAno }), PNL.obter);
  const AQ = new AcompanhamentoController();
  r.get('/acompanhamento', auth, pode('acompanhamento.ver'), v({ query: E.queryTrimestreOpcional }), AQ.obter);
  r.post('/acompanhamento/lembretes', auth, pode('acompanhamento.ver'), v({ body: E.lembrarProfessores }), AV.lembrarProfessores);
  // Avisos da direcção para a equipa (lembrete de notas em falta), vistos no Início de cada um
  r.get('/avisos-equipa', auth, pode('avisosEquipa.ver'), AV.equipa);
  r.post('/avisos-equipa/lidos', auth, pode('avisosEquipa.ver'), v({ body: E.lerAvisos }), AV.lerEquipa);
  // Comunicados livres: a direcção escreve, publica e arquiva, e vê os recibos de leitura (comunicados.gerir)
  r.get('/comunicados', auth, pode('comunicados.gerir'), CM.listar);
  r.post('/comunicados', auth, pode('comunicados.gerir'), v({ body: E.comunicado }), CM.criar);
  r.get('/comunicados/:id', auth, pode('comunicados.gerir'), v({ params: paramsId }), CM.obter);
  r.patch('/comunicados/:id', auth, pode('comunicados.gerir'), v({ params: paramsId, body: E.comunicadoEdicao }), CM.editar);
  r.post('/comunicados/:id/publicar', auth, pode('comunicados.gerir'), v({ params: paramsId }), CM.publicar);
  r.post('/comunicados/:id/arquivar', auth, pode('comunicados.gerir'), v({ params: paramsId }), CM.arquivar);
  r.get('/comunicados/:id/leituras', auth, pode('comunicados.gerir'), v({ params: paramsId }), CM.leituras);
  r.get('/acompanhamento/aproveitamento/pdf', auth, pode('acompanhamento.ver'), v({ query: E.queryTrimestreOpcional }), caro, AQ.aproveitamentoPdf);
  const INI = new InicioController();
  r.get('/inicio/escola', auth, pode('inicioEscola.ver'), INI.daEscola);

  // ---------------------------------------------------------- Documentos em PDF e dados da escola
  const D = new DocumentosController();
  rotasEscola(r, { auth, escola, controller: EC });
  rotasDocumentos(r, { auth, escola, caro, controller: D });
  const HC = new HistoricoController();
  r.get('/alunos/:id/historico', auth, pode('historico.gerir'), v({ params: paramsId }), HC.listar);
  r.put('/alunos/:id/historico/:classe', auth, pode('historico.gerir'),
    v({ params: E.paramsHistorico, body: E.historicoClasse }), HC.definir);
  // Pagamentos e propinas
  const FC = new FinancasController();
  r.get('/financas/rubricas', auth, pode('financas.ver'), v({ query: E.filtroAno }), FC.rubricas);
  r.post('/financas/rubricas', auth, pode('rubricas.gerir'), v({ body: E.rubrica }), FC.criarRubrica);
  r.patch('/financas/rubricas/:id', auth, pode('rubricas.gerir'), v({ params: paramsId, body: E.actualizarRubrica }), FC.actualizarRubrica);
  r.delete('/financas/rubricas/:id', auth, pode('rubricas.gerir'), v({ params: paramsId }), AC.rubrica);
  r.post('/financas/rubricas/:id/gerar', auth, pode('rubricas.gerir'), v({ params: paramsId }), FC.gerar);
  r.get('/financas/dividas', auth, pode('financas.ver'), v({ query: E.filtroDividas }), FC.dividas);
  r.get('/financas/dividas/pdf', auth, pode('financas.ver'), v({ query: E.filtroDividas }), caro, FC.dividasPdf);
  r.get('/financas/resumo', auth, pode('financas.ver'), v({ query: E.queryMes }), FC.resumo);
  r.get('/financas/relatorio', auth, pode('financas.ver'), v({ query: E.queryMes }), FC.relatorio);
  r.get('/financas/relatorio/pdf', auth, pode('financas.ver'), v({ query: E.queryMes }), caro, FC.relatorioPdf);

  // Pedidos de documentos à secretaria
  const PD = new PedidosDocumentosController();
  r.get('/pedidos-documentos', auth, pode('pedidosDocumentos.gerir'), v({ query: E.filtroPedidosDocumentos }), PD.listar);
  r.post('/pedidos-documentos', auth, pode('pedidosDocumentos.gerir'), v({ body: E.pedidoDocumento }), PD.criar);
  r.patch('/pedidos-documentos/:id', auth, pode('pedidosDocumentos.gerir'), v({ params: paramsId, body: E.estadoPedidoDocumento }), PD.mudarEstado);
  r.get('/alunos/:id/financas', auth, pode('financas.registar'), v({ params: paramsId }), FC.ficha);
  r.post('/alunos/:id/cobrancas', auth, pode('financas.registar'), v({ params: paramsId, body: E.cobranca }), FC.cobrar);
  r.post('/alunos/:id/pagamentos', auth, pode('financas.registar'), v({ params: paramsId, body: E.pagamento }), FC.pagar);
  r.get('/pagamentos/:id/recibo', auth, pode('financas.registar'), v({ params: paramsId }), caro, FC.recibo);
  r.post('/pagamentos/:id/anular', auth, pode('financas.anular'), v({ params: paramsId, body: E.motivo }), FC.anularPagamento);
  r.post('/cobrancas/:id/anular', auth, pode('financas.anular'), v({ params: paramsId, body: E.motivo }), FC.anularCobranca);

  // Portal do encarregado e do aluno
  rotasPortal(r, { auth, caro });
  r.get('/portal/alunos/:id/quadro-honra', auth, pode('portal.ver'), v({ params: paramsId, query: E.queryQuadroHonraPortal }), QH.doPortal);
  r.get('/portal/alunos/:id/quadro-honra-especial', auth, pode('portal.ver'), v({ params: paramsId }), QH.especialDoPortal);
  r.get('/portal/alunos/:id/quadro-honra-especial/fotografias/:aluno', auth, pode('portal.ver'), v({ params: E.paramsAlunoFotografia }), QH.fotografiaDoPortal);
  r.get('/portal/avisos', auth, pode('portal.ver'), AV.portal);
  r.post('/portal/avisos/lidos', auth, pode('portal.ver'), v({ body: E.lerAvisos }), AV.lerPortal);
  // Comunicados livres dirigidos à conta do portal
  r.get('/portal/comunicados', auth, pode('comunicados.ver'), CM.doPortal);
  r.post('/portal/comunicados/lidos', auth, pode('comunicados.ver'), v({ body: E.lerComunicados }), CM.marcarLidos);
  r.get('/portal/pagamentos/:id/recibo', auth, pode('portal.ver'), v({ params: paramsId }), caro, FC.reciboPortal);
  rotaReimpressao(r, { auth, caro, controller: D });

  // ---------------------------------------------------------- Auditoria
  const AUD = new AuditoriaController();
  r.get('/auditoria', auth, pode('auditoria.ver'), v({ query: E.filtroAuditoria }), AUD.listar);
  // O professor vê o que mudou nas suas mini-pautas (só as turmas e disciplinas que lhe estão atribuídas)
  r.get('/professores/eu/auditoria', auth, pode('areaProfessor.ver'), v({ query: E.filtroAuditoriaProfessor }), AUD.doProfessor);

  return r;
}
