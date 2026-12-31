// Recursos da plataforma (Fase 5, F5.4): as escolas, os directores e as suas palavras-passe, o acesso restrito, a
// cobrança às escolas, as definições e a auditoria da plataforma. Só o administrador da plataforma os usa. As vistas
// não conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto (query, corpo,
// opções, nome do ficheiro) a api/cliente.js tal como as vistas o passavam.
import { api, descarregar } from '@/api/cliente.js';

export const plataforma = {
  /** As escolas da plataforma. */
  escolas: (...resto) => api.get('/plataforma/escolas', ...resto),
  /** Cria uma escola. */
  criarEscola: (...resto) => api.post('/plataforma/escolas', ...resto),
  /** Muda os dados de uma escola. */
  actualizarEscola: (escolaId, ...resto) => api.patch(`/plataforma/escolas/${escolaId}`, ...resto),
  /** Muda o nome da escola. */
  mudarNome: (escolaId, ...resto) => api.patch(`/plataforma/escolas/${escolaId}/nome`, ...resto),
  /** Muda a província e o município da escola. */
  mudarLocal: (escolaId, ...resto) => api.patch(`/plataforma/escolas/${escolaId}/local`, ...resto),
  /** Grava o logótipo da escola. */
  gravarLogotipo: (escolaId, ...resto) => api.put(`/plataforma/escolas/${escolaId}/logotipo`, ...resto),
  /** A equipa da escola (para mudar de director). */
  equipa: (escolaId, ...resto) => api.get(`/plataforma/escolas/${escolaId}/equipa`, ...resto),
  /** Muda o director da escola. */
  mudarDirector: (escolaId, ...resto) => api.post(`/plataforma/escolas/${escolaId}/director/mudar`, ...resto),
  /** Gera uma palavra-passe nova para o director. */
  novaPalavraPasseDirector: (escolaId, ...resto) => api.post(`/plataforma/escolas/${escolaId}/director/palavra-passe`, ...resto),
  /** A nota com a palavra-passe do director em PDF. */
  notaPalavraPasseDirector: (escolaId, ...resto) => descarregar(`/plataforma/escolas/${escolaId}/director/palavra-passe/nota`, ...resto),
  /** Os pedidos de palavra-passe do director. */
  pedidosDirector: (escolaId, ...resto) => api.get(`/plataforma/escolas/${escolaId}/director/pedidos`, ...resto),
  /** Um pedido de palavra-passe em PDF. */
  pedidoDirectorPdf: (escolaId, pedidoId, ...resto) => descarregar(`/plataforma/escolas/${escolaId}/director/pedidos/${pedidoId}`, ...resto),
  /** O estado do acesso restrito nesta sessão. */
  acessoRestrito: (...resto) => api.get('/plataforma/acesso-restrito', ...resto),
  /** Abre o acesso restrito (confirma a palavra-passe). */
  entrarAcessoRestrito: (...resto) => api.post('/plataforma/acesso-restrito/entrar', ...resto),
  /** Fecha o acesso restrito. */
  sairAcessoRestrito: (...resto) => api.post('/plataforma/acesso-restrito/sair', ...resto),
  /** Liga ou desliga o pedido obrigatório. */
  pedidoObrigatorio: (...resto) => api.patch('/plataforma/acesso-restrito/pedido-obrigatorio', ...resto),
  /** As definições da plataforma. */
  definicoes: (...resto) => api.get('/plataforma/definicoes', ...resto),
  /** Grava as definições da plataforma. */
  gravarDefinicoes: (...resto) => api.patch('/plataforma/definicoes', ...resto),
  /** A cobrança às escolas (alunos e valores). */
  cobranca: (...resto) => api.get('/plataforma/cobranca', ...resto),
  /** O preço por aluno de uma escola. */
  precoAluno: (escolaId, ...resto) => api.put(`/plataforma/escolas/${escolaId}/preco-aluno`, ...resto),
  /** As notas de cobrança (query: estado, escola). */
  notasCobranca: (...resto) => api.get('/plataforma/notas-cobranca', ...resto),
  /** Emite uma nota de cobrança. */
  emitirNotaCobranca: (escolaId, ...resto) => api.post(`/plataforma/escolas/${escolaId}/notas-cobranca`, ...resto),
  /** Uma nota de cobrança em PDF. */
  notaCobrancaPdf: (notaId, ...resto) => descarregar(`/plataforma/notas-cobranca/${notaId}/pdf`, ...resto),
  /** Marca uma nota de cobrança como paga (ou não). */
  pagamentoNotaCobranca: (notaId, ...resto) => api.patch(`/plataforma/notas-cobranca/${notaId}/pagamento`, ...resto),
  /** A auditoria da plataforma (query: filtros). */
  auditoria: (...resto) => api.get('/plataforma/auditoria', ...resto),
  /** A estatística anónima dos aparelhos (query: dias). */
  estatisticaAparelhos: (...resto) => api.get('/plataforma/estatistica/aparelhos', ...resto),
  /** Conta este aparelho na estatística anónima (entrada pública, uma vez por dia). */
  contarAparelho: (...resto) => api.post('/estatistica/aparelho', ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/plataforma/escolas"],
  ["post", "/plataforma/escolas"],
  ["patch", "/plataforma/escolas/:"],
  ["patch", "/plataforma/escolas/:/nome"],
  ["patch", "/plataforma/escolas/:/local"],
  ["put", "/plataforma/escolas/:/logotipo"],
  ["get", "/plataforma/escolas/:/equipa"],
  ["post", "/plataforma/escolas/:/director/mudar"],
  ["post", "/plataforma/escolas/:/director/palavra-passe"],
  ["ficheiro", "/plataforma/escolas/:/director/palavra-passe/nota"],
  ["get", "/plataforma/escolas/:/director/pedidos"],
  ["ficheiro", "/plataforma/escolas/:/director/pedidos/:"],
  ["get", "/plataforma/acesso-restrito"],
  ["post", "/plataforma/acesso-restrito/entrar"],
  ["post", "/plataforma/acesso-restrito/sair"],
  ["patch", "/plataforma/acesso-restrito/pedido-obrigatorio"],
  ["get", "/plataforma/definicoes"],
  ["patch", "/plataforma/definicoes"],
  ["get", "/plataforma/cobranca"],
  ["put", "/plataforma/escolas/:/preco-aluno"],
  ["get", "/plataforma/notas-cobranca"],
  ["post", "/plataforma/escolas/:/notas-cobranca"],
  ["ficheiro", "/plataforma/notas-cobranca/:/pdf"],
  ["patch", "/plataforma/notas-cobranca/:/pagamento"],
  ["get", "/plataforma/auditoria"],
  ["get", "/plataforma/estatistica/aparelhos"],
  ["post", "/estatistica/aparelho"]]);
