// Controladores: lêem o pedido já validado (req.dados), chamam o serviço e respondem.
// Não têm regras de negócio; essas estão em src/services (e, nos módulos já migrados, em src/dominio).

import * as autenticacao from '../services/autenticacao.js';
import * as plataforma from '../services/plataforma.js';
import * as utilizadores from '../services/utilizadores.js';
import * as estrutura from '../services/estrutura.js';
import * as pessoas from '../services/pessoas.js';
import * as turmas from '../services/turmas.js';
import * as faltas from '../services/faltas.js';
import * as auditoria from '../services/auditoria.js';
import * as estagios from '../services/estagios.js';
import * as painel from '../services/painel.js';
import * as inicio from '../services/inicio.js';
import * as documentos from '../services/documentos.js';
import * as historico from '../services/historico.js';
import * as portal from '../services/portal.js';
import * as declaracoes from '../services/declaracoes.js';
import * as financas from '../services/financas.js';
import * as avisos from '../services/avisos.js';
import * as avisosEquipa from '../services/avisosEquipa.js';
import * as conselho from '../services/conselho.js';
import * as acessos from '../services/acessos.js';
import * as direccaoTurma from '../services/direccaoTurma.js';
import * as acompanhamento from '../services/acompanhamento.js';
import * as pedidosDocumentos from '../services/pedidosDocumentos.js';
import * as provas from '../services/provas.js';
import * as apagar from '../services/apagar.js';
import * as quadroHonra from '../services/quadroHonra.js';
import * as logotipo from '../services/logotipo.js';
import * as cobranca from '../services/cobranca.js';
import * as acessoRestrito from '../services/acessoRestrito.js';
import { recibo as reciboPdf } from '../pdf/gerador.js';

/** Cria um controlador a partir de fn(req), que devolve o corpo da resposta. */
const acao = (fn, estado = 200) => async (req, res) => {
  const corpo = await fn(req, req.dados ?? {}, req.utilizador);
  if (estado === 204) return res.status(204).end();
  res.status(estado).json(corpo);
};

/** Envia um PDF como ficheiro para descarregar. */
function enviarPdf(res, nome, buffer) {
  res.type('application/pdf').attachment(nome).send(buffer);
}

export const documentosCtrl = {
  async miniPauta(req, res) {
    const { params, query } = req.dados;
    enviarPdf(res, `mini-pauta-${query.trimestre}-trimestre.pdf`,
      await documentos.miniPauta(req.bd, req.utilizador, params.id, params.disciplinaId, query.trimestre));
  },
  async miniPautaFinal(req, res) {
    const { params } = req.dados;
    enviarPdf(res, 'mini-pauta-final.pdf', await conselho.miniPautaModeloPdf(req.bd, req.utilizador, params.id, params.disciplinaId));
  },
  async termo(req, res) {
    enviarPdf(res, 'termo-frequencia-aproveitamento.pdf', await documentos.termo(req.bd, req.utilizador, req.dados.params.id, req.dados.query));
  },
  previa: acao((req, d, u) => documentos.previaCertificado(req.bd, u, d.params.id, d.query.ciclo)),
  emitir: acao((req, d, u) => documentos.emitirCertificado(req.bd, u, d.params.id, d.body), 201),
  declaracao: acao((req, d, u) => declaracoes.emitir(req.bd, u, d.params.id, d.body), 201),
  listar: acao((req, d, u) => documentos.listarDocumentos(req.bd, u, d.params.id)),
  async pdf(req, res) {
    const r = await documentos.documentoPdf(req.bd, req.utilizador, req.dados.params.id);
    enviarPdf(res, r.nome, r.pdf);
  },
  escola: acao((req, d, u) => documentos.obterEscola(req.bd, u)),
  actualizarEscola: acao((req, d, u) => documentos.actualizarEscola(req.bd, u, d.body)),
  logotipo: acao((req, d, u) => logotipo.obterLogotipo(req.bd, u.escolaId)),
  guardarLogotipo: acao((req, d, u) => logotipo.guardarLogotipo(req.bd, u, u.escolaId, d.body)),
  apagarLogotipo: acao((req, d, u) => logotipo.apagarLogotipo(req.bd, u, u.escolaId)),
  autorizarTurmas: acao((req, d, u) => documentos.autorizarTurmas(req.bd, u, d.body)),
};

