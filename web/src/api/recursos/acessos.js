// Recursos das entradas públicas e do portal (Fase 5, F5.4): activar e recuperar contas, pedir acesso, o email da
// conta (confirmar, esquecer, repor), os pedidos de acesso que a escola recebe e os PDF do portal (boletim e recibo).
// As vistas não conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto (corpo,
// query, opções, nome do ficheiro) a api/cliente.js tal como as vistas o passavam.
import { api, descarregar } from '@/api/cliente.js';

export const contas = {
  /** Activa a conta do encarregado com o código. */
  activar: (...resto) => api.post('/auth/activar', ...resto),
  /** Activa a conta do aluno com o código. */
  activarAluno: (...resto) => api.post('/auth/activar-aluno', ...resto),
  /** Recupera a conta do encarregado. */
  recuperar: (...resto) => api.post('/auth/recuperar', ...resto),
  /** Recupera a conta do aluno. */
  recuperarAluno: (...resto) => api.post('/auth/recuperar-aluno', ...resto),
  /** Pede o acesso ao portal à escola. */
  pedirAcesso: (...resto) => api.post('/auth/pedido-acesso', ...resto),
  /** Se a recuperação por email está disponível. */
  estadoEmail: (...resto) => api.get('/auth/email/estado', ...resto),
  /** Envia o código de confirmação do email. */
  enviarConfirmacaoEmail: (...resto) => api.post('/auth/email/enviar-confirmacao', ...resto),
  /** Confirma o email com o código. */
  confirmarEmail: (...resto) => api.post('/auth/email/confirmar', ...resto),
  /** Pede a reposição da palavra-passe por email. */
  esqueciPalavraPasse: (...resto) => api.post('/auth/email/esqueci', ...resto),
  /** Repõe a palavra-passe com o código do email. */
  reporPalavraPasse: (...resto) => api.post('/auth/email/repor', ...resto),
};

export const pedidosAcesso = {
  /** Os pedidos de acesso ao portal recebidos pela escola. */
  listar: (...resto) => api.get('/pedidos-acesso', ...resto),
  /** Responde a um pedido de acesso. */
  responder: (pedidoId, ...resto) => api.post(`/pedidos-acesso/${pedidoId}`, ...resto),
};

export const portal = {
  /** O boletim do aluno em PDF (nome do ficheiro, query). */
  boletimPdf: (alunoId, ...resto) => descarregar(`/portal/alunos/${alunoId}/boletim`, ...resto),
  /** O recibo de um pagamento no portal (nome do ficheiro). */
  reciboPdf: (pagamentoId, ...resto) => descarregar(`/portal/pagamentos/${pagamentoId}/recibo`, ...resto),
  /** A factura em PDF, no portal (nome do ficheiro, query, { formato }). */
  facturaPdf: (facturaId, ...resto) => descarregar(`/portal/facturas/${facturaId}/impressoes`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["post", "/auth/activar"],
  ["post", "/auth/activar-aluno"],
  ["post", "/auth/recuperar"],
  ["post", "/auth/recuperar-aluno"],
  ["post", "/auth/pedido-acesso"],
  ["get", "/auth/email/estado"],
  ["post", "/auth/email/enviar-confirmacao"],
  ["post", "/auth/email/confirmar"],
  ["post", "/auth/email/esqueci"],
  ["post", "/auth/email/repor"],
  ["get", "/pedidos-acesso"],
  ["post", "/pedidos-acesso/:"],
  ["ficheiro", "/portal/alunos/:/boletim"],
  ["ficheiro", "/portal/pagamentos/:/recibo"],
  ["ficheiro", "/portal/facturas/:/impressoes"]]);