export const sistema = {
  saude: acao(async (req) => {
    await req.bd.query('SELECT 1');
    return { estado: 'ok' };
  }),
};

export const auth = (config) => ({
  entrar: acao(async (req, d) => {
    try {
      return await autenticacao.entrar(req.bd, config, d.body);
    } catch (erro) {
      // Um código de activação antigo (dado antes de as contas serem criadas logo): cria a conta agora,
      // com o código como palavra-passe provisória, e a pessoa escolhe a sua a seguir
      if (erro.estado === 401 && req.chaveCodigos && ['aluno', 'encarregado', undefined].includes(d.body.perfil)) {
        const id = await acessos.entrarComCodigoAntigo(req.bd, req.chaveCodigos, d.body.email, d.body.palavraPasse, d.body.perfil);
        if (id) return autenticacao.iniciarSessao(config, await autenticacao.carregarUtilizador(req.bd, id));
      }
      throw erro;
    }
  }),
  eu: acao((req, d, u) => autenticacao.sessao(u)),
  // Sessão guardada no telemóvel (modo sem internet): troca o token por um novo enquanto ainda vale
  renovar: acao((req, d, u) => autenticacao.iniciarSessao(config, u, { desde: req.sessao.desde })),
  sair: acao((req, d, u) => autenticacao.terminarSessao(req.bd, u, req.sessao), 204),
  sairPendente: acao((req, d) => autenticacao.terminarSessaoPendente(req.bd, d.body.jti), 204),
  alterarPalavraPasse: acao(async (req, d, u) => {
    const sessao = await autenticacao.alterarPalavraPasse(req.bd, config, u, d.body);
    // Aluno e encarregado: ao trocar a palavra-passe provisória da escola recebem o código de recuperação
    const codigoRecuperacao = u.trocarPalavraPasse && req.chaveCodigos
      ? await acessos.recuperacaoNaPrimeiraEntrada(req.bd, req.chaveCodigos, u) : null;
    return codigoRecuperacao ? { ...sessao, codigoRecuperacao } : sessao;
  }),
});

export const escolas = {
  listar: acao((req, d) => plataforma.listarEscolas(req.bd, d.query)),
  criar: acao((req, d, u) => plataforma.criarEscola(req.bd, u, d.body), 201),
  actualizar: acao((req, d, u) => plataforma.actualizarEscola(req.bd, u, d.params.id, d.body)),
  actualizarLocal: acao((req, d, u) => plataforma.actualizarLocal(req.bd, u, d.params.id, d.body)),
  logotipo: acao((req, d) => logotipo.obterLogotipo(req.bd, d.params.id)),
  guardarLogotipo: acao((req, d, u) => logotipo.guardarLogotipo(req.bd, u, d.params.id, d.body)),
  apagarLogotipo: acao((req, d, u) => logotipo.apagarLogotipo(req.bd, u, d.params.id)),
  criarDirector: acao((req, d, u) => plataforma.criarDirector(req.bd, u, d.params.id, d.body), 201),
  equipa: acao((req, d) => plataforma.equipaEscola(req.bd, d.params.id)),
  mudarDirector: acao((req, d, u) => plataforma.mudarDirector(req.bd, u, d.params.id, d.body)),
  redefinirPalavraPasseDirector: acao((req, d, u) => plataforma.redefinirPalavraPasseDirector(req.bd, u, d.params.id, d.body)),
  async notaPedidoPalavraPasse(req, res) {
    const { params, query } = req.dados;
    enviarPdf(res, 'pedido-redefinicao-palavra-passe-director.pdf', await plataforma.notaPedidoPalavraPasse(req.bd, params.id, query));
  },
  pedidosPalavraPasse: acao((req, d) => plataforma.listarPedidosPalavraPasse(req.bd, d.params.id)),
  async pedidoPalavraPasse(req, res) {
    const { params } = req.dados;
    const p = await plataforma.obterPedidoPalavraPasse(req.bd, params.id, params.pedidoId);
    res.set('Cache-Control', 'no-store');
    res.type(p.tipo).attachment(p.nome).send(p.bytes);
  },
};

/** Acesso restrito do administrador da plataforma (palavra-passe confirmada; palavra-passe dos directores). */
export const acessoRestritoCtrl = {
  estado: acao((req, d, u) => acessoRestrito.estado(req.bd, u, req.sessao)),
  entrar: acao((req, d, u) => acessoRestrito.entrar(req.bd, u, req.sessao, d.body)),
  sair: acao((req, d, u) => acessoRestrito.sair(req.bd, u, req.sessao)),
  pedidoObrigatorio: acao((req, d, u) => acessoRestrito.definirPedidoObrigatorio(req.bd, u, d.body)),
};

/** Cobrança (administrador da plataforma). */
export const cobrancaCtrl = {
  definicoes: acao((req) => cobranca.definicoes(req.bd)),
  actualizarDefinicoes: acao((req, d, u) => cobranca.actualizarDefinicoes(req.bd, u, d.body)),
  resumo: acao((req) => cobranca.resumoEscolas(req.bd)),
  definirPreco: acao((req, d, u) => cobranca.definirPrecoEscola(req.bd, u, d.params.id, d.body)),
  emitir: acao((req, d, u) => cobranca.emitirNota(req.bd, u, d.params.id, d.body), 201),
  listar: acao((req, d) => cobranca.listarNotas(req.bd, d.query)),
  pagamento: acao((req, d, u) => cobranca.registarPagamento(req.bd, u, d.params.id, d.body)),
  auditoria: acao((req, d) => cobranca.auditoriaPlataforma(req.bd, d.query)),
  async pdf(req, res) {
    const { nome, buffer } = await cobranca.notaPdf(req.bd, req.dados.params.id);
    enviarPdf(res, nome, buffer);
  },
};

export const utilizadoresCtrl = {
  listar: acao((req, d, u) => utilizadores.listar(req.bd, u, d.query)),
  criar: acao((req, d, u) => utilizadores.criar(req.bd, u, d.body), 201),
  importar: acao((req, d, u) => utilizadores.importar(req.bd, u, d.body.linhas), 201),
  actualizar: acao((req, d, u) => utilizadores.actualizar(req.bd, u, d.params.id, d.body)),
  reporPalavraPasse: acao((req, d, u) => utilizadores.reporPalavraPasse(req.bd, u, d.params.id)),
  async credenciaisPdf(req, res) {
    res.set('Cache-Control', 'no-store');
    enviarPdf(res, 'lista-de-acessos.pdf', await utilizadores.credenciaisPdf(req.bd, req.utilizador));
  },
};

export const estruturaCtrl = {
  listarAnos: acao((req, d, u) => estrutura.listarAnos(req.bd, u)),
  criarAno: acao((req, d, u) => estrutura.criarAno(req.bd, u, d.body), 201),
  actualizarAno: acao((req, d, u) => estrutura.actualizarAno(req.bd, u, d.params.id, d.body)),
  listarProlongamentos: acao((req, d, u) => estrutura.listarProlongamentos(req.bd, u, d.params.id)),
  prolongarTrimestreTurma: acao((req, d, u) => estrutura.prolongarTrimestreTurma(req.bd, u, d.params.id, d.params.n, d.body.ate)),
  activarAno: acao((req, d, u) => estrutura.activarAno(req.bd, u, d.params.id)),
  catalogo: acao((req) => estrutura.catalogo(req.bd)),
  listarClasses: acao((req, d, u) => estrutura.listarClasses(req.bd, u)),
  criarClasse: acao((req, d, u) => estrutura.criarClasse(req.bd, u, d.body), 201),
  actualizarClasse: acao((req, d, u) => estrutura.actualizarClasse(req.bd, u, d.params.id, d.body)),
  listarCursos: acao((req, d, u) => estrutura.listarCursos(req.bd, u)),
  criarCurso: acao((req, d, u) => estrutura.criarCurso(req.bd, u, d.body), 201),
  actualizarCurso: acao((req, d, u) => estrutura.actualizarCurso(req.bd, u, d.params.id, d.body)),
  listarDisciplinas: acao((req, d, u) => estrutura.listarDisciplinas(req.bd, u)),
  criarDisciplina: acao((req, d, u) => estrutura.criarDisciplina(req.bd, u, d.body), 201),
  actualizarDisciplina: acao((req, d, u) => estrutura.actualizarDisciplina(req.bd, u, d.params.id, d.body)),
  listarPlanos: acao((req, d, u) => estrutura.listarPlanos(req.bd, u, d.query)),
  criarPlano: acao((req, d, u) => estrutura.criarPlano(req.bd, u, d.body), 201),
  substituirPlano: acao((req, d, u) => estrutura.substituirPlano(req.bd, u, d.params.id, d.body)),
};

export const pessoasCtrl = {
  listarAlunos: acao((req, d, u) => pessoas.listarAlunos(req.bd, u, d.query)),
  obterAluno: acao((req, d, u) => pessoas.obterAluno(req.bd, u, d.params.id)),
  criarAluno: acao((req, d, u) => pessoas.criarAluno(req.bd, u, d.body), 201),
  actualizarAluno: acao((req, d, u) => pessoas.actualizarAluno(req.bd, u, d.params.id, d.body)),
  definirEncarregados: acao((req, d, u) => pessoas.definirEncarregados(req.bd, u, d.params.id, d.body)),
  listarEncarregados: acao((req, d, u) => pessoas.listarEncarregados(req.bd, u, d.query)),
  criarEncarregado: acao((req, d, u) => pessoas.criarEncarregado(req.bd, u, d.body), 201),
  listarProfessores: acao((req, d, u) => pessoas.listarProfessores(req.bd, u)),
  criarProfessor: acao((req, d, u) => pessoas.criarProfessor(req.bd, u, d.body), 201),
  actualizarProfessor: acao((req, d, u) => pessoas.actualizarProfessor(req.bd, u, d.params.id, d.body)),
};

export const turmasCtrl = {
  direccao: acao((req, d, u) => direccaoTurma.painel(req.bd, u, d.params.id, d.query)),
  encarregados: acao((req, d, u) => direccaoTurma.contactos(req.bd, u, d.params.id)),
  async listaReuniao(req, res) {
    enviarPdf(res, 'lista-reuniao-encarregados.pdf', await direccaoTurma.listaReuniaoPdf(req.bd, req.utilizador, req.dados.params.id));
  },
  listar: acao((req, d, u) => turmas.listar(req.bd, u, d.query)),
  areaDoProfessor: acao((req, d, u) => turmas.areaDoProfessor(req.bd, u)),
  ranking: acao((req, d, u) => turmas.ranking(req.bd, u, d.params.id, d.query)),
  quadroHonra: acao((req, d, u) => quadroHonra.daEscola(req.bd, u, d.query)),
  quadroEspecial: acao((req, d, u) => quadroHonra.especial(req.bd, u)),
  guardarQuadroEspecial: acao((req, d, u) => quadroHonra.guardarEspecial(req.bd, u, d.body)),
  publicarQuadroEspecial: acao((req, d, u) => quadroHonra.publicarEspecial(req.bd, u)),
  retirarQuadroEspecial: acao((req, d, u) => quadroHonra.retirarEspecial(req.bd, u)),
  fotografiaQuadro: acao((req, d, u) => quadroHonra.fotografia(req.bd, u, d.params.id)),
  guardarFotografiaQuadro: acao((req, d, u) => quadroHonra.guardarFotografia(req.bd, u, d.params.id, d.body)),
  apagarFotografiaQuadro: acao((req, d, u) => quadroHonra.apagarFotografia(req.bd, u, d.params.id)),
  obter: acao((req, d, u) => turmas.obter(req.bd, u, d.params.id)),
  criar: acao((req, d, u) => turmas.criar(req.bd, u, d.body), 201),
  actualizar: acao((req, d, u) => turmas.actualizarTurma(req.bd, u, d.params.id, d.body)),
  listarAtribuicoes: acao((req, d, u) => turmas.listarAtribuicoes(req.bd, u, d.params.id)),
  definirAtribuicoes: acao((req, d, u) => turmas.definirAtribuicoes(req.bd, u, d.params.id, d.body)),
  distribuicao: acao((req, d, u) => turmas.distribuicao(req.bd, u, d.query)),
};

// Matrículas: src/controladores/MatriculasController.js (fase 4, MVC com classes)

export const conselhoCtrl = {
  obter: acao((req, d, u) => conselho.obter(req.bd, u, d.params.id)),
  abrir: acao((req, d, u) => conselho.abrir(req.bd, u, d.params.id, d.body), 201),
  actualizar: acao((req, d, u) => conselho.actualizar(req.bd, u, d.params.id, d.body)),
  votar: acao((req, d, u) => conselho.votar(req.bd, u, d.params.id, d.body)),
  fechar: acao((req, d, u) => conselho.fechar(req.bd, u, d.params.id)),
  reabrir: acao((req, d, u) => conselho.reabrir(req.bd, u, d.params.id, d.body)),
  miniPautaAnual: acao((req, d, u) => conselho.miniPautaAnual(req.bd, u, d.params.id, d.params.disciplinaId)),
  visaoUnica: acao((req, d, u) => conselho.visaoUnica(req.bd, u, d.params.id)),
  async visaoUnicaPdf(req, res) {
    enviarPdf(res, 'mapa-geral.pdf', await conselho.visaoUnicaPdf(req.bd, req.utilizador, req.dados.params.id));
  },
  async relatorio(req, res) {
    const { params, query } = req.dados;
    if (query.formato === 'pdf') {
      return enviarPdf(res, 'relatorio-conselho-de-notas.pdf', await conselho.relatorioPdf(req.bd, req.utilizador, params.id));
    }
    res.json(await conselho.relatorio(req.bd, req.utilizador, params.id));
  },
};

// Notas e pautas: src/controladores/NotasController.js (fase 2, MVC com classes)

export const faltasCtrl = {
  marcar: acao((req, d, u) => faltas.marcar(req.bd, u, d.params.id, d.params.disciplinaId, d.query.data, d.body)),
  listar: acao((req, d, u) => faltas.listar(req.bd, u, d.params.id, d.query)),
  justificar: acao((req, d, u) => faltas.justificar(req.bd, u, d.params.id, d.body)),
  resumo: acao((req, d, u) => faltas.resumo(req.bd, u, d.params.id, d.query.trimestre)),
  disciplinar: acao((req, d, u) => faltas.marcarDisciplinar(req.bd, u, d.params.id, d.params.disciplinaId, d.body), 201),
  anularDisciplinar: acao((req, d, u) => faltas.anularDisciplinar(req.bd, u, d.params.id, d.body)),
};

export const estagiosCtrl = {
  listar: acao((req, d, u) => estagios.listar(req.bd, u, d.query)),
  criar: acao((req, d, u) => estagios.criar(req.bd, u, d.body), 201),
  actualizar: acao((req, d, u) => estagios.actualizar(req.bd, u, d.params.id, d.body)),
  tfc: acao((req, d, u) => estagios.definirTfc(req.bd, u, d.params.id, d.body)),
};

export const painelCtrl = {
  obter: acao((req, d, u) => painel.obter(req.bd, u, d.query)),
};

export const inicioCtrl = {
  daEscola: acao((req, d, u) => inicio.daEscola(req.bd, u)),
};

export const historicoCtrl = {
  listar: acao((req, d, u) => historico.listar(req.bd, u, d.params.id)),
  definir: acao((req, d, u) => historico.definirClasse(req.bd, u, d.params.id, d.params.classe, d.body)),
};

/** Acesso dos encarregados ao portal: códigos de activação, recuperação e pedidos. */
export const acessosCtrl = (config) => ({
  activar: acao((req, d) => acessos.activar(req.bd, config, req.chaveCodigos, d.body)),
  recuperar: acao((req, d) => acessos.recuperar(req.bd, config, req.chaveCodigos, d.body)),
  activarAluno: acao((req, d) => acessos.activarAluno(req.bd, config, req.chaveCodigos, d.body)),
  recuperarAluno: acao((req, d) => acessos.recuperarAluno(req.bd, config, req.chaveCodigos, d.body)),
  codigoAluno: acao((req, d, u) => acessos.codigoAluno(req.bd, u, req.chaveCodigos, d.params.id), 201),
  codigosAlunosTurma: acao((req, d, u) => acessos.codigosAlunosTurma(req.bd, u, req.chaveCodigos, d.params.id), 201),
  pedir: acao((req, d) => acessos.pedirAcesso(req.bd, d.body), 202),
  codigoEncarregado: acao((req, d, u) => acessos.codigoEncarregado(req.bd, u, req.chaveCodigos, d.params.id), 201),
  utilizadorEncarregado: acao((req, d, u) => acessos.utilizadorEncarregado(req.bd, u, d.params.id, d.body), 201),
  porTelefone: acao((req, d, u) => acessos.procurarPorTelefone(req.bd, u, d.query)),
  estadoTurma: acao((req, d, u) => acessos.estadoAcessosTurma(req.bd, u, d.params.id)),
  codigosTurma: acao((req, d, u) => acessos.codigosTurma(req.bd, u, req.chaveCodigos, d.params.id), 201),
  pedidos: acao((req, d, u) => acessos.listarPedidos(req.bd, u)),
  resolverPedido: acao((req, d, u) => acessos.resolverPedido(req.bd, u, req.chaveCodigos, d.params.id, d.body)),
});

export const avisosEquipaCtrl = {
  listar: acao((req, d, u) => avisosEquipa.listar(req.bd, u)),
  lerAvisos: acao((req, d, u) => avisosEquipa.marcarLidos(req.bd, u, d.body)),
};

export const portalCtrl = {
  acessoAluno: acao((req, d, u) => portal.acessoAluno(req.bd, u, d.params.id, d.body), 201),
  acessoEncarregado: acao((req, d, u) => portal.acessoEncarregado(req.bd, u, d.params.id, d.body), 201),
  educandos: acao((req, d, u) => portal.educandos(req.bd, u)),
  resumo: acao((req, d, u) => portal.resumo(req.bd, u, d.params.id)),
  quadroHonra: acao((req, d, u) => quadroHonra.doPortal(req.bd, u, d.params.id, d.query)),
  quadroEspecial: acao((req, d, u) => quadroHonra.especialDoPortal(req.bd, u, d.params.id)),
  fotografiaQuadro: acao((req, d, u) => quadroHonra.fotografiaDoPortal(req.bd, u, d.params.id, d.params.aluno)),
  avisos: acao((req, d, u) => avisos.listar(req.bd, u)),
  lerAvisos: acao((req, d, u) => avisos.marcarLidos(req.bd, u, d.body)),
  async boletim(req, res) {
    const r = await portal.boletimPdf(req.bd, req.utilizador, req.dados.params.id, req.dados.query);
    return enviarPdf(res, r.nome, r.pdf);
  },
};

export const provasCtrl = {
  obter: acao((req, d, u) => provas.obter(req.bd, u, d.params.id, d.params.disciplinaId, d.query.trimestre)),
  definir: acao((req, d, u) => provas.definir(req.bd, u, d.params.id, d.params.disciplinaId, d.query.trimestre, d.body)),
};

async function enviarRecibo(req, res, permitidos) {
  const d = await financas.dadosRecibo(req.bd, req.utilizador, req.dados.params.id, permitidos);
  const escola = await documentos.dadosEscola(req.bd, req.utilizador.escolaId);
  enviarPdf(res, `recibo-${d.numeroTexto.replace('/', '-')}.pdf`, await reciboPdf({ ...d, escola }));
}

/** Apagar o que se criou nos painéis da direcção (só sem dados associados; 409 com o motivo). */
export const apagarCtrl = {
  turma: acao((req, d, u) => apagar.apagarTurma(req.bd, u, d.params.id), 204),
  utilizador: acao((req, d, u) => apagar.apagarUtilizador(req.bd, u, d.params.id), 204),
  ano: acao((req, d, u) => apagar.apagarAno(req.bd, u, d.params.id), 204),
  classe: acao((req, d, u) => apagar.apagarClasse(req.bd, u, d.params.id), 204),
  curso: acao((req, d, u) => apagar.apagarCurso(req.bd, u, d.params.id), 204),
  disciplina: acao((req, d, u) => apagar.apagarDisciplina(req.bd, u, d.params.id), 204),
  plano: acao((req, d, u) => apagar.apagarPlano(req.bd, u, d.params.id), 204),
  rubrica: acao((req, d, u) => apagar.apagarRubrica(req.bd, u, d.params.id), 204),
};

export const financasCtrl = {
  rubricas: acao((req, d, u) => financas.listarRubricas(req.bd, u, d.query)),
  criarRubrica: acao((req, d, u) => financas.criarRubrica(req.bd, u, d.body), 201),
  actualizarRubrica: acao((req, d, u) => financas.actualizarRubrica(req.bd, u, d.params.id, d.body)),
  dividas: acao((req, d, u) => financas.dividas(req.bd, u, d.query)),
  resumo: acao((req, d, u) => financas.resumo(req.bd, u, d.query)),
  relatorio: acao((req, d, u) => financas.relatorio(req.bd, u, d.query)),
  async relatorioPdf(req, res) {
    const r = await financas.relatorioPdf(req.bd, req.utilizador, req.dados.query);
    enviarPdf(res, `relatorio-financeiro-${req.dados.query.mes ?? new Date().toISOString().slice(0, 7)}.pdf`, r);
  },
  async dividasPdf(req, res) {
    enviarPdf(res, 'propinas-em-atraso.pdf', await financas.dividasPdf(req.bd, req.utilizador, req.dados.query));
  },
  recibo: (req, res) => enviarRecibo(req, res),
  async reciboPortal(req, res) {
    await portal.exigirPropinasVisiveis(req.bd, req.utilizador);
    const permitidos = (await portal.alunosPermitidos(req.bd, req.utilizador)).map((a) => a.id);
    return enviarRecibo(req, res, permitidos);
  },
};

export const acompanhamentoCtrl = {
  obter: acao((req, d, u) => acompanhamento.obter(req.bd, u, d.query)),
  lembrar: acao((req, d, u) => avisosEquipa.lembrarProfessores(req.bd, u, d.body)),
  async aproveitamentoPdf(req, res) {
    const b = await acompanhamento.aproveitamentoPdf(req.bd, req.utilizador, req.dados.query);
    enviarPdf(res, `aproveitamento-${req.dados.query.trimestre ?? 'trimestre'}.pdf`, b);
  },
};

export const pedidosDocumentosCtrl = {
  listar: acao((req, d, u) => pedidosDocumentos.listar(req.bd, u, d.query)),
  criar: acao((req, d, u) => pedidosDocumentos.criar(req.bd, u, d.body), 201),
  mudarEstado: acao((req, d, u) => pedidosDocumentos.mudarEstado(req.bd, u, d.params.id, d.body)),
};

export const auditoriaCtrl = {
  listar: acao((req, d, u) => auditoria.listar(req.bd, u, d.query)),
};
